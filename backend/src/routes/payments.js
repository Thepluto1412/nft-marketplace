'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { isAddress } = require('ethers');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange } = require('../api/validate');
const { cleanText, jsonOneOf, jsonTokenId } = require('../api/fields');
const { findNft } = require('../api/queries');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const { attachUser, requireUser } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');
const { isWalletLocked } = require('../auth/accountLock');
const { kycRequired, isWalletKycVerified } = require('../auth/kyc');
const {
  FIAT_PROVIDERS,
  ORDER_TTL_MS,
  getFiatProviderConfig,
  weiToVnd,
  generateOrderId,
  verifyVnpaySignature,
  buildVnpayPaymentUrl,
  verifyMomoSignature,
  createMomoSandboxPayment,
  verifySepayApiKey,
  buildBankTransferDetails,
  toPublicFiatOrder,
  toAdminFiatOrder,
} = require('../payments/fiat');
const { SHOP_ORDER_PREFIX, settleVndShopOrder } = require('../payments/catalog');

const ORDER_ID_RE = /^AT[A-Z0-9]{10,32}$/;
const SANDBOX_HOLD_NOTE =
  'Đã nhận xác nhận thanh toán thử nghiệm (sandbox). Tính năng tự động ký giao dịch mua bằng ví nóng trên Sepolia đang tắt để bảo vệ khóa bí mật; NFT chỉ đổi chủ khi có giao dịch trên chuỗi.';

function optionalAddressField(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string' || !isAddress(raw.trim())) {
    throw new Error('không phải địa chỉ ví Ethereum hợp lệ');
  }
  return raw.trim().toLowerCase();
}

function parseOrderIdParam(raw) {
  const s = String(raw ?? '').trim();
  if (!ORDER_ID_RE.test(s)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Mã đơn hàng không hợp lệ.');
  }
  return s;
}

async function recordFiatAlert(alerts, modeStore, fallbackMode, req, type, sid, message, evidence) {
  if (!alerts) return;
  await alerts.record({
    ip: req.ip,
    type,
    sid,
    message,
    evidence,
    action: 'logged',
    mode: modeStore ? modeStore.get() : fallbackMode,
  });
}

/**
 * Xử lý thông báo thanh toán (IPN/webhook) nguyên tử, chống xử lý trùng và tự đánh dấu hoàn tiền nếu giao NFT lỗi.
 */
async function processPaymentWebhook({
  db,
  config,
  alerts,
  modeStore,
  req,
  provider,
  orderId,
  providerTxId,
  amountVnd,
  success,
  rawCode,
  fulfillOrder = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const fallbackMode = config?.mode ?? 'IDS';

  // Hỗ trợ IPN VNPay / MoMo sandbox cho cả đơn vật phẩm số ngoài chuỗi trong Cửa hàng VND (mã ATS...).
  if (typeof orderId === 'string' && orderId.startsWith(SHOP_ORDER_PREFIX)) {
    const shopCol = db.collection(COLLECTIONS.vndOrders);
    const shopOrder = await shopCol.findOne({ _id: orderId });
    if (!shopOrder || shopOrder.provider !== provider) {
      return { outcome: 'not_found' };
    }
    if (!Number.isSafeInteger(amountVnd) || amountVnd !== shopOrder.amountVnd) {
      await recordFiatAlert(
        alerts,
        modeStore,
        fallbackMode,
        req,
        'FIAT_AMOUNT_MISMATCH',
        `SHOP-${provider}-amount`,
        `Số tiền webhook ${provider.toUpperCase()} không khớp đơn vật phẩm VND ${orderId}`,
        { orderId, expectedVnd: shopOrder.amountVnd, receivedVnd: Number(amountVnd) || 0 },
      );
      return { outcome: 'amount_mismatch' };
    }
    if (providerTxId) {
      try {
        await db.collection(COLLECTIONS.paymentWebhooks).insertOne({
          _id: `${provider}:${String(providerTxId).slice(0, 64)}`,
          provider,
          orderId,
          rawCode: String(rawCode ?? '').slice(0, 32),
          receivedAt: new Date(now()),
        });
      } catch (err) {
        if (isDuplicateKey(err)) return { outcome: 'already_processed', order: shopOrder };
        throw err;
      }
    }
    if (!success) {
      const failed = await shopCol.findOneAndUpdate(
        { _id: orderId, status: 'pending' },
        {
          $set: {
            status: 'failed',
            providerTxId: providerTxId ? String(providerTxId).slice(0, 64) : null,
            providerCode: String(rawCode ?? '').slice(0, 32),
            statusNote: 'Thanh toán thử nghiệm không thành công hoặc đã bị hủy.',
            updatedAt: new Date(now()),
          },
        },
        { returnDocument: 'after' },
      );
      return failed ? { outcome: 'ok', order: failed } : { outcome: 'already_processed', order: shopOrder };
    }
    return settleVndShopOrder({
      db,
      orderId,
      providerTxId,
      rawCode,
      simulated: false,
      allowCancelled: provider === 'bank_transfer',
      alerts,
      modeStore,
      fallbackMode,
      req,
      config,
      emailTransport,
      notifier,
      now,
    });
  }

  const ordersCol = db.collection(COLLECTIONS.fiatOrders);
  const order = await ordersCol.findOne({ _id: orderId });
  if (!order || order.provider !== provider) {
    return { outcome: 'not_found' };
  }

  if (!Number.isSafeInteger(amountVnd) || amountVnd !== order.amountVnd) {
    await recordFiatAlert(
      alerts,
      modeStore,
      fallbackMode,
      req,
      'FIAT_AMOUNT_MISMATCH',
      `FIAT-${provider}-amount`,
      `Số tiền webhook ${provider.toUpperCase()} không khớp đơn ${orderId}`,
      { orderId, expectedVnd: order.amountVnd, receivedVnd: Number(amountVnd) || 0 },
    );
    return { outcome: 'amount_mismatch' };
  }

  const nowMs = now();
  const nowDate = new Date(nowMs);
  const txKey = providerTxId ? `${provider}:${String(providerTxId).slice(0, 64)}` : null;

  if (txKey) {
    try {
      await db.collection(COLLECTIONS.paymentWebhooks).insertOne({
        _id: txKey,
        provider,
        orderId,
        rawCode: String(rawCode ?? '').slice(0, 32),
        receivedAt: nowDate,
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        return { outcome: 'already_processed', order };
      }
      throw err;
    }
  }

  if (!success) {
    const failed = await ordersCol.findOneAndUpdate(
      { _id: orderId, status: 'pending' },
      {
        $set: {
          status: 'failed',
          providerTxId: providerTxId ? String(providerTxId).slice(0, 64) : null,
          providerCode: String(rawCode ?? '').slice(0, 32),
          statusNote: 'Thanh toán thử nghiệm không thành công hoặc đã bị hủy.',
          updatedAt: nowDate,
        },
      },
      { returnDocument: 'after' },
    );
    if (!failed) {
      return { outcome: 'already_processed', order };
    }
    return { outcome: 'ok', order: failed };
  }

  // Khóa đơn hàng & giữ chỗ duy nhất cho (nft, tokenId) để hai đơn trả tiền song song không bán trùng 1 NFT.
  let lockedOrder;
  try {
    lockedOrder = await ordersCol.findOneAndUpdate(
      { _id: orderId, status: 'pending' },
      {
        $set: {
          status: 'paid_processing',
          settlementLock: true,
          providerTxId: providerTxId ? String(providerTxId).slice(0, 64) : null,
          providerCode: String(rawCode ?? '').slice(0, 32),
          paidAt: nowDate,
          updatedAt: nowDate,
        },
      },
      { returnDocument: 'after' },
    );
  } catch (err) {
    if (isDuplicateKey(err)) {
      const reason = 'NFT này đã có đơn thanh toán thử nghiệm khác đang chờ xử lý trước đó.';
      const needRefund = await ordersCol.findOneAndUpdate(
        { _id: orderId, status: 'pending' },
        {
          $set: {
            status: 'refund_required',
            providerTxId: providerTxId ? String(providerTxId).slice(0, 64) : null,
            providerCode: String(rawCode ?? '').slice(0, 32),
            paidAt: nowDate,
            refundReason: reason,
            statusNote: 'Cần hoàn tiền thử nghiệm do trùng đơn thanh toán.',
            updatedAt: nowDate,
          },
          $unset: { settlementLock: '' },
        },
        { returnDocument: 'after' },
      );
      if (!needRefund) return { outcome: 'already_processed', order };
      await recordFiatAlert(
        alerts,
        modeStore,
        fallbackMode,
        req,
        'FIAT_REFUND_REQUIRED',
        `FIAT-${provider}-conflict`,
        `Đơn ${orderId} cần hoàn tiền do trùng giữ chỗ NFT #${order.tokenId}`,
        { orderId, tokenId: order.tokenId, amountVnd: order.amountVnd },
      );
      return { outcome: 'ok', order: needRefund };
    }
    throw err;
  }

  if (!lockedOrder) {
    return { outcome: 'already_processed', order };
  }

  const markRefund = async (reason, sidSuffix) => {
    const refundedState = await ordersCol.findOneAndUpdate(
      { _id: orderId },
      {
        $set: {
          status: 'refund_required',
          refundReason: reason,
          statusNote: `Không thể giao NFT: ${reason} Đơn đã chuyển sang hàng đợi hoàn tiền.`,
          updatedAt: new Date(now()),
        },
        $unset: { settlementLock: '' },
      },
      { returnDocument: 'after' },
    );
    await recordFiatAlert(
      alerts,
      modeStore,
      fallbackMode,
      req,
      'FIAT_REFUND_REQUIRED',
      `FIAT-${provider}-${sidSuffix}`,
      `Đơn ${orderId} cần hoàn tiền (${reason})`,
      { orderId, tokenId: order.tokenId, amountVnd: order.amountVnd },
    );
    return { outcome: 'ok', order: refundedState };
  };

  // Kiểm tra lại tình trạng NFT và ví nhận ngay thời điểm nhận tiền.
  const [nftDoc, recipientLocked, recipientKycOk] = await Promise.all([
    findNft(db, config, order.tokenId),
    isWalletLocked(db, order.recipientAddress),
    kycRequired(config) ? isWalletKycVerified(db, order.recipientAddress) : Promise.resolve(true),
  ]);

  if (
    !nftDoc ||
    nftDoc.hidden ||
    !nftDoc.listing ||
    nftDoc.listingStatus !== 'active' ||
    nftDoc.listing.priceWei !== order.priceWei ||
    nftDoc.listing.seller !== order.seller
  ) {
    return markRefund('NFT không còn niêm yết hợp lệ với mức giá đã khóa.', 'listing-changed');
  }
  if (recipientLocked) {
    return markRefund('Ví nhận NFT đang bị khóa trên website.', 'recipient-locked');
  }
  if (!recipientKycOk) {
    return markRefund('Ví nhận NFT chưa hoàn tất xác minh KYC 18+.', 'recipient-kyc');
  }

  // Mặc định production luôn là sandbox_hold (không nạp hay ký khóa ví nóng lên Sepolia).
  // Tham số fulfillOrder chỉ được tiêm trong kiểm thử để kiểm chứng nhánh hoàn tiền khi chuyển NFT lỗi.
  if (typeof fulfillOrder === 'function') {
    try {
      const result = await fulfillOrder(lockedOrder);
      const completed = await ordersCol.findOneAndUpdate(
        { _id: orderId },
        {
          $set: {
            status: 'completed',
            settlementTxHash: result?.txHash ? String(result.txHash) : null,
            statusNote: 'Đã hoàn tất chuyển NFT.',
            updatedAt: new Date(now()),
          },
          $unset: { settlementLock: '' },
        },
        { returnDocument: 'after' },
      );
      return { outcome: 'ok', order: completed };
    } catch {
      return markRefund('Giao dịch chuyển NFT thất bại.', 'transfer-failed');
    }
  }

  const held = await ordersCol.findOneAndUpdate(
    { _id: orderId },
    {
      $set: {
        status: 'awaiting_settlement',
        statusNote: SANDBOX_HOLD_NOTE,
        updatedAt: new Date(now()),
      },
    },
    { returnDocument: 'after' },
  );
  return { outcome: 'ok', order: held };
}

/**
 * Router riêng cho MoMo IPN (POST server-to-server, không có header Origin của trình duyệt).
 * Được gắn trước createOriginCheck và bảo vệ bằng chữ ký HMAC-SHA256 bắt buộc.
 */
function createMomoIpnRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  fulfillOrder = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const webhookLimiter = createRateLimiter('webhook', { db, overrides: rateLimits, mode });

  router.post(
    '/',
    featureGate(config, 'fiatSandbox'),
    webhookLimiter,
    express.json({ limit: '10kb' }),
    async (req, res) => {
      const cfg = getFiatProviderConfig(config, 'momo');
      if (!cfg) {
        res.status(404).json({ resultCode: 99, message: 'MoMo sandbox chưa được cấu hình' });
        return;
      }
      const body = req.body;
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        body.partnerCode !== cfg.partnerCode ||
        !verifyMomoSignature(body, cfg.accessKey, cfg.secretKey)
      ) {
        await recordFiatAlert(
          alerts,
          modeStore,
          mode,
          req,
          'FIAT_BAD_SIGNATURE',
          'FIAT-momo-sig',
          'Từ chối webhook MoMo sandbox vì sai chữ ký HMAC-SHA256',
          { orderId: typeof body?.orderId === 'string' ? body.orderId.slice(0, 40) : null },
        );
        res.status(400).json({ resultCode: 13, message: 'Chữ ký không hợp lệ' });
        return;
      }

      const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
      const amountVnd = Number(body.amount);
      const resultCode = Number(body.resultCode);
      const transId = body.transId !== undefined && body.transId !== null ? String(body.transId) : '';

      const out = await processPaymentWebhook({
        db,
        config,
        alerts,
        modeStore,
        req,
        provider: 'momo',
        orderId,
        providerTxId: transId,
        amountVnd,
        success: resultCode === 0,
        rawCode: resultCode,
        fulfillOrder,
        emailTransport,
        notifier,
        now,
      });

      if (out.outcome === 'not_found') {
        res.status(200).json({ resultCode: 20, message: 'Không tìm thấy đơn hàng' });
        return;
      }
      if (out.outcome === 'amount_mismatch') {
        res.status(200).json({ resultCode: 20, message: 'Sai số tiền đơn hàng' });
        return;
      }
      res.status(200).json({
        resultCode: 0,
        message: out.outcome === 'already_processed' ? 'Đơn hàng đã được xử lý trước đó' : 'Đã ghi nhận',
      });
    },
  );

  return router;
}

function detectSepayAuthScheme(authHeader) {
  const trimmed = String(authHeader ?? '').trim();
  if (!trimmed) return 'không có';
  const firstToken = trimmed.split(/\s+/, 1)[0].toLowerCase();
  if (firstToken === 'apikey') return 'Apikey';
  if (firstToken === 'bearer') return 'Bearer';
  return 'khác';
}

function extractSepayOrderId(body) {
  if (!body || typeof body !== 'object') return '';
  if (typeof body.code === 'string' && ORDER_ID_RE.test(body.code.trim().toUpperCase())) {
    return body.code.trim().toUpperCase();
  }
  const fields = [body.content, body.description];
  for (const raw of fields) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const compact = raw.replace(/[^A-Za-z0-9]/g, '');
    const exact = compact.match(/(ATS?\d{14}[A-F0-9]{8})/i);
    if (exact) return exact[1].toUpperCase();
    const fallback = compact.match(/(ATS?\d{10,16}[A-F0-9]{6,12})/i);
    if (fallback) return fallback[1].toUpperCase();
  }
  return '';
}

/**
 * Router riêng cho Webhook SePay (POST server-to-server, không có header Origin của trình duyệt).
 * Bảo vệ bằng Authorization: Apikey <SEPAY_WEBHOOK_API_KEY> với so sánh constant-time.
 */
function createSepayWebhookRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  fulfillOrder = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const webhookLimiter = createRateLimiter('webhook', { db, overrides: rateLimits, mode });

  const recordSepaySeen = async (lastOutcome) => {
    try {
      await db.collection(COLLECTIONS.settings).updateOne(
        { _id: 'sepay-webhook' },
        {
          $set: {
            lastSeenAt: new Date(now()),
            lastOutcome: String(lastOutcome).slice(0, 40),
          },
        },
        { upsert: true },
      );
    } catch {
      // Không để lỗi cập nhật dấu vết làm hỏng phản hồi webhook
    }
  };

  const recordUnmatchedTransfer = async ({ req, rawTxId, amountVnd }) => {
    const nowDate = new Date(now());
    const txKeyPart = rawTxId
      ? String(rawTxId).slice(0, 64)
      : `unmatched-${nowDate.getTime()}-${crypto.randomBytes(4).toString('hex')}`;
    const docId = `bank_transfer:${txKeyPart}`;
    let inserted = false;
    try {
      await db.collection(COLLECTIONS.paymentWebhooks).insertOne({
        _id: docId,
        provider: 'bank_transfer',
        orderId: null,
        outcome: 'unmatched',
        amountVnd: Number.isSafeInteger(amountVnd) && amountVnd >= 0 ? amountVnd : 0,
        receivedAt: nowDate,
      });
      inserted = true;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }

    if (inserted) {
      await recordFiatAlert(
        alerts,
        modeStore,
        mode,
        req,
        'FIAT_UNMATCHED_TRANSFER',
        'FIAT-sepay-unmatched',
        'Nhận chuyển khoản SePay không khớp đơn hàng nào',
        {
          amountVnd: Number.isSafeInteger(amountVnd) && amountVnd >= 0 ? amountVnd : 0,
          providerTxId: rawTxId ? String(rawTxId).slice(0, 64) : null,
        },
      );
    }
  };

  router.post(
    '/',
    featureGate(config, 'fiatSandbox'),
    webhookLimiter,
    express.json({ limit: '10kb' }),
    async (req, res) => {
      const cfg = getFiatProviderConfig(config, 'bank_transfer');
      if (!cfg) {
        res.status(404).json({ success: false, message: 'Chuyển khoản SePay chưa được cấu hình' });
        return;
      }
      const authHeader = req.get('authorization') || '';
      if (!verifySepayApiKey(authHeader, cfg.webhookApiKey)) {
        await recordFiatAlert(
          alerts,
          modeStore,
          mode,
          req,
          'FIAT_BAD_SIGNATURE',
          'FIAT-sepay-apikey',
          'Từ chối webhook SePay vì sai hoặc thiếu Authorization Apikey',
          { path: req.originalUrl, authScheme: detectSepayAuthScheme(authHeader) },
        );
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        await recordSepaySeen('invalid_payload');
        res.status(400).json({ success: false, message: 'Payload không hợp lệ' });
        return;
      }
      if (body.transferType !== 'in') {
        await recordSepaySeen('ignored');
        res.status(200).json({ success: true, ignored: true });
        return;
      }

      const rawTxId =
        body.id !== undefined && body.id !== null && String(body.id).trim() !== ''
          ? `sepay-${String(body.id).trim()}`
          : body.referenceCode
            ? `ref-${String(body.referenceCode).trim()}`
            : '';
      const amountVnd = Number.isFinite(Number(body.transferAmount))
        ? Math.round(Number(body.transferAmount))
        : -1;

      const orderId = extractSepayOrderId(body);
      if (!orderId) {
        await recordUnmatchedTransfer({ req, rawTxId, amountVnd });
        await recordSepaySeen('unmatched');
        res.status(200).json({ success: true, unmatched: true });
        return;
      }

      const out = await processPaymentWebhook({
        db,
        config,
        alerts,
        modeStore,
        req,
        provider: 'bank_transfer',
        orderId,
        providerTxId: rawTxId,
        amountVnd,
        success: true,
        rawCode: String(body.gateway || 'sepay').slice(0, 32),
        fulfillOrder,
        emailTransport,
        notifier,
        now,
      });

      if (out.outcome === 'not_found') {
        await recordUnmatchedTransfer({ req, rawTxId, amountVnd });
        await recordSepaySeen('unmatched');
        res.status(200).json({ success: true, unmatched: true });
        return;
      }

      await recordSepaySeen(out.outcome);
      res.status(200).json({
        success: true,
        outcome: out.outcome,
      });
    },
  );

  return router;
}

/**
 * Router thanh toán VND thử nghiệm (VNPay & MoMo sandbox), gắn tại /api/payments.
 */
function createPaymentsRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  fiatFetcher = null,
  fulfillOrder = null,
  emailTransport = null,
  notifier = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const writeLimiter = createRateLimiter('write', { db, overrides: rateLimits, mode });
  const webhookLimiter = createRateLimiter('webhook', { db, overrides: rateLimits, mode });
  const publicOrigin = config?.publicOrigin || 'http://localhost:5173';

  router.use(featureGate(config, 'fiatSandbox'));

  // VNPay IPN (GET server-to-server, kiểm chữ ký HMAC-SHA512 bắt buộc)
  router.get('/vnpay/ipn', webhookLimiter, async (req, res) => {
    const cfg = getFiatProviderConfig(config, 'vnpay');
    if (!cfg || req.query.vnp_TmnCode !== cfg.tmnCode || !verifyVnpaySignature(req.query, cfg.hashSecret)) {
      await recordFiatAlert(
        alerts,
        modeStore,
        mode,
        req,
        'FIAT_BAD_SIGNATURE',
        'FIAT-vnpay-sig',
        'Từ chối IPN VNPay sandbox vì sai chữ ký HMAC-SHA512',
        { orderId: typeof req.query.vnp_TxnRef === 'string' ? req.query.vnp_TxnRef.slice(0, 40) : null },
      );
      res.status(200).json({ RspCode: '97', Message: 'Invalid signature' });
      return;
    }

    const orderId = typeof req.query.vnp_TxnRef === 'string' ? req.query.vnp_TxnRef.trim() : '';
    const rawAmount = typeof req.query.vnp_Amount === 'string' ? req.query.vnp_Amount : '';
    const amountVnd = /^\d{1,15}$/.test(rawAmount) && Number(rawAmount) % 100 === 0
      ? Number(rawAmount) / 100
      : -1;
    const providerTxId = typeof req.query.vnp_TransactionNo === 'string' ? req.query.vnp_TransactionNo : '';
    const rspCode = typeof req.query.vnp_ResponseCode === 'string' ? req.query.vnp_ResponseCode : '';
    const txStatus = typeof req.query.vnp_TransactionStatus === 'string' ? req.query.vnp_TransactionStatus : '';

    const out = await processPaymentWebhook({
      db,
      config,
      alerts,
      modeStore,
      req,
      provider: 'vnpay',
      orderId,
      providerTxId,
      amountVnd,
      success: rspCode === '00' && txStatus === '00',
      rawCode: `${rspCode}/${txStatus}`,
      fulfillOrder,
      emailTransport,
      notifier,
      now,
    });

    if (out.outcome === 'not_found') {
      res.status(200).json({ RspCode: '01', Message: 'Order not found' });
      return;
    }
    if (out.outcome === 'amount_mismatch') {
      res.status(200).json({ RspCode: '04', Message: 'Invalid amount' });
      return;
    }
    if (out.outcome === 'already_processed') {
      res.status(200).json({ RspCode: '02', Message: 'Order already confirmed' });
      return;
    }
    res.status(200).json({ RspCode: '00', Message: 'Confirm Success' });
  });

  // VNPay Return URL (chuyển người dùng về trang NFT, không tự tin trạng thái nếu sai chữ ký)
  router.get('/vnpay/return', async (req, res) => {
    const cfg = getFiatProviderConfig(config, 'vnpay');
    const orderId = typeof req.query.vnp_TxnRef === 'string' ? req.query.vnp_TxnRef.trim() : '';
    const validSig = Boolean(cfg && req.query.vnp_TmnCode === cfg.tmnCode && verifyVnpaySignature(req.query, cfg.hashSecret));
    const isShopOrder = ORDER_ID_RE.test(orderId) && orderId.startsWith(SHOP_ORDER_PREFIX);
    const order =
      !isShopOrder && ORDER_ID_RE.test(orderId)
        ? await db.collection(COLLECTIONS.fiatOrders).findOne({ _id: orderId }, { projection: { tokenId: 1 } })
        : null;
    const targetPath = isShopOrder ? '/shop' : order ? `/item/${order.tokenId}` : '/account';
    const url = new URL(targetPath, publicOrigin);
    if (isShopOrder) url.searchParams.set('vndOrder', orderId);
    else if (order) url.searchParams.set('fiatOrder', order._id);
    const ok = validSig && req.query.vnp_ResponseCode === '00' && req.query.vnp_TransactionStatus === '00';
    url.searchParams.set('fiatResult', validSig ? (ok ? 'ok' : 'failed') : 'invalid');
    res.redirect(302, url.toString());
  });

  // MoMo Return URL
  router.get('/momo/return', async (req, res) => {
    const cfg = getFiatProviderConfig(config, 'momo');
    const orderId = typeof req.query.orderId === 'string' ? req.query.orderId.trim() : '';
    const validSig = Boolean(
      cfg &&
        req.query.partnerCode === cfg.partnerCode &&
        verifyMomoSignature(req.query, cfg.accessKey, cfg.secretKey),
    );
    const isShopOrder = ORDER_ID_RE.test(orderId) && orderId.startsWith(SHOP_ORDER_PREFIX);
    const order =
      !isShopOrder && ORDER_ID_RE.test(orderId)
        ? await db.collection(COLLECTIONS.fiatOrders).findOne({ _id: orderId }, { projection: { tokenId: 1 } })
        : null;
    const targetPath = isShopOrder ? '/shop' : order ? `/item/${order.tokenId}` : '/account';
    const url = new URL(targetPath, publicOrigin);
    if (isShopOrder) url.searchParams.set('vndOrder', orderId);
    else if (order) url.searchParams.set('fiatOrder', order._id);
    const ok = validSig && String(req.query.resultCode) === '0';
    url.searchParams.set('fiatResult', validSig ? (ok ? 'ok' : 'failed') : 'invalid');
    res.redirect(302, url.toString());
  });

  // Các API tạo / xem / hủy đơn của người dùng đã đăng nhập
  router.post('/fiat/orders', attachUser({ db }), requireUser, writeLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      tokenId: jsonTokenId,
      provider: jsonOneOf(FIAT_PROVIDERS),
      recipientAddress: optionalAddressField,
    });

    // Chuyển khoản ngân hàng là tiền thật, nhưng đơn NFT chỉ giữ chỗ (sandbox_hold): NFT không được
    // chuyển và người bán không nhận tiền. Vì vậy chỉ Cửa hàng VND nhận chuyển khoản.
    if (body.provider === 'bank_transfer') {
      throw new ApiError(
        400,
        'BANK_TRANSFER_NOT_FOR_NFT',
        'Chuyển khoản ngân hàng chỉ dùng cho Cửa hàng VND. Muốn mua NFT, hãy trả bằng ETH Sepolia qua MetaMask.',
      );
    }

    if (!getFiatProviderConfig(config, body.provider)) {
      throw new ApiError(
        404,
        'PROVIDER_NOT_CONFIGURED',
        `Cổng thanh toán ${body.provider.toUpperCase()} chưa được cấu hình khóa trên máy chủ.`,
      );
    }

    let recipientAddress;
    if (req.user.kind === 'wallet') {
      if (body.recipientAddress && body.recipientAddress !== req.user.address) {
        throw new ApiError(
          400,
          'WALLET_MISMATCH',
          'Tài khoản ví chỉ có thể nhận NFT về đúng địa chỉ ví đang đăng nhập.',
        );
      }
      recipientAddress = req.user.address;
    } else {
      if (!body.recipientAddress) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Hãy nhập địa chỉ ví Ethereum Sepolia sẽ nhận NFT.',
          [{ field: 'recipientAddress', message: 'bắt buộc nhập địa chỉ ví 0x...' }],
        );
      }
      recipientAddress = body.recipientAddress;
    }

    const [chainDoc, locked, kycOk, nftDoc] = await Promise.all([
      db.collection(COLLECTIONS.chainState).findOne({ _id: 'market' }, { projection: { paused: 1 } }),
      isWalletLocked(db, recipientAddress),
      kycRequired(config) ? isWalletKycVerified(db, recipientAddress) : Promise.resolve(true),
      findNft(db, config, body.tokenId),
    ]);

    if (chainDoc?.paused === true) {
      throw new ApiError(409, 'MARKET_PAUSED', 'Sàn đang tạm dừng giao dịch.');
    }
    if (locked) {
      throw new ApiError(403, 'WALLET_LOCKED', 'Ví nhận NFT đang bị khóa trên website.');
    }
    if (!kycOk) {
      throw new ApiError(
        403,
        'KYC_REQUIRED',
        'Ví nhận NFT chưa được xác minh KYC 18+ nên chưa tạo đơn mua được trên website.',
      );
    }
    if (!nftDoc) {
      throw new ApiError(404, 'NFT_NOT_FOUND', 'Không tìm thấy NFT.');
    }
    if (nftDoc.hidden) {
      throw new ApiError(409, 'NFT_HIDDEN', 'Tác phẩm này đang bị ẩn trên giao diện.');
    }
    if (!nftDoc.listing || nftDoc.listingStatus !== 'active') {
      throw new ApiError(409, 'LISTING_NOT_ACTIVE', 'NFT này hiện không ở trạng thái đang bán hợp lệ.');
    }
    if (nftDoc.listing.seller === recipientAddress) {
      throw new ApiError(400, 'CANNOT_BUY_OWN_ITEM', 'Bạn không thể tự mua NFT của chính ví mình.');
    }

    const existingLock = await db.collection(COLLECTIONS.fiatOrders).findOne(
      { nft: config.myNftAddress, tokenId: body.tokenId, settlementLock: true },
      { projection: { _id: 1 } },
    );
    if (existingLock) {
      throw new ApiError(
        409,
        'NFT_RESERVED',
        'NFT này đã có đơn thanh toán thử nghiệm khác đang chờ xử lý.',
      );
    }

    const vndPerEth = config?.fiat?.vndPerEth ?? 80_000_000;
    const amountVnd = weiToVnd(nftDoc.listing.priceWei, vndPerEth);
    const nowMs = now();
    const orderId = generateOrderId(nowMs);
    const bankCfg =
      body.provider === 'bank_transfer' ? getFiatProviderConfig(config, 'bank_transfer') : null;
    const order = {
      _id: orderId,
      userId: req.user._id,
      provider: body.provider,
      fulfillmentMode: 'sandbox_hold',
      nft: config.myNftAddress,
      tokenId: body.tokenId,
      priceWei: nftDoc.listing.priceWei,
      amountVnd,
      vndPerEth,
      seller: nftDoc.listing.seller,
      recipientAddress,
      ...(bankCfg ? { bankTransfer: buildBankTransferDetails({ cfg: bankCfg, order: { _id: orderId, amountVnd } }) } : {}),
      status: 'pending',
      statusNote:
        body.provider === 'bank_transfer'
          ? 'Quét mã QR động và giữ nguyên nội dung chuyển khoản; hệ thống tự động đối soát qua SePay.'
          : 'Đang chờ thanh toán trên cổng thử nghiệm (sandbox).',
      createdAt: new Date(nowMs),
      updatedAt: new Date(nowMs),
      expiresAt: new Date(nowMs + ORDER_TTL_MS),
    };

    const ordersCol = db.collection(COLLECTIONS.fiatOrders);
    await ordersCol.insertOne(order);

    let payUrl = null;
    if (body.provider !== 'bank_transfer') {
      try {
        if (body.provider === 'vnpay') {
          payUrl = buildVnpayPaymentUrl({ config, order, ipAddr: req.ip, nowMs });
        } else {
          payUrl = await createMomoSandboxPayment({ config, order, fetcher: fiatFetcher });
        }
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
      order: toPublicFiatOrder(order),
      ...(payUrl ? { payUrl } : {}),
    });
  });

  router.get('/fiat/orders', attachUser({ db }), requireUser, async (req, res) => {
    parseQuery(req.query, {});
    const docs = await db
      .collection(COLLECTIONS.fiatOrders)
      .find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    res.status(200).json({ items: docs.map(toPublicFiatOrder) });
  });

  router.get('/fiat/orders/:orderId', attachUser({ db }), requireUser, async (req, res) => {
    parseQuery(req.query, {});
    const orderId = parseOrderIdParam(req.params.orderId);
    const doc = await db.collection(COLLECTIONS.fiatOrders).findOne({
      _id: orderId,
      userId: req.user._id,
    });
    if (!doc) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    res.status(200).json({ order: toPublicFiatOrder(doc) });
  });

  router.post('/fiat/orders/:orderId/cancel', attachUser({ db }), requireUser, async (req, res) => {
    const orderId = parseOrderIdParam(req.params.orderId);
    const updated = await db.collection(COLLECTIONS.fiatOrders).findOneAndUpdate(
      { _id: orderId, userId: req.user._id, status: 'pending' },
      {
        $set: {
          status: 'cancelled',
          statusNote: 'Người dùng đã hủy đơn thử nghiệm trước khi thanh toán.',
          updatedAt: new Date(now()),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      const existing = await db.collection(COLLECTIONS.fiatOrders).findOne({
        _id: orderId,
        userId: req.user._id,
      });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      throw new ApiError(409, 'ORDER_NOT_PENDING', 'Chỉ có thể hủy đơn đang chờ thanh toán.');
    }
    res.status(200).json({ order: toPublicFiatOrder(updated) });
  });

  return router;
}

/**
 * Router quản trị đơn thanh toán VND sandbox (theo dõi & đánh dấu hoàn tiền), gắn tại /api/admin/fiat-orders.
 */
function createAdminFiatOrdersRouter({ db, config, audit = null, now = Date.now }) {
  const router = express.Router();
  router.use(featureGate(config, 'fiatSandbox'), attachUser({ db }), requireAdmin({ db }));

  router.get('/', async (req, res) => {
    const q = parseQuery(req.query, {
      status: oneOf([
        'pending',
        'awaiting_settlement',
        'refund_required',
        'refunded',
        'completed',
        'failed',
        'cancelled',
      ]),
      page: intInRange(1, 10000),
      limit: intInRange(1, 50),
    });
    const filter = {};
    if (q.status) filter.status = q.status;
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const skip = (page - 1) * limit;

    const ordersCol = db.collection(COLLECTIONS.fiatOrders);
    const [docs, total] = await Promise.all([
      ordersCol.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      ordersCol.countDocuments(filter),
    ]);

    const userIds = [...new Map(docs.map((d) => [String(d.userId), d.userId])).values()];
    const users = userIds.length
      ? await db
          .collection(COLLECTIONS.users)
          .find({ _id: { $in: userIds } }, { projection: { kind: 1, username: 1, address: 1 } })
          .toArray()
      : [];
    const userMap = new Map(users.map((u) => [u._id.toHexString(), u]));

    res.status(200).json({
      items: docs.map((d) => toAdminFiatOrder(d, userMap.get(d.userId?.toHexString()) ?? null)),
      total,
      page,
      limit,
    });
  });

  router.post('/:orderId/mark-refunded', async (req, res) => {
    const orderId = parseOrderIdParam(req.params.orderId);
    const body = parseJsonBody(req.body, {
      note: cleanText({ min: 3, max: 200 }),
    });

    const nowDate = new Date(now());
    const updated = await db.collection(COLLECTIONS.fiatOrders).findOneAndUpdate(
      { _id: orderId, status: { $in: ['refund_required', 'awaiting_settlement'] } },
      {
        $set: {
          status: 'refunded',
          refundNote: body.note,
          refundedAt: nowDate,
          refundedBy: req.user.address ?? null,
          statusNote: `Quản trị viên đã đánh dấu hoàn tiền thử nghiệm: ${body.note}`,
          updatedAt: nowDate,
        },
        $unset: { settlementLock: '' },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const existing = await db.collection(COLLECTIONS.fiatOrders).findOne({ _id: orderId });
      if (!existing) {
        throw new ApiError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }
      throw new ApiError(
        409,
        'ORDER_NOT_REFUNDABLE',
        'Chỉ có thể đánh dấu hoàn tiền cho đơn đang chờ xử lý hoặc cần hoàn tiền.',
      );
    }

    audit?.log(req, 'fiat.refund', `Đánh dấu hoàn tiền đơn sandbox ${orderId}`, {
      orderId,
      provider: updated.provider,
      amountVnd: updated.amountVnd,
      note: body.note,
    });

    const ownerUser = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id: updated.userId }, { projection: { kind: 1, username: 1, address: 1 } });
    res.status(200).json({ order: toAdminFiatOrder(updated, ownerUser) });
  });

  return router;
}

module.exports = {
  createMomoIpnRouter,
  createSepayWebhookRouter,
  createPaymentsRouter,
  createAdminFiatOrdersRouter,
  processPaymentWebhook,
  extractSepayOrderId,
};
