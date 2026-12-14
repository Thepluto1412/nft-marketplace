'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../api/errors');
const { getFiatProviderConfig } = require('./fiat');

const PAYPAL_ORDER_ID_RE = /^[A-Z0-9]{5,40}$/;
const PAYPAL_TIMEOUT_MS = 15_000;
const TOKEN_REFRESH_BUFFER_SEC = 60;

// Bộ nhớ đệm access token theo băm (apiBase, clientId, clientSecret) — không giữ secret dạng thuần làm khóa.
const tokenCache = new Map();

class PaypalNetworkError extends Error {
  constructor(action) {
    super('PayPal đang phản hồi chậm.');
    this.name = 'PaypalNetworkError';
    this.code = 'PAYPAL_NETWORK_ERROR';
    this.action = action;
  }
}

class PaypalApiError extends Error {
  constructor(action, { httpStatus = 502, issue = null, debugId = null } = {}) {
    super('PayPal trả về lỗi khi xử lý giao dịch.');
    this.name = 'PaypalApiError';
    this.code = 'PAYPAL_API_ERROR';
    this.action = action;
    this.httpStatus = httpStatus;
    this.issue = issue;
    this.debugId = debugId;
  }
}

function clearPaypalTokenCache() {
  tokenCache.clear();
}

function isValidPaypalOrderId(raw) {
  return typeof raw === 'string' && PAYPAL_ORDER_ID_RE.test(raw);
}

/**
 * Quy đổi giá VND sang chuỗi USD (2 chữ số thập phân) theo tỷ giá cố định của cấu hình.
 */
function vndToUsd(priceVnd, vndPerUsd = 25_000) {
  const vnd = Number(priceVnd);
  const rate = Number(vndPerUsd);
  if (!Number.isFinite(vnd) || !Number.isFinite(rate) || vnd <= 0 || rate <= 0) {
    throw new ApiError(400, 'INVALID_AMOUNT', 'Giá trị quy đổi USD không hợp lệ.');
  }
  const cents = Math.round((vnd * 100) / rate);
  if (!Number.isSafeInteger(cents) || cents < 1) {
    throw new ApiError(400, 'INVALID_AMOUNT', 'Số tiền quy đổi USD quá nhỏ (tối thiểu 0.01 USD).');
  }
  return (cents / 100).toFixed(2);
}

function extractPaypalApproveUrl(links, expectedApproveHost) {
  if (!Array.isArray(links) || !expectedApproveHost) return null;
  const preferred =
    links.find((l) => l && l.rel === 'payer-action' && typeof l.href === 'string') ??
    links.find((l) => l && l.rel === 'approve' && typeof l.href === 'string');
  if (!preferred) return null;
  try {
    const parsed = new URL(preferred.href);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== String(expectedApproveHost).toLowerCase() ||
      parsed.username !== '' ||
      parsed.password !== ''
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractSafePaypalErrorMeta(data, res) {
  const firstIssue =
    Array.isArray(data?.details) && typeof data.details[0]?.issue === 'string'
      ? data.details[0].issue
      : typeof data?.name === 'string'
        ? data.name
        : typeof data?.error === 'string'
          ? data.error
          : null;
  const debugId =
    typeof data?.debug_id === 'string'
      ? data.debug_id
      : typeof res?.headers?.get === 'function'
        ? res.headers.get('paypal-debug-id') || null
        : null;
  return {
    issue: firstIssue ? String(firstIssue).slice(0, 64) : null,
    debugId: debugId ? String(debugId).slice(0, 64) : null,
  };
}

function logPaypalFailure(logger, action, httpStatus, issue, debugId) {
  const parts = [`[paypal] ${action} thất bại: HTTP ${httpStatus}`];
  if (issue) parts.push(`issue=${issue}`);
  if (debugId) parts.push(`debug_id=${debugId}`);
  logger.warn(parts.join(' '));
}

function cacheKeyFor(cfg) {
  return crypto
    .createHash('sha256')
    .update(`${cfg.apiBase}\0${cfg.clientId}\0${cfg.clientSecret}`)
    .digest('hex');
}

async function getPaypalAccessToken({
  config,
  fetcher = null,
  now = Date.now,
  logger = console,
}) {
  const cfg = getFiatProviderConfig(config, 'paypal');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng thanh toán PayPal chưa được cấu hình.');
  }

  const nowMs = now();
  const key = cacheKeyFor(cfg);
  const cached = tokenCache.get(key);
  if (cached && nowMs < cached.expiresAtMs) {
    return cached.accessToken;
  }

  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;
  const basicAuth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`, 'utf8').toString('base64');

  let res;
  try {
    res = await doFetch(`${cfg.apiBase}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn(`[paypal] Lỗi kết nối (oauth): ${err?.name || 'NetworkError'}`);
    throw new PaypalNetworkError('oauth');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const { issue, debugId } = extractSafePaypalErrorMeta(data, res);
    logPaypalFailure(logger, 'oauth', res.status, issue, debugId);
    throw new PaypalApiError('oauth', { httpStatus: res.status, issue, debugId });
  }

  const accessToken = typeof data?.access_token === 'string' ? data.access_token.trim() : '';
  if (!accessToken) {
    logPaypalFailure(logger, 'oauth', res.status, 'MISSING_ACCESS_TOKEN', data?.debug_id ?? null);
    throw new PaypalApiError('oauth', { httpStatus: res.status, issue: 'MISSING_ACCESS_TOKEN' });
  }

  const expiresInSec = Number(data?.expires_in);
  const ttlSec = Number.isFinite(expiresInSec) ? Math.max(0, expiresInSec - TOKEN_REFRESH_BUFFER_SEC) : 0;
  if (ttlSec > 0) {
    tokenCache.set(key, {
      accessToken,
      expiresAtMs: nowMs + ttlSec * 1000,
    });
  }
  return accessToken;
}

async function createPaypalOrder({
  config,
  order,
  fetcher = null,
  now = Date.now,
  logger = console,
}) {
  const cfg = getFiatProviderConfig(config, 'paypal');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng thanh toán PayPal chưa được cấu hình.');
  }

  const accessToken = await getPaypalAccessToken({ config, fetcher, now, logger });
  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;
  const origin = String(config?.publicOrigin || 'http://localhost:5173').replace(/\/+$/, '');
  const itemName = String(order.itemName ?? '').trim().slice(0, 110);
  const description = `Atalier - ${itemName}`.slice(0, 120);

  const payload = {
    intent: 'CAPTURE',
    purchase_units: [
      {
        reference_id: order._id,
        custom_id: order._id,
        description,
        amount: {
          currency_code: 'USD',
          value: order.amountUsd,
        },
      },
    ],
    payment_source: {
      paypal: {
        experience_context: {
          brand_name: 'Atalier',
          user_action: 'PAY_NOW',
          shipping_preference: 'NO_SHIPPING',
          return_url: `${origin}/api/shop/paypal/return`,
          cancel_url: `${origin}/api/shop/paypal/cancel`,
        },
      },
    },
  };

  let res;
  try {
    res = await doFetch(`${cfg.apiBase}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'PayPal-Request-Id': `create-${order._id}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn(`[paypal] Lỗi kết nối (create): ${err?.name || 'NetworkError'}`);
    throw new PaypalNetworkError('create');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const { issue, debugId } = extractSafePaypalErrorMeta(data, res);
    logPaypalFailure(logger, 'create', res.status, issue, debugId);
    throw new PaypalApiError('create', { httpStatus: res.status, issue, debugId });
  }

  const paypalOrderId = typeof data?.id === 'string' ? data.id.trim() : '';
  if (!isValidPaypalOrderId(paypalOrderId)) {
    logPaypalFailure(logger, 'create', res.status, 'INVALID_ORDER_ID', data?.debug_id ?? null);
    throw new PaypalApiError('create', { httpStatus: 502, issue: 'INVALID_ORDER_ID' });
  }

  const payUrl = extractPaypalApproveUrl(data?.links, cfg.approveHost);
  if (!payUrl) {
    logPaypalFailure(logger, 'create', res.status, 'INVALID_APPROVE_URL', data?.debug_id ?? null);
    throw new PaypalApiError('create', { httpStatus: 502, issue: 'INVALID_APPROVE_URL' });
  }

  return {
    paypalOrderId,
    payUrl,
    status: typeof data?.status === 'string' ? data.status : 'CREATED',
  };
}

async function getPaypalOrder({
  config,
  paypalOrderId,
  fetcher = null,
  now = Date.now,
  logger = console,
}) {
  if (!isValidPaypalOrderId(paypalOrderId)) {
    throw new PaypalApiError('get', { httpStatus: 400, issue: 'INVALID_ORDER_ID' });
  }
  const cfg = getFiatProviderConfig(config, 'paypal');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng thanh toán PayPal chưa được cấu hình.');
  }
  const accessToken = await getPaypalAccessToken({ config, fetcher, now, logger });
  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;

  let res;
  try {
    res = await doFetch(`${cfg.apiBase}/v2/checkout/orders/${paypalOrderId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn(`[paypal] Lỗi kết nối (get): ${err?.name || 'NetworkError'}`);
    throw new PaypalNetworkError('get');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const { issue, debugId } = extractSafePaypalErrorMeta(data, res);
    logPaypalFailure(logger, 'get', res.status, issue, debugId);
    throw new PaypalApiError('get', { httpStatus: res.status, issue, debugId });
  }
  return data;
}

async function capturePaypalOrder({
  config,
  orderId,
  paypalOrderId,
  fetcher = null,
  now = Date.now,
  logger = console,
}) {
  if (!isValidPaypalOrderId(paypalOrderId)) {
    throw new PaypalApiError('capture', { httpStatus: 400, issue: 'INVALID_ORDER_ID' });
  }
  const cfg = getFiatProviderConfig(config, 'paypal');
  if (!cfg) {
    throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Cổng thanh toán PayPal chưa được cấu hình.');
  }
  const accessToken = await getPaypalAccessToken({ config, fetcher, now, logger });
  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;

  let res;
  try {
    res = await doFetch(`${cfg.apiBase}/v2/checkout/orders/${paypalOrderId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'PayPal-Request-Id': `capture-${orderId}`,
        Prefer: 'return=representation',
      },
      body: '{}',
      signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn(`[paypal] Lỗi kết nối (capture): ${err?.name || 'NetworkError'}`);
    throw new PaypalNetworkError('capture');
  }

  const data = await res.json().catch(() => null);
  if (res.status === 422) {
    const details = Array.isArray(data?.details) ? data.details : [];
    if (details.some((d) => d?.issue === 'ORDER_ALREADY_CAPTURED')) {
      return getPaypalOrder({ config, paypalOrderId, fetcher, now, logger });
    }
    const { issue, debugId } = extractSafePaypalErrorMeta(data, res);
    logPaypalFailure(logger, 'capture', res.status, issue, debugId);
    throw new PaypalApiError('capture', { httpStatus: 422, issue, debugId });
  }

  if (!res.ok) {
    const { issue, debugId } = extractSafePaypalErrorMeta(data, res);
    logPaypalFailure(logger, 'capture', res.status, issue, debugId);
    throw new PaypalApiError('capture', { httpStatus: res.status, issue, debugId });
  }

  return data;
}

/**
 * Kiểm tra đủ 4 điều kiện của kết quả capture PayPal:
 * 1. status === 'COMPLETED'
 * 2. purchase_units[0].payments.captures[0].status === 'COMPLETED'
 * 3. amount.currency_code === 'USD' và amount.value === expectedAmountUsd
 * 4. custom_id (lấy ở captures[0].custom_id, không có thì purchase_units[0].custom_id) === expectedOrderId
 */
function verifyPaypalCapture(payload, { expectedOrderId, expectedAmountUsd }) {
  const orderStatus = typeof payload?.status === 'string' ? payload.status : null;
  const unit = Array.isArray(payload?.purchase_units) ? payload.purchase_units[0] : null;
  const captures = Array.isArray(unit?.payments?.captures) ? unit.payments.captures : [];
  const capture = captures[0] ?? null;
  const captureId =
    typeof capture?.id === 'string' && capture.id.trim() !== '' ? capture.id.trim() : null;
  const captureStatus = typeof capture?.status === 'string' ? capture.status : null;

  if (orderStatus === 'COMPLETED' && captureStatus === 'COMPLETED') {
    const receivedCurrency =
      typeof capture?.amount?.currency_code === 'string' ? capture.amount.currency_code : null;
    const receivedAmount =
      typeof capture?.amount?.value === 'string' ? capture.amount.value : null;
    const receivedCustomId =
      typeof capture?.custom_id === 'string' && capture.custom_id !== ''
        ? capture.custom_id
        : typeof unit?.custom_id === 'string' && unit.custom_id !== ''
          ? unit.custom_id
          : null;

    if (receivedCurrency !== 'USD' || receivedAmount !== expectedAmountUsd) {
      return {
        ok: false,
        captured: true,
        pending: false,
        reason: 'AMOUNT_MISMATCH',
        captureId,
        orderStatus,
        captureStatus,
        receivedCurrency,
        receivedAmount,
        receivedCustomId,
      };
    }

    if (receivedCustomId !== expectedOrderId) {
      return {
        ok: false,
        captured: true,
        pending: false,
        reason: 'CUSTOM_ID_MISMATCH',
        captureId,
        orderStatus,
        captureStatus,
        receivedCurrency,
        receivedAmount,
        receivedCustomId,
      };
    }

    if (!captureId) {
      return {
        ok: false,
        captured: true,
        pending: false,
        reason: 'MISSING_CAPTURE_ID',
        captureId: null,
        orderStatus,
        captureStatus,
        receivedCurrency,
        receivedAmount,
        receivedCustomId,
      };
    }

    return {
      ok: true,
      captured: true,
      pending: false,
      captureId,
      orderStatus,
      captureStatus,
    };
  }

  if (orderStatus === 'PENDING' || captureStatus === 'PENDING') {
    return {
      ok: false,
      captured: false,
      pending: true,
      reason: 'PENDING',
      captureId,
      orderStatus,
      captureStatus,
    };
  }

  return {
    ok: false,
    captured: false,
    pending: false,
    reason: 'NOT_COMPLETED',
    captureId,
    orderStatus,
    captureStatus,
  };
}

module.exports = {
  PAYPAL_ORDER_ID_RE,
  PAYPAL_TIMEOUT_MS,
  PaypalNetworkError,
  PaypalApiError,
  clearPaypalTokenCache,
  isValidPaypalOrderId,
  vndToUsd,
  extractPaypalApproveUrl,
  getPaypalAccessToken,
  createPaypalOrder,
  getPaypalOrder,
  capturePaypalOrder,
  verifyPaypalCapture,
};
