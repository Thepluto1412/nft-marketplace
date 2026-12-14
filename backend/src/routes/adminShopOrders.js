'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange } = require('../api/validate');
const { cleanText } = require('../api/fields');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const { attachUser } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');
const { settleVndShopOrder, toAdminVndOrder } = require('../payments/catalog');

const SHOP_ORDER_ID_RE = /^ATS[A-Z0-9]{10,32}$/;
const SHOP_ORDER_STATUSES = [
  'pending',
  'paid_processing',
  'completed',
  'refund_required',
  'refunded',
  'failed',
  'cancelled',
];
const SHOP_PROVIDERS = ['bank_transfer', 'vnpay', 'momo', 'paypal', 'sepolia_eth'];
const THIRTY_DAYS_MS = 30 * 24 * 3600_000;

function parseShopOrderId(raw) {
  const s = String(raw ?? '').trim();
  if (!SHOP_ORDER_ID_RE.test(s)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Mã đơn hàng không hợp lệ.');
  }
  return s;
}

function toIsoOrNull(d) {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  const parsed = new Date(d);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

/**
 * Router quản trị đơn Cửa hàng VND (đối soát thủ công & đánh dấu hoàn tiền), gắn tại /api/admin/shop-orders.
 */
function createAdminShopOrdersRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  audit = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const writeLimiter = createRateLimiter('write', { db, overrides: rateLimits, mode });

  router.use(featureGate(config, 'fiatSandbox'), attachUser({ db }), requireAdmin({ db }));

  router.get('/', async (req, res) => {
    const q = parseQuery(req.query, {
      status: oneOf(SHOP_ORDER_STATUSES),
      provider: oneOf(SHOP_PROVIDERS),
      page: intInRange(1, 10000),
      limit: intInRange(1, 50),
    });
    const filter = {};
    if (q.status) filter.status = q.status;
    if (q.provider) filter.provider = q.provider;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const skip = (page - 1) * limit;
    const since30d = new Date(now() - THIRTY_DAYS_MS);

    const ordersCol = db.collection(COLLECTIONS.vndOrders);
    const [docs, total, sepaySetting, unmatched30d] = await Promise.all([
      ordersCol.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      ordersCol.countDocuments(filter),
      db.collection(COLLECTIONS.settings).findOne({ _id: 'sepay-webhook' }),
      db.collection(COLLECTIONS.paymentWebhooks).countDocuments({
        provider: 'bank_transfer',
        outcome: 'unmatched',
        receivedAt: { $gte: since30d },
      }),
    ]);

    const userIds = [...new Map(docs.filter((d) => d.userId).map((d) => [String(d.userId), d.userId])).values()];
    const users = userIds.length
      ? await db
          .collection(COLLECTIONS.users)
          .find({ _id: { $in: userIds } }, { projection: { kind: 1, username: 1, address: 1 } })
          .toArray()
      : [];
    const userMap = new Map(users.map((u) => [u._id.toHexString(), u]));

    const totalPages = Math.max(1, Math.ceil(total / limit));

    res.status(200).json({
      items: docs.map((d) => toAdminVndOrder(d, d.userId ? userMap.get(d.userId.toHexString()) ?? null : null)),
      page,
      limit,
      total,
      totalPages,
      sepay: {
        lastSeenAt: toIsoOrNull(sepaySetting?.lastSeenAt),
        lastOutcome: typeof sepaySetting?.lastOutcome === 'string' ? sepaySetting.lastOutcome : null,
        unmatched30d,
      },
    });
  });

  router.post('/:orderId/confirm-paid', writeLimiter, async (req, res) => {
    const orderId = parseShopOrderId(req.params.orderId);
    const body = parseJsonBody(req.body, {
      note: cleanText({ min: 3, max: 200 }),
    });

    const ordersCol = db.collection(COLLECTIONS.vndOrders);
    const existing = await ordersCol.findOne({ _id: orderId });
    if (!existing) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    if (existing.provider !== 'bank_transfer') {
      throw new ApiError(
        409,
        'INVALID_PROVIDER',
        'Chỉ xác nhận thủ công được cho đơn chuyển khoản ngân hàng.',
      );
    }
    if (existing.status !== 'pending' && existing.status !== 'cancelled') {
      throw new ApiError(
        409,
        'ORDER_NOT_CONFIRMABLE',
        'Chỉ xác nhận được cho đơn chuyển khoản đang chờ thanh toán hoặc đã hủy.',
      );
    }

    const settled = await settleVndShopOrder({
      db,
      orderId,
      providerTxId: existing.providerTxId ?? null,
      rawCode: 'manual',
      simulated: false,
      allowCancelled: true,
      customStatusNote: `Quản trị viên xác nhận đã nhận chuyển khoản: ${body.note}`,
      alerts,
      modeStore,
      fallbackMode: mode,
      req,
      config,
      emailTransport,
      notifier,
      now,
    });

    if (settled.outcome === 'already_processed') {
      throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
    }

    audit?.log(req, 'shop.confirm_paid', `Xác nhận đã nhận tiền đơn Cửa hàng VND ${orderId}`, {
      orderId,
      provider: settled.order.provider,
      amountVnd: settled.order.amountVnd,
      status: settled.order.status,
      note: body.note,
    });

    const ownerUser = settled.order.userId
      ? await db
          .collection(COLLECTIONS.users)
          .findOne({ _id: settled.order.userId }, { projection: { kind: 1, username: 1, address: 1 } })
      : null;

    res.status(200).json({ order: toAdminVndOrder(settled.order, ownerUser) });
  });

  router.post('/:orderId/mark-refunded', writeLimiter, async (req, res) => {
    const orderId = parseShopOrderId(req.params.orderId);
    const body = parseJsonBody(req.body, {
      note: cleanText({ min: 3, max: 200 }),
    });

    const nowDate = new Date(now());
    const updated = await db.collection(COLLECTIONS.vndOrders).findOneAndUpdate(
      { _id: orderId, status: { $in: ['refund_required', 'cancelled'] } },
      {
        $set: {
          status: 'refunded',
          refundNote: body.note,
          refundedAt: nowDate,
          refundedBy: req.user.address ?? null,
          statusNote: `Quản trị viên đã đánh dấu hoàn tiền: ${body.note}`,
          updatedAt: nowDate,
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const existing = await db.collection(COLLECTIONS.vndOrders).findOne({ _id: orderId });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      throw new ApiError(
        409,
        'ORDER_NOT_REFUNDABLE',
        'Chỉ có thể đánh dấu hoàn tiền cho đơn cần hoàn tiền hoặc đã hủy.',
      );
    }

    audit?.log(req, 'shop.refund', `Đánh dấu hoàn tiền đơn Cửa hàng VND ${orderId}`, {
      orderId,
      provider: updated.provider,
      amountVnd: updated.amountVnd,
      note: body.note,
    });

    const ownerUser = updated.userId
      ? await db
          .collection(COLLECTIONS.users)
          .findOne({ _id: updated.userId }, { projection: { kind: 1, username: 1, address: 1 } })
      : null;

    res.status(200).json({ order: toAdminVndOrder(updated, ownerUser) });
  });

  return router;
}

module.exports = createAdminShopOrdersRouter;
