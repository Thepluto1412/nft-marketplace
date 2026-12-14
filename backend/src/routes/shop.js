'use strict';

const express = require('express');
const { JsonRpcProvider } = require('ethers');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange } = require('../api/validate');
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
  isValidPaypalOrderId,
  vndToUsd,
  createPaypalOrder,
  capturePaypalOrder,
  getPaypalOrder,
  verifyPaypalCapture,
  PaypalNetworkError,
  PaypalApiError,
} = require('../payments/paypal');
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
const SHOP_PROVIDERS = Object.freeze(['bank_transfer', 'vnpay', 'momo', 'paypal', 'sepolia_eth']);
const SHOP_ORDER_STATUSES = Object.freeze([
  'pending',
  'paid_processing',
  'completed',
  'refund_required',
  'refunded',
  'failed',
  'cancelled',
]);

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
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const writeLimiter = createRateLimiter('write', { db, overrides: rateLimits, mode });
  const webhookLimiter = createRateLimiter('webhook', { db, overrides: rateLimits, mode });
  const publicOrigin = config?.publicOrigin || 'http://localhost:5173';
  const vndPerEth = config?.fiat?.vndPerEth ?? 80_000_000;
  const verifyEthTx = typeof ethTxVerifier === 'function' ? ethTxVerifier : defaultEthTxVerifier;
  const inFlightPaypalCaptures = new Map();

  function redirectToShop(res, params) {
    const url = new URL('/shop', publicOrigin);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
    res.redirect(302, url.toString());
  }

  async function runPaypalCapture(order, req) {
    if (order.status === 'completed') {
      return { outcome: 'success', order };
    }
    if (order.status === 'cancelled') {
      return { outcome: 'cancelled', order };
    }
    if (order.status !== 'pending') {
      return { outcome: 'error', order };
    }

    const ordersCol = db.collection(COLLECTIONS.vndOrders);
    // PayPal đã nhận lệnh capture nhưng đang xử lý (PENDING): tiền có thể đã bị giữ. Không cho hết hạn
    // và không capture lại (PayPal-Request-Id sẽ trả kết quả cũ); chỉ đọc lại trạng thái đơn PayPal.
    const captureStarted = order.paypalStatus === 'PENDING' || Boolean(order.paypalCaptureId);
    if (!captureStarted && order.expiresAt && now() > new Date(order.expiresAt).getTime()) {
      const expired = await ordersCol.findOneAndUpdate(
        { _id: order._id, status: 'pending' },
        {
          $set: {
            status: 'failed',
            paypalStatus: 'EXPIRED',
            statusNote: 'Đơn thanh toán PayPal đã hết hạn.',
            updatedAt: new Date(now()),
          },
        },
        { returnDocument: 'after' },
      );
      return { outcome: 'error', order: expired ?? order };
    }

    if (!isFiatProviderConfigured(config, 'paypal') || !isValidPaypalOrderId(order.paypalOrderId)) {
      return { outcome: 'error', order };
    }

    let capturePayload;
    try {
      capturePayload = captureStarted
        ? await getPaypalOrder({
            config,
            paypalOrderId: order.paypalOrderId,
            fetcher: fiatFetcher,
            now,
          })
        : await capturePaypalOrder({
            config,
            orderId: order._id,
            paypalOrderId: order.paypalOrderId,
            fetcher: fiatFetcher,
            now,
          });
    } catch (err) {
      if (err instanceof PaypalNetworkError) {
        return { outcome: 'network_error', order };
      }
      if (err instanceof PaypalApiError && err.issue === 'INSTRUMENT_DECLINED') {
        const updated = await ordersCol.findOneAndUpdate(
          { _id: order._id, status: 'pending' },
          {
            $set: {
              paypalStatus: 'DECLINED',
              statusNote: 'Phương thức thanh toán bị từ chối trên PayPal. Bạn có thể thử lại hoặc hủy đơn.',
              updatedAt: new Date(now()),
            },
          },
          { returnDocument: 'after' },
        );
        return { outcome: 'declined', order: updated ?? order };
      }
      return { outcome: 'error', order };
    }

    const verified = verifyPaypalCapture(capturePayload, {
      expectedOrderId: order._id,
      expectedAmountUsd: order.amountUsd,
    });

    if (verified.ok) {
      const settled = await settleVndShopOrder({
        db,
        orderId: order._id,
        providerTxId: verified.captureId,
        rawCode: 'COMPLETED',
        paypalCaptureId: verified.captureId,
        paypalStatus: 'COMPLETED',
        simulated: false,
        // PayPal đã thu tiền: nếu người mua vừa bấm hủy đơn trong lúc capture thì vẫn giao (hoặc chuyển
        // sang cần hoàn tiền khi hết hàng), như chuyển khoản đến muộn.
        allowCancelled: true,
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
        return {
          outcome: settled.order?.status === 'completed' ? 'success' : 'error',
          order: settled.order ?? order,
        };
      }
      if (settled.order?.status === 'refund_required') {
        return { outcome: 'error', order: settled.order };
      }
      return { outcome: 'success', order: settled.order ?? order };
    }

    if (verified.captured) {
      const refundReason =
        verified.reason === 'CUSTOM_ID_MISMATCH'
          ? 'Mã đơn PayPal (custom_id) không khớp đơn hàng sau khi đã thu tiền.'
          : 'Số tiền hoặc loại tiền PayPal đã thu không khớp với đơn hàng.';
      const nowDate = new Date(now());
      const refunded = await ordersCol.findOneAndUpdate(
        { _id: order._id, status: { $in: ['pending', 'cancelled'] } },
        {
          $set: {
            status: 'refund_required',
            providerTxId: verified.captureId ? String(verified.captureId).slice(0, 64) : null,
            providerCode: 'MISMATCH',
            paypalCaptureId: verified.captureId ? String(verified.captureId).slice(0, 64) : null,
            paypalStatus: 'COMPLETED',
            refundReason,
            statusNote: `Cần hoàn tiền PayPal: ${refundReason}`,
            paidAt: nowDate,
            updatedAt: nowDate,
          },
        },
        { returnDocument: 'after' },
      );
      if (alerts) {
        await alerts.record({
          ip: req?.ip ?? null,
          type: 'FIAT_AMOUNT_MISMATCH',
          sid: 'SHOP-paypal-amount',
          message: `Dữ liệu capture PayPal không khớp đơn vật phẩm ${order._id}`,
          evidence: {
            orderId: order._id,
            expectedAmountUsd: order.amountUsd,
            receivedAmountUsd: verified.receivedAmount ?? null,
            receivedCurrency: verified.receivedCurrency ?? null,
            reason: verified.reason,
          },
          action: 'logged',
          mode: modeStore ? modeStore.get() : mode,
        });
      }
      if (refunded && notifier && typeof notifier.notifyOrderPaid === 'function') {
        Promise.resolve(notifier.notifyOrderPaid(refunded)).catch(() => {});
      }
      return { outcome: 'error', order: refunded ?? order };
    }

    if (verified.pending) {
      const pendingOrder = await ordersCol.findOneAndUpdate(
        { _id: order._id, status: 'pending' },
        {
          $set: {
            paypalStatus: 'PENDING',
            ...(verified.captureId ? { paypalCaptureId: String(verified.captureId).slice(0, 64) } : {}),
            statusNote: 'PayPal đang xử lý thanh toán',
            updatedAt: new Date(now()),
          },
        },
        { returnDocument: 'after' },
      );
      return { outcome: 'pending', order: pendingOrder ?? order };
    }

    if (verified.orderStatus) {
      await ordersCol.updateOne(
        { _id: order._id, status: 'pending' },
        {
          $set: {
            paypalStatus: String(verified.orderStatus).slice(0, 32),
            updatedAt: new Date(now()),
          },
        },
      );
    }
    const latest = (await ordersCol.findOne({ _id: order._id })) ?? order;
    return { outcome: 'error', order: latest };
  }

  async function processPaypalCaptureForOrder(order, req) {
    const existingPromise = inFlightPaypalCaptures.get(order._id);
    if (existingPromise) {
      return existingPromise;
    }
    const promise = runPaypalCapture(order, req).finally(() => {
      inFlightPaypalCaptures.delete(order._id);
    });
    inFlightPaypalCaptures.set(order._id, promise);
    return promise;
  }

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

    const paypalCfg = getFiatProviderConfig(config, 'paypal');
    res.status(200).json({
      items: docs.map((d) => toPublicVndItem(d, vndPerEth, paypalCfg ? paypalCfg.vndPerUsd : null)),
      vndPerEth,
      paypal: paypalCfg ? { env: paypalCfg.env, vndPerUsd: paypalCfg.vndPerUsd } : null,
      methods: {
        bankTransfer: isFiatProviderConfigured(config, 'bank_transfer'),
        vnpay: isFiatProviderConfigured(config, 'vnpay'),
        momo: isFiatProviderConfigured(config, 'momo'),
        paypal: Boolean(paypalCfg),
        sepoliaEth: Boolean(ownerAddress),
      },
    });
  });

  // PayPal Return URL: trình duyệt quay về sau khi người mua duyệt thanh toán trên PayPal
  router.get('/paypal/return', webhookLimiter, async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!isValidPaypalOrderId(token)) {
      redirectToShop(res, { paypal: 'error' });
      return;
    }
    const order = await db.collection(COLLECTIONS.vndOrders).findOne({
      provider: 'paypal',
      paypalOrderId: token,
    });
    if (!order) {
      redirectToShop(res, { paypal: 'error' });
      return;
    }
    const result = await processPaypalCaptureForOrder(order, req);
    const paramValue = result.outcome === 'network_error' ? 'error' : result.outcome;
    redirectToShop(res, { vndOrder: order._id, paypal: paramValue });
  });

  // PayPal Cancel URL: người mua bấm hủy trên trang PayPal
  router.get('/paypal/cancel', webhookLimiter, async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!isValidPaypalOrderId(token)) {
      redirectToShop(res, { paypal: 'cancelled' });
      return;
    }
    const ordersCol = db.collection(COLLECTIONS.vndOrders);
    const order = await ordersCol.findOne({
      provider: 'paypal',
      paypalOrderId: token,
    });
    if (!order) {
      redirectToShop(res, { paypal: 'cancelled' });
      return;
    }
    if (order.status === 'pending') {
      await ordersCol.updateOne(
        { _id: order._id, status: 'pending' },
        {
          $set: {
            status: 'cancelled',
            paypalStatus: 'CANCELLED',
            statusNote: 'Bạn đã hủy thanh toán trên PayPal.',
            updatedAt: new Date(now()),
          },
        },
      );
    }
    redirectToShop(res, { vndOrder: order._id, paypal: 'cancelled' });
  });

  router.get('/orders', attachUser({ db }), requireUser, async (req, res) => {
    const q = parseQuery(req.query, {
      page: intInRange(1, 10000),
      limit: intInRange(1, 50),
      status: oneOf(SHOP_ORDER_STATUSES),
    });
    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const skip = (page - 1) * limit;
    const baseFilter = { userId: req.user._id };
    const filter = q.status ? { ...baseFilter, status: q.status } : baseFilter;

    const col = db.collection(COLLECTIONS.vndOrders);
    const [docs, total, allCount, completedCount, pendingCount] = await Promise.all([
      col.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(filter),
      col.countDocuments(baseFilter),
      col.countDocuments({ ...baseFilter, status: 'completed' }),
      col.countDocuments({ ...baseFilter, status: 'pending' }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.status(200).json({
      items: docs.map(toPublicVndOrder),
      page,
      limit,
      total,
      totalPages,
      counts: {
        all: allCount,
        completed: completedCount,
        pending: pendingCount,
      },
    });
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

    if (body.provider !== 'sepolia_eth' && !isFiatProviderConfigured(config, body.provider)) {
      throw new ApiError(
        404,
        'PROVIDER_NOT_CONFIGURED',
        `Phương thức thanh toán ${body.provider.toUpperCase()} chưa được cấu hình khóa trên máy chủ.`,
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
    const paypalCfg =
      body.provider === 'paypal' ? getFiatProviderConfig(config, 'paypal') : null;
    const paypalAmountUsd = paypalCfg ? vndToUsd(item.priceVnd, paypalCfg.vndPerUsd) : null;
    const paypalTestMode = paypalCfg ? paypalCfg.env === 'sandbox' : false;

    const statusNote =
      body.provider === 'sepolia_eth'
        ? 'Hãy chuyển đúng số ETH Sepolia qua MetaMask rồi bấm xác nhận giao dịch.'
        : body.provider === 'bank_transfer'
          ? 'Quét mã QR động và giữ nguyên nội dung chuyển khoản; hệ thống tự động đối soát qua SePay.'
          : body.provider === 'paypal'
            ? paypalTestMode
              ? 'Đang chờ thanh toán thử nghiệm (sandbox) trên PayPal.'
              : 'Đang chờ thanh toán bằng USD qua PayPal.'
            : 'Đang chờ thanh toán trên cổng thử nghiệm (sandbox).';

    const order = {
      _id: orderId,
      userId: req.user._id,
      itemId: item._id,
      itemName: item.name,
      art: item.art,
      provider: body.provider,
      amountVnd: item.priceVnd,
      ...(paypalCfg
        ? {
            currency: 'USD',
            amountUsd: paypalAmountUsd,
            testMode: paypalTestMode,
          }
        : {}),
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
    } else if (body.provider === 'paypal') {
      try {
        const created = await createPaypalOrder({
          config,
          order,
          fetcher: fiatFetcher,
          now,
        });
        payUrl = created.payUrl;
        order.paypalOrderId = created.paypalOrderId;
        order.paypalStatus = created.status;
        await ordersCol.updateOne(
          { _id: order._id },
          {
            $set: {
              paypalOrderId: created.paypalOrderId,
              paypalStatus: created.status,
              updatedAt: new Date(now()),
            },
          },
        );
      } catch (err) {
        const isSlow = err instanceof PaypalNetworkError;
        await ordersCol.updateOne(
          { _id: order._id },
          {
            $set: {
              status: 'failed',
              statusNote: isSlow
                ? 'PayPal đang phản hồi chậm, không tạo được phiên thanh toán.'
                : 'Không tạo được phiên thanh toán trên PayPal.',
              updatedAt: new Date(now()),
            },
          },
        );
        throw new ApiError(
          502,
          'PAYMENT_PROVIDER_UNAVAILABLE',
          isSlow
            ? 'PayPal đang phản hồi chậm. Vui lòng thử lại sau.'
            : 'Không tạo được phiên thanh toán trên PayPal. Vui lòng thử lại sau.',
        );
      }
    }

    res.status(201).json({
      order: toPublicVndOrder(order),
      ...(payUrl ? { payUrl } : {}),
    });
  });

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
        config,
        emailTransport,
        notifier,
        now,
      });
      if (settled.outcome === 'already_processed') {
        throw new ApiError(409, 'ORDER_ALREADY_FINAL', 'Đơn hàng này đã được xử lý trước đó.');
      }
      res.status(200).json({ order: toPublicVndOrder(settled.order) });
    },
  );

  router.post(
    '/orders/:orderId/paypal-capture',
    attachUser({ db }),
    requireUser,
    writeLimiter,
    async (req, res) => {
      const orderId = parseShopOrderId(req.params.orderId);
      const existing = await db.collection(COLLECTIONS.vndOrders).findOne({
        _id: orderId,
        userId: req.user._id,
      });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      if (existing.provider !== 'paypal') {
        throw new ApiError(400, 'INVALID_PROVIDER', 'Đơn hàng này không dùng phương thức PayPal.');
      }

      const result = await processPaypalCaptureForOrder(existing, req);
      if (result.outcome === 'network_error') {
        throw new ApiError(
          502,
          'PAYMENT_PROVIDER_UNAVAILABLE',
          'PayPal đang phản hồi chậm. Vui lòng thử lại sau.',
        );
      }
      res.status(200).json({
        order: toPublicVndOrder(result.order),
        paypalResult: result.outcome,
      });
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
