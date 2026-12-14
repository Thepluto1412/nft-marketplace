'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../api/errors');
const { formatLot } = require('../api/format');
const { toUserRef } = require('../api/supportFormat');
const { buildVietQrPayload, renderQrSvgDataUri } = require('./vietqr');

const FIAT_PROVIDERS = Object.freeze(['vnpay', 'momo', 'bank_transfer']);
const ORDER_TTL_MS = 15 * 60_000;
const MIN_AMOUNT_VND = 10_000;
const MAX_AMOUNT_VND = 500_000_000;
const WEI_PER_ETH = 10n ** 18n;
const WEI_STEP = 10n ** 12n; // 0.000001 ETH giúp số ETH hiển thị và ký ví gọn, không quá nhiều số lẻ
const VN_OFFSET_MS = 7 * 3600 * 1000;

function isValidFiatProvider(provider) {
  return FIAT_PROVIDERS.includes(provider);
}

function getFiatProviderConfig(config, provider) {
  if (provider === 'vnpay') {
    const v = config?.fiat?.vnpay;
    if (v?.tmnCode && v?.hashSecret) {
      return {
        tmnCode: v.tmnCode,
        hashSecret: v.hashSecret,
        paymentUrl: v.paymentUrl || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      };
    }
    return null;
  }
  if (provider === 'momo') {
    const m = config?.fiat?.momo;
    if (m?.partnerCode && m?.accessKey && m?.secretKey) {
      return {
        partnerCode: m.partnerCode,
        accessKey: m.accessKey,
        secretKey: m.secretKey,
        endpoint: m.endpoint || 'https://test-payment.momo.vn/v2/gateway/api/create',
      };
    }
    return null;
  }
  if (provider === 'bank_transfer') {
    const s = config?.fiat?.sepay;
    if (s?.bankBin && s?.accountNumber && s?.accountName && s?.webhookApiKey) {
      return {
        bankBin: s.bankBin,
        bankName: s.bankName,
        accountNumber: s.accountNumber,
        accountName: s.accountName,
        webhookApiKey: s.webhookApiKey,
      };
    }
    return null;
  }
  if (provider === 'paypal') {
    const p = config?.fiat?.paypal;
    if (p?.clientId && p?.clientSecret) {
      const env = p.env === 'live' ? 'live' : 'sandbox';
      return {
        clientId: p.clientId,
        clientSecret: p.clientSecret,
        env,
        apiBase:
          p.apiBase ||
          (env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'),
        approveHost:
          p.approveHost ||
          (env === 'live' ? 'www.paypal.com' : 'www.sandbox.paypal.com'),
        vndPerUsd:
          Number.isSafeInteger(p.vndPerUsd) && p.vndPerUsd >= 1000 && p.vndPerUsd <= 1_000_000
            ? p.vndPerUsd
            : 25_000,
      };
    }
    return null;
  }
  return null;
}

function isFiatProviderConfigured(config, provider) {
  return getFiatProviderConfig(config, provider) !== null;
}

/**
 * Quy đổi wei (chuỗi số nguyên dương) sang VND bằng BigInt, làm tròn lên và giới hạn hợp lệ cho cổng sandbox.
 */
function weiToVnd(priceWei, vndPerEth = 80_000_000) {
  const wei = BigInt(String(priceWei));
  const rate = BigInt(Math.floor(vndPerEth));
  if (wei <= 0n || rate <= 0n) {
    throw new ApiError(400, 'INVALID_AMOUNT', 'Giá trị quy đổi VND không hợp lệ.');
  }
  const roundedUp = (wei * rate + WEI_PER_ETH - 1n) / WEI_PER_ETH;
  const clamped = roundedUp < BigInt(MIN_AMOUNT_VND) ? BigInt(MIN_AMOUNT_VND) : roundedUp;
  if (clamped > BigInt(MAX_AMOUNT_VND)) {
    throw new ApiError(
      400,
      'AMOUNT_TOO_LARGE',
      `Số tiền vượt mức tối đa của cổng thử nghiệm (${MAX_AMOUNT_VND.toLocaleString('vi-VN')} VND).`,
    );
  }
  return Number(clamped);
}

/**
 * Quy đổi VND sang wei (làm tròn lên theo bội 0.000001 ETH = 1e12 wei) để khớp ví MetaMask trên Sepolia.
 */
function vndToWei(amountVnd, vndPerEth = 80_000_000) {
  const vnd = BigInt(Math.floor(Number(amountVnd)));
  const rate = BigInt(Math.floor(Number(vndPerEth)));
  if (vnd <= 0n || rate <= 0n) {
    throw new ApiError(400, 'INVALID_AMOUNT', 'Giá trị quy đổi ETH không hợp lệ.');
  }
  const rawWei = (vnd * WEI_PER_ETH + rate - 1n) / rate;
  const roundedWei = ((rawWei + WEI_STEP - 1n) / WEI_STEP) * WEI_STEP;
  return roundedWei.toString();
}

/**
 * Sinh mã đơn hàng chỉ gồm chữ và số (tương thích cả vnp_TxnRef của VNPay và orderId của MoMo).
 */
function generateOrderId(nowMs = Date.now()) {
  const dt = new Date(nowMs);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const stamp =
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}` +
    `${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}`;
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `AT${stamp}${rand}`;
}

/**
 * Định dạng thời gian YYYYMMDDHHmmss theo giờ Việt Nam (UTC+7) theo tài liệu VNPay v2.1.0.
 */
function formatVnpayDate(ms) {
  const dt = new Date(ms + VN_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}` +
    `${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}`
  );
}

function vnpayEncode(value) {
  return encodeURIComponent(String(value)).replace(/%20/g, '+');
}

function buildVnpaySignData(params) {
  const keys = Object.keys(params)
    .filter((k) => k.startsWith('vnp_') && k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType')
    .filter((k) => params[k] !== undefined && params[k] !== null && String(params[k]) !== '')
    .sort();
  return keys.map((k) => `${vnpayEncode(k)}=${vnpayEncode(params[k])}`).join('&');
}

function signVnpayParams(params, hashSecret) {
  const signData = buildVnpaySignData(params);
  return crypto.createHmac('sha512', String(hashSecret)).update(signData, 'utf8').digest('hex');
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0 || a.length % 2 !== 0) return false;
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function verifyVnpaySignature(query, hashSecret) {
  if (!query || typeof query !== 'object' || typeof query.vnp_SecureHash !== 'string') {
    return false;
  }
  const expected = signVnpayParams(query, hashSecret);
  return timingSafeHexEqual(query.vnp_SecureHash, expected);
}

function normalizeClientIpv4(ip) {
  const raw = String(ip || '').trim();
  if (raw.startsWith('::ffff:')) {
    const v4 = raw.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return v4;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) return raw;
  return '127.0.0.1';
}

function buildVnpayPaymentUrl({ config, order, ipAddr, nowMs }) {
  const cfg = getFiatProviderConfig(config, 'vnpay');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng VNPay thử nghiệm chưa được cấu hình.');
  }
  const origin = config?.publicOrigin || 'http://localhost:5173';
  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: cfg.tmnCode,
    vnp_Locale: 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: order._id,
    vnp_OrderInfo: order.orderInfo || `Thanh toan thu nghiem Atalier ${formatLot(order.tokenId)}`,
    vnp_OrderType: 'other',
    vnp_Amount: String(order.amountVnd * 100),
    vnp_ReturnUrl: `${origin}/api/payments/vnpay/return`,
    vnp_IpAddr: normalizeClientIpv4(ipAddr),
    vnp_CreateDate: formatVnpayDate(nowMs),
    vnp_ExpireDate: formatVnpayDate(nowMs + ORDER_TTL_MS),
  };
  const signData = buildVnpaySignData(params);
  const secureHash = signVnpayParams(params, cfg.hashSecret);
  return `${cfg.paymentUrl}?${signData}&vnp_SecureHash=${secureHash}`;
}

function signMomoCreate(fields, secretKey) {
  const rawSignature = [
    `accessKey=${fields.accessKey}`,
    `amount=${fields.amount}`,
    `extraData=${fields.extraData}`,
    `ipnUrl=${fields.ipnUrl}`,
    `orderId=${fields.orderId}`,
    `orderInfo=${fields.orderInfo}`,
    `partnerCode=${fields.partnerCode}`,
    `redirectUrl=${fields.redirectUrl}`,
    `requestId=${fields.requestId}`,
    `requestType=${fields.requestType}`,
  ].join('&');
  return crypto.createHmac('sha256', String(secretKey)).update(rawSignature, 'utf8').digest('hex');
}

function buildMomoIpnRawSignature(body, accessKey) {
  const val = (k) => (body[k] === undefined || body[k] === null ? '' : String(body[k]));
  return [
    `accessKey=${accessKey}`,
    `amount=${val('amount')}`,
    `extraData=${val('extraData')}`,
    `message=${val('message')}`,
    `orderId=${val('orderId')}`,
    `orderInfo=${val('orderInfo')}`,
    `orderType=${val('orderType')}`,
    `partnerCode=${val('partnerCode')}`,
    `payType=${val('payType')}`,
    `requestId=${val('requestId')}`,
    `responseTime=${val('responseTime')}`,
    `resultCode=${val('resultCode')}`,
    `transId=${val('transId')}`,
  ].join('&');
}

function verifyMomoSignature(payload, accessKey, secretKey) {
  if (!payload || typeof payload !== 'object' || typeof payload.signature !== 'string') {
    return false;
  }
  const raw = buildMomoIpnRawSignature(payload, accessKey);
  const expected = crypto.createHmac('sha256', String(secretKey)).update(raw, 'utf8').digest('hex');
  return timingSafeHexEqual(payload.signature, expected);
}

async function createMomoSandboxPayment({ config, order, fetcher = null }) {
  const cfg = getFiatProviderConfig(config, 'momo');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng MoMo thử nghiệm chưa được cấu hình.');
  }
  const origin = config?.publicOrigin || 'http://localhost:5173';
  const requestId = `${order._id}R`;
  const payload = {
    partnerCode: cfg.partnerCode,
    accessKey: cfg.accessKey,
    requestId,
    amount: String(order.amountVnd),
    orderId: order._id,
    orderInfo: order.orderInfo || `Thanh toan thu nghiem Atalier ${formatLot(order.tokenId)}`,
    redirectUrl: `${origin}/api/payments/momo/return`,
    ipnUrl: `${origin}/api/payments/momo/ipn`,
    extraData: '',
    requestType: 'captureWallet',
  };
  const signature = signMomoCreate(payload, cfg.secretKey);
  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;

  let res;
  try {
    res = await doFetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        partnerCode: payload.partnerCode,
        requestId: payload.requestId,
        amount: order.amountVnd,
        orderId: payload.orderId,
        orderInfo: payload.orderInfo,
        redirectUrl: payload.redirectUrl,
        ipnUrl: payload.ipnUrl,
        lang: 'vi',
        extraData: payload.extraData,
        requestType: payload.requestType,
        signature,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR', 'Không kết nối được cổng MoMo thử nghiệm.');
  }

  if (!res.ok) {
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR', 'Cổng MoMo thử nghiệm trả về lỗi.');
  }
  const data = await res.json();
  if (!data || data.resultCode !== 0 || typeof data.payUrl !== 'string' || !data.payUrl.startsWith('https://')) {
    throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR', 'Cổng MoMo thử nghiệm không tạo được liên kết thanh toán.');
  }
  return data.payUrl;
}

function verifySepayApiKey(authHeader, expectedKey) {
  if (typeof authHeader !== 'string' || typeof expectedKey !== 'string' || !expectedKey) {
    return false;
  }
  const m = authHeader.trim().match(/^(?:Apikey|Bearer)\s+(.+)$/i);
  if (!m) return false;
  const suppliedHash = crypto.createHash('sha256').update(m[1].trim(), 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expectedKey, 'utf8').digest();
  return crypto.timingSafeEqual(suppliedHash, expectedHash);
}

// Tài khoản VietinBank cá nhân / hộ kinh doanh chỉ báo biến động số dư cho SePay khi nội dung
// chuyển khoản bắt đầu bằng từ khóa SEVQR (ghi trên trang tài khoản trong SePay và tài liệu tạo QR của SePay).
// Thiếu từ khóa này thì SePay không thấy giao dịch, nên webhook không bao giờ được gửi.
const VIETINBANK_BIN = '970415';
const SEPAY_VIETINBANK_KEYWORD = 'SEVQR';

/**
 * Nội dung chuyển khoản của một đơn: mã đơn, thêm tiền tố SEVQR khi tài khoản nhận là VietinBank.
 */
function buildTransferContent(bankBin, orderId) {
  const id = String(orderId ?? '').trim();
  return String(bankBin ?? '').trim() === VIETINBANK_BIN ? `${SEPAY_VIETINBANK_KEYWORD} ${id}` : id;
}

function buildBankTransferDetails({ cfg, order }) {
  const content = buildTransferContent(cfg.bankBin, order._id);
  const payload = buildVietQrPayload({
    bankBin: cfg.bankBin,
    accountNumber: cfg.accountNumber,
    amountVnd: order.amountVnd,
    description: content,
  });
  return {
    bankBin: cfg.bankBin,
    bankName: cfg.bankName,
    accountNumber: cfg.accountNumber,
    accountName: cfg.accountName,
    transferCode: content,
    qrPayload: payload,
    qrDataUri: renderQrSvgDataUri(payload),
  };
}

function toIso(d) {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : String(d);
}

function toPublicFiatOrder(doc) {
  return {
    id: doc._id,
    provider: doc.provider,
    sandbox: true,
    fulfillmentMode: doc.fulfillmentMode || 'sandbox_hold',
    tokenId: doc.tokenId,
    lot: formatLot(doc.tokenId),
    priceWei: doc.priceWei,
    amountVnd: doc.amountVnd,
    vndPerEth: doc.vndPerEth,
    seller: doc.seller,
    recipientAddress: doc.recipientAddress,
    status: doc.status,
    providerTxId: doc.providerTxId ?? null,
    statusNote: doc.statusNote ?? null,
    refundReason: doc.refundReason ?? null,
    refundNote: doc.refundNote ?? null,
    settlementTxHash: doc.settlementTxHash ?? null,
    bankTransfer: doc.bankTransfer ?? null,
    createdAt: toIso(doc.createdAt),
    expiresAt: toIso(doc.expiresAt),
    paidAt: toIso(doc.paidAt),
    refundedAt: toIso(doc.refundedAt),
  };
}

function toAdminFiatOrder(doc, user) {
  return {
    ...toPublicFiatOrder(doc),
    user: toUserRef(user),
  };
}

module.exports = {
  FIAT_PROVIDERS,
  ORDER_TTL_MS,
  MIN_AMOUNT_VND,
  MAX_AMOUNT_VND,
  isValidFiatProvider,
  getFiatProviderConfig,
  isFiatProviderConfigured,
  weiToVnd,
  vndToWei,
  generateOrderId,
  formatVnpayDate,
  signVnpayParams,
  verifyVnpaySignature,
  buildVnpayPaymentUrl,
  signMomoCreate,
  buildMomoIpnRawSignature,
  verifyMomoSignature,
  createMomoSandboxPayment,
  verifySepayApiKey,
  buildTransferContent,
  buildBankTransferDetails,
  toPublicFiatOrder,
  toAdminFiatOrder,
};
