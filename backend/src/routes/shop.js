'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf } = require('../api/validate');
const { jsonOneOf } = require('../api/fields');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const { attachUser, requireUser } = require('../auth/sessions');
const { CATEGORY_IDS } = require('../indexer/categories');
const {
  isFiatProviderConfigured,
  buildVnpayPaymentUrl,
  createMomoSandboxPayment,
} = require('../payments/fiat');
const {
  SHOP_ORDER_TTL_MS,
  ensureVndCatalogSeeded,
  generateShopOrderId,
  settleVndShopOrder,
  toPublicVndItem,
  toPublicVndOrder,
} = require('../payments/catalog');

const ITEM_ID_RE = /^[a-z0-9-]{3,60}$/;
const SHOP_ORDER_ID_RE = /^ATS[A-Z0-9]{10,32}$/;

function itemIdField(raw) {
  if (typeof raw !== 'string' || !ITEM_ID_RE.test(raw.trim())) {
    throw new Error('mã vật phẩm không hợp lệ');
  }
  return raw.trim();
}

function parseShopOrderId(raw) {
  const s = String(raw ?? '').trim();
  if (!SHOP_ORDER_ID_RE.test(s)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Mã đơn hàng không hợp lệ.');
  }
  return s;
}

/**
 * Router Cửa hàng vật phẩm số thanh toán bằng VND (không cần ví hay SepoliaETH), gắn tại /api/shop.
 */
function createShopRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  fiatFetcher = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const writeLimiter = createRateLimiter('write', { db, overrides: rateLimits, mode });

  let seedPromise = null;
  const ready = () => {
    if (!seedPromise) {
      seedPromise = ensureVndCatalogSeeded(db).catch((err) => {
        seedPromise = null;
        throw err;
      });
    }
    return seedPromise;
  };

  router.use(featureGate(config, 'fiatSandbox'));

  router.get('/items', async (req, res) => {
    const q = parseQuery(req.query, {
      category: oneOf(CATEGORY_IDS),
    });
    await ready();
    const filter = { active: true };
    if (q.category) filter.category = q.category;
    const docs = await db
      .collection(COLLECTIONS.vndItems)
      .find(filter)
      .sort({ sortOrder: 1, _id: 1 })
      .toArray();

    res.status(200).json({
      items: docs.map(toPublicVndItem),
      methods: {
        demo: true,
        vnpay: isFiatProviderConfigured(config, 'vnpay'),
        momo: isFiatProviderConfigured(config, 'momo'),
      },
    });
  });

  router.get('/orders', attachUser({ db }), requireUser, async (req, res) => {
    parseQuery(req.query, {});
    const docs = await db
      .collection(COLLECTIONS.vndOrders)
      .find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    res.status(200).json({ items: docs.map(toPublicVndOrder) });
  });

  router.post('/orders', attachUser({ db }), requireUser, writeLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      itemId: itemIdField,
      provider: jsonOneOf(['demo', 'vnpay', 'momo']),
    });
    await ready();

    if (body.provider !== 'demo' && !isFiatProviderConfigured(config, body.provider)) {
      throw new ApiError(
        404,
        'PROVIDER_NOT_CONFIGURED',
        `Cổng thanh toán ${body.provider.toUpperCase()} thử nghiệm chưa được cấu hình khóa trên máy chủ.`,
      );
    }

    const item = await db
      .collection(COLLECTIONS.vndItems)
      .findOne({ _id: body.itemId, active: true });
    if (!item) {
      throw new ApiError(404, 'ITEM_NOT_FOUND', 'Không tìm thấy vật phẩm.');
    }
    if ((item.stock ?? 0) <= 0) {
      throw new ApiError(409, 'OUT_OF_STOCK', 'Vật phẩm này đã hết hàng.');
    }

    const nowMs = now();
    const order = {
      _id: generateShopOrderId(nowMs),
      userId: req.user._id,
      itemId: item._id,
      itemName: item.name,
      art: item.art,
      provider: body.provider,
      amountVnd: item.priceVnd,
      orderInfo: `Thanh toan Atelier ${item._id}`,
      status: 'pending',
      statusNote:
        body.provider === 'demo'
          ? 'Đang chờ xác nhận thanh toán thử (mô phỏng — 0 ₫ thật).'
          : 'Đang chờ thanh toán trên cổng thử nghiệm (sandbox).',
      createdAt: new Date(nowMs),
      updatedAt: new Date(nowMs),
      expiresAt: new Date(nowMs + SHOP_ORDER_TTL_MS),
    };

    const ordersCol = db.collection(COLLECTIONS.vndOrders);
    await ordersCol.insertOne(order);

    let payUrl = null;
    if (body.provider === 'vnpay' || body.provider === 'momo') {
      try {
        payUrl =
          body.provider === 'vnpay'
            ? buildVnpayPaymentUrl({ config, order, ipAddr: req.ip, nowMs })
            : await createMomoSandboxPayment({ config, order, fetcher: fiatFetcher });
      } catch (err) {
        await ordersCol.updateOne(
          { _id: order._id },
          {
            $set: {
              status: 'failed',
              statusNote: 'Không tạo được phiên thanh toán ở cổng thử nghiệm.',
              updatedAt: new Date(now()),
            },
          },
        );
        throw err;
      }
    }

    res.status(201).json({
      order: toPublicVndOrder(order),
      ...(payUrl ? { payUrl } : {}),
    });
  });

  router.post(
    '/orders/:orderId/simulate',
    attachUser({ db }),
    requireUser,
    writeLimiter,
    async (req, res) => {
      const orderId = parseShopOrderId(req.params.orderId);
      const body = parseJsonBody(req.body, {
        outcome: jsonOneOf(['paid', 'failed']),
      });

      const ordersCol = db.collection(COLLECTIONS.vndOrders);
      const existing = await ordersCol.findOne({ _id: orderId, userId: req.user._id });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      if (existing.provider !== 'demo') {
        throw new ApiError(
          400,
          'SIMULATION_NOT_ALLOWED',
          'Chỉ đơn ở chế độ thanh toán thử mô phỏng mới xác nhận được tại đây.',
        );
      }
      if (existing.status !== 'pending') {
        throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
      }

      if (body.outcome === 'failed') {
        const failed = await ordersCol.findOneAndUpdate(
          { _id: orderId, userId: req.user._id, status: 'pending' },
          {
            $set: {
              status: 'failed',
              statusNote: 'Đã giả lập thanh toán thất bại (không trừ tiền thật).',
              updatedAt: new Date(now()),
            },
          },
          { returnDocument: 'after' },
        );
        if (!failed) {
          throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
        }
        res.status(200).json({ order: toPublicVndOrder(failed) });
        return;
      }

      const settled = await settleVndShopOrder({
        db,
        orderId,
        providerTxId: `DEMO-${orderId}`,
        rawCode: '00',
        simulated: true,
        alerts,
        modeStore,
        fallbackMode: mode,
        req,
        now,
      });
      if (settled.outcome === 'already_processed') {
        throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
      }
      res.status(200).json({ order: toPublicVndOrder(settled.order) });
    },
  );

  router.post('/orders/:orderId/cancel', attachUser({ db }), requireUser, async (req, res) => {
    const orderId = parseShopOrderId(req.params.orderId);
    const updated = await db.collection(COLLECTIONS.vndOrders).findOneAndUpdate(
      { _id: orderId, userId: req.user._id, status: 'pending' },
      {
        $set: {
          status: 'cancelled',
          statusNote: 'Bạn đã hủy đơn trước khi thanh toán.',
          updatedAt: new Date(now()),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      const existing = await db.collection(COLLECTIONS.vndOrders).findOne({
        _id: orderId,
        userId: req.user._id,
      });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      throw new ApiError(409, 'ORDER_NOT_PENDING', 'Chỉ có thể hủy đơn đang chờ thanh toán.');
    }
    res.status(200).json({ order: toPublicVndOrder(updated) });
  });

  return router;
}

module.exports = createShopRouter;
