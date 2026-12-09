'use strict';

const CLOSED_PATTERNS = [
  'ECONNRESET',
  'socket hang up',
  'UND_ERR_SOCKET',
  'other side closed',
];

const TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

const CODE_MAP = {
  WAF_BLOCKED: { verdict: 'blocked', layer: 'Tường lửa ứng dụng (WAF)' },
  IP_BLOCKED: { verdict: 'blocked', layer: 'IPS: IP đã bị chặn' },
  RATE_LIMITED: { verdict: 'limited', layer: 'Giới hạn tần suất' },
  CSRF_REJECTED: { verdict: 'blocked', layer: 'Chống CSRF' },
  CAPTCHA_REQUIRED: { verdict: 'blocked', layer: 'Captcha' },
  LOGIN_LOCKED: { verdict: 'blocked', layer: 'Khóa đăng nhập' },
  VALIDATION_ERROR: { verdict: 'rejected', layer: 'Kiểm tra dữ liệu đầu vào' },
  BAD_REQUEST: { verdict: 'rejected', layer: 'Kiểm tra dữ liệu đầu vào' },
  PAYLOAD_TOO_LARGE: { verdict: 'rejected', layer: 'Kiểm tra dữ liệu đầu vào' },
  INVALID_CREDENTIALS: { verdict: 'rejected', layer: 'Đăng nhập thất bại' },
  NOT_FOUND: { verdict: 'rejected', layer: 'Không có gì để lấy' },
};

function normalizeHeaders(headers) {
  const out = {};
  if (!headers) return out;
  if (typeof headers.forEach === 'function') {
    headers.forEach((value, key) => {
      out[String(key).toLowerCase()] = value;
    });
    return out;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined && value !== null) {
      out[String(key).toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    }
  }
  return out;
}

function collectErrorInfo(error) {
  const parts = [];
  let cur = error;
  let depth = 0;
  while (cur && depth < 4) {
    if (cur.name) parts.push(String(cur.name));
    if (cur.code) parts.push(String(cur.code));
    if (cur.message) parts.push(String(cur.message));
    cur = cur.cause;
    depth += 1;
  }
  const combined = parts.join(' ');
  const lower = combined.toLowerCase();
  return { combined, lower };
}

function isConnectionClosedError(error) {
  const { lower } = collectErrorInfo(error);
  return CLOSED_PATTERNS.some((pat) => lower.includes(pat.toLowerCase()));
}

function isTimeoutError(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  if (error.code && TIMEOUT_CODES.has(String(error.code))) return true;
  if (error.cause?.code && TIMEOUT_CODES.has(String(error.cause.code))) return true;
  const { lower } = collectErrorInfo(error);
  return lower.includes('timeout') || lower.includes('timed out');
}

function isCloudflareBlock(status, normHeaders, bodyText) {
  if (normHeaders['cf-mitigated']) {
    return true;
  }
  if (status !== 403 && status !== 503) {
    return false;
  }
  const lowerBody = String(bodyText || '').toLowerCase();
  if (!lowerBody.includes('cloudflare')) {
    return false;
  }
  return (
    lowerBody.includes('blocked') ||
    lowerBody.includes('attention required') ||
    lowerBody.includes('challenge')
  );
}

/**
 * Phân loại phản hồi hoặc lỗi mạng thành kết quả và lớp bảo vệ.
 */
function classify({ status, code, bodyText, headers, error }) {
  if (error) {
    if (isConnectionClosedError(error)) {
      return { verdict: 'blocked', layer: 'Nginx (đóng kết nối)' };
    }
    if (isTimeoutError(error)) {
      return { verdict: 'error', layer: 'Không phản hồi' };
    }
    return { verdict: 'error', layer: 'Lỗi mạng' };
  }

  const normHeaders = normalizeHeaders(headers);
  if (isCloudflareBlock(status, normHeaders, bodyText)) {
    return { verdict: 'blocked', layer: 'Cloudflare' };
  }

  if (code && CODE_MAP[code]) {
    return { ...CODE_MAP[code] };
  }

  if (status === 429) {
    return { verdict: 'limited', layer: 'Nginx (giới hạn tần suất)' };
  }
  if (status === 404) {
    return { verdict: 'rejected', layer: 'Không có gì để lấy' };
  }
  if (status >= 200 && status < 300) {
    return { verdict: 'passed', layer: 'Đi qua' };
  }
  return { verdict: 'rejected', layer: 'Máy chủ từ chối' };
}

module.exports = { classify, normalizeHeaders };
