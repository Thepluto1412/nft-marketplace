'use strict';

const express = require('express');
const { JsonRpcProvider } = require('ethers');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf } = require('../api/validate');
const { jsonOneOf } = require('../api/fields');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const { attachUser, requireUser, getOwnerAddress } = require('../auth/sessions');
const { CATEGORY_IDS } = require('../indexer/categories');
const {
  isFiatProviderConfigured,
  getFiatProviderConfig,
  buildBankTransferDetails,
  buildVnpayPaymentUrl,
  createMomoSandboxPayment,
  vndToWei,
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
const TX_HASH_RE = /^0x[0-9a-f]{64}$/i;
const SHOP_PROVIDERS = Object.freeze([
  'demo',
  'demo_vietqr',
  'demo_vnpay',
  'demo_momo',
  'bank_transfer',
  'vnpay',
  'momo',
  'sepolia_eth',
]);
const SIMULATED_PROVIDERS = new Set(['demo', 'demo_vietqr', 'demo_vnpay', 'demo_momo']);

function txHashField(raw) {
  if (typeof raw !== 'string' || !TX_HASH_RE.test(raw.trim())) {
    throw new Error('mã giao dịch (txHash) phải là 0x kèm 64 ký tự hex');
  }
  return raw.trim().toLowerCase();
}

async function defaultEthTxVerifier({ config, txHash }) {
  const rpcUrl = config?.rpcUrl || 'https://ethereum-sepolia-rpc.publicnode.com';
  const chainId = config?.chainId || 11155111;
  const provider = new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
  const [tx, receipt] = await Promise.all([
    provider.getTransaction(txHash),
    provider.getTransactionReceipt(txHash),
  ]);
  return { tx, receipt };
}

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
  ethTxVerifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const writeLimiter = createRateLimiter('write', { db, overrides: rateLimits, mode });
  const vndPerEth = config?.fiat?.vndPerEth ?? 80_000_000;
  const verifyEthTx = typeof ethTxVerifier === 'function' ? ethTxVerifier : defaultEthTxVerifier;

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
    const [docs, ownerAddress] = await Promise.all([
      db
        .collection(COLLECTIONS.vndItems)
        .find(filter)
        .sort({ sortOrder: 1, _id: 1 })
        .toArray(),
      getOwnerAddress(db),
    ]);

    res.status(200).json({
      items: docs.map((d) => toPublicVndItem(d, vndPerEth)),
      vndPerEth,
      methods: {
        demo: true,
        vietqrDemo: true,
        bankTransfer: isFiatProviderConfigured(config, 'bank_transfer'),
        vnpay: isFiatProviderConfigured(config, 'vnpay'),
        momo: isFiatProviderConfigured(config, 'momo'),
        sepoliaEth: Boolean(ownerAddress),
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

  router.get('/orders/:orderId', attachUser({ db }), requireUser, async (req, res) => {
    parseQuery(req.query, {});
    const orderId = parseShopOrderId(req.params.orderId);
    const doc = await db.collection(COLLECTIONS.vndOrders).findOne({
      _id: orderId,
      userId: req.user._id,
    });
    if (!doc) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    res.status(200).json({ order: toPublicVndOrder(doc) });
  });

  router.post('/orders', attachUser({ db }), requireUser, writeLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      itemId: itemIdField,
      provider: jsonOneOf(SHOP_PROVIDERS),
    });
    await ready();

    const isSimulated = SIMULATED_PROVIDERS.has(body.provider);
    if (!isSimulated && body.provider !== 'sepolia_eth' && !isFiatProviderConfigured(config, body.provider)) {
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

    let payToAddress = null;
    let expectedWei = null;
    if (body.provider === 'sepolia_eth') {
      payToAddress = await getOwnerAddress(db);
      if (!payToAddress) {
        throw new ApiError(
          503,
          'TREASURY_UNAVAILABLE',
          'Chưa đồng bộ địa chỉ ví nhận ETH Sepolia từ hợp đồng sàn. Hãy thử lại sau.',
        );
      }
      expectedWei = vndToWei(item.priceVnd, vndPerEth);
    }

    const nowMs = now();
    const orderId = generateShopOrderId(nowMs);
    const bankCfg =
      body.provider === 'bank_transfer' ? getFiatProviderConfig(config, 'bank_transfer') : null;

    const statusNote =
      body.provider === 'sepolia_eth'
        ? 'Hãy chuyển đúng số ETH Sepolia qua MetaMask rồi bấm xác nhận giao dịch.'
        : body.provider === 'bank_transfer'
          ? 'Quét mã QR động và giữ nguyên nội dung chuyển khoản; hệ thống tự động đối soát qua SePay.'
          : isSimulated
            ? 'Đang chờ xác nhận thanh toán thử (mô phỏng — 0 ₫ thật).'
            : 'Đang chờ thanh toán trên cổng thử nghiệm (sandbox).';

    const order = {
      _id: orderId,
      userId: req.user._id,
      itemId: item._id,
      itemName: item.name,
      art: item.art,
      provider: body.provider,
      amountVnd: item.priceVnd,
      ...(payToAddress ? { payToAddress, expectedWei } : {}),
      ...(bankCfg ? { bankTransfer: buildBankTransferDetails({ cfg: bankCfg, order: { _id: orderId, amountVnd: item.priceVnd } }) } : {}),
      orderInfo: `Thanh toan Atalier ${item._id}`,
      status: 'pending',
      statusNote,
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
      if (!SIMULATED_PROVIDERS.has(existing.provider)) {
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

  router.post(
    '/orders/:orderId/verify-eth',
    attachUser({ db }),
    requireUser,
    writeLimiter,
    async (req, res) => {
      const orderId = parseShopOrderId(req.params.orderId);
      const body = parseJsonBody(req.body, {
        txHash: txHashField,
      });

      const ordersCol = db.collection(COLLECTIONS.vndOrders);
      const existing = await ordersCol.findOne({ _id: orderId, userId: req.user._id });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      if (existing.provider !== 'sepolia_eth') {
        throw new ApiError(400, 'INVALID_PROVIDER', 'Đơn hàng này không dùng phương thức ETH Sepolia.');
      }
      if (existing.status !== 'pending') {
        throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
      }

      let verified;
      try {
        verified = await verifyEthTx({ config, txHash: body.txHash, order: existing });
      } catch {
        throw new ApiError(
          502,
          'RPC_ERROR',
          'Không truy vấn được mạng thử nghiệm Sepolia. Hãy thử kiểm tra lại sau vài giây.',
        );
      }

      const { tx, receipt } = verified ?? {};
      if (!tx || !receipt) {
        throw new ApiError(
          409,
          'TX_NOT_CONFIRMED',
          'Giao dịch chưa được xác nhận trên Sepolia. Đợi vài giây rồi bấm kiểm tra lại.',
        );
      }
      if (receipt.status !== 1 && receipt.status !== 1n) {
        throw new ApiError(400, 'TX_FAILED', 'Giao dịch Sepolia đã thất bại trên chuỗi.');
      }
      const actualTo = typeof tx.to === 'string' ? tx.to.toLowerCase() : '';
      if (!actualTo || actualTo !== String(existing.payToAddress ?? '').toLowerCase()) {
        throw new ApiError(
          400,
          'TX_WRONG_RECIPIENT',
          'Địa chỉ nhận trên giao dịch không khớp địa chỉ thanh toán của đơn hàng.',
        );
      }
      const actualValue = BigInt(String(tx.value ?? '0'));
      const expectedValue = BigInt(String(existing.expectedWei ?? '0'));
      if (expectedValue <= 0n || actualValue < expectedValue) {
        throw new ApiError(
          400,
          'TX_AMOUNT_TOO_LOW',
          'Số ETH gửi trên chuỗi nhỏ hơn số tiền của đơn hàng.',
        );
      }

      try {
        await db.collection(COLLECTIONS.paymentWebhooks).insertOne({
          _id: `sepolia_eth:${body.txHash}`,
          provider: 'sepolia_eth',
          orderId,
          rawCode: 'sepolia',
          receivedAt: new Date(now()),
        });
      } catch (err) {
        if (isDuplicateKey(err)) {
          throw new ApiError(
            409,
            'TX_ALREADY_USED',
            'Mã giao dịch Sepolia này đã được sử dụng cho một đơn hàng khác.',
          );
        }
        throw err;
      }

      const settled = await settleVndShopOrder({
        db,
        orderId,
        providerTxId: body.txHash,
        rawCode: 'sepolia',
        txHash: body.txHash,
        simulated: false,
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
