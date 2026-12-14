'use strict';

const { ApiError } = require('../api/errors');

const RECAPTCHA_VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
const RECAPTCHA_KEY_RE = /^[A-Za-z0-9_-]{30,60}$/;
const MAX_TOKEN_LENGTH = 4000;
const MAX_CHALLENGE_AGE_MS = 3 * 60 * 1000;

/**
 * Kiểm tra cặp khóa RECAPTCHA_SITE_KEY / RECAPTCHA_SECRET_KEY từ biến môi trường.
 * Trống cả hai → dùng captcha proof-of-work; chỉ có một hoặc sai định dạng → báo lỗi (không in giá trị).
 */
function parseRecaptchaConfig(env, publicOrigin, errors) {
  const siteKey = String(env?.RECAPTCHA_SITE_KEY ?? '').trim();
  const secretKey = String(env?.RECAPTCHA_SECRET_KEY ?? '').trim();
  const expectedHostnames = resolveExpectedHostnames(publicOrigin, env?.NODE_ENV);

  if (siteKey === '' && secretKey === '') {
    return {
      captchaProvider: 'pow',
      recaptcha: Object.freeze({
        siteKey: '',
        secretKey: '',
        expectedHostnames,
      }),
    };
  }

  if ((siteKey === '') !== (secretKey === '')) {
    errors.push(
      'Cần khai báo đủ cả RECAPTCHA_SITE_KEY và RECAPTCHA_SECRET_KEY (hoặc để trống cả hai)',
    );
    return {
      captchaProvider: 'pow',
      recaptcha: Object.freeze({
        siteKey: '',
        secretKey: '',
        expectedHostnames,
      }),
    };
  }

  let valid = true;
  if (!RECAPTCHA_KEY_RE.test(siteKey)) {
    // Tuyệt đối không đưa giá trị khóa vào thông báo lỗi
    errors.push('RECAPTCHA_SITE_KEY không đúng định dạng (30..60 ký tự chữ, số, _ hoặc -)');
    valid = false;
  }
  if (!RECAPTCHA_KEY_RE.test(secretKey)) {
    errors.push('RECAPTCHA_SECRET_KEY không đúng định dạng (30..60 ký tự chữ, số, _ hoặc -)');
    valid = false;
  }

  return {
    captchaProvider: valid ? 'recaptcha' : 'pow',
    recaptcha: Object.freeze({
      siteKey: valid ? siteKey : '',
      secretKey: valid ? secretKey : '',
      expectedHostnames,
    }),
  };
}

/**
 * Suy ra danh sách hostname hợp lệ cho reCAPTCHA từ PUBLIC_ORIGIN.
 * Ngoài môi trường production cho phép thêm localhost và 127.0.0.1.
 */
function resolveExpectedHostnames(publicOrigin, nodeEnv = process.env.NODE_ENV) {
  const hosts = new Set();
  if (typeof publicOrigin === 'string' && publicOrigin.trim() !== '') {
    try {
      const parsed = new URL(publicOrigin.trim());
      if (parsed.hostname) {
        hosts.add(parsed.hostname.toLowerCase());
      }
    } catch {
      // Bỏ qua nếu PUBLIC_ORIGIN không hợp lệ (đã được parseEnv báo lỗi trước đó)
    }
  }
  if (String(nodeEnv ?? '').trim().toLowerCase() !== 'production') {
    hosts.add('localhost');
    hosts.add('127.0.0.1');
  }
  return Object.freeze([...hosts]);
}

function recaptchaRequiredError() {
  return new ApiError(
    400,
    'CAPTCHA_REQUIRED',
    'Cần xác minh bạn không phải người máy trước khi tiếp tục.',
  );
}

function recaptchaInvalidError() {
  return new ApiError(
    400,
    'CAPTCHA_INVALID',
    'Xác minh reCAPTCHA không hợp lệ hoặc đã hết hạn. Hãy đánh dấu lại ô xác minh.',
  );
}

function recaptchaUnavailableError() {
  return new ApiError(
    503,
    'CAPTCHA_UNAVAILABLE',
    'Không kiểm tra được reCAPTCHA của Google. Hãy thử lại sau ít phút.',
  );
}

/**
 * Tạo bộ xác minh Google reCAPTCHA v2 (fail closed khi mạng lỗi hoặc sai cấu hình).
 */
function createRecaptchaVerifier({
  secret,
  expectedHostnames = [],
  fetchImpl = fetch,
  timeoutMs = 5000,
  now = () => Date.now(),
}) {
  const allowedHosts = new Set(
    (Array.isArray(expectedHostnames) ? expectedHostnames : [])
      .map((h) => String(h ?? '').trim().toLowerCase())
      .filter(Boolean),
  );

  async function verify(token, { remoteIp = '' } = {}) {
    if (typeof token !== 'string' || token.trim().length === 0 || token.length > MAX_TOKEN_LENGTH) {
      throw recaptchaRequiredError();
    }

    const params = new URLSearchParams();
    params.set('secret', String(secret ?? ''));
    params.set('response', token.trim());
    params.set('remoteip', typeof remoteIp === 'string' ? remoteIp : '');

    let res;
    try {
      res = await fetchImpl(RECAPTCHA_VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const code = err?.name || 'NETWORK_ERROR';
      console.error(`[recaptcha] Lỗi kết nối tới Google siteverify: ${code}`);
      throw recaptchaUnavailableError();
    }

    if (!res || res.status !== 200) {
      console.error(`[recaptcha] Google siteverify trả HTTP ${res?.status ?? 'unknown'}`);
      throw recaptchaUnavailableError();
    }

    let data;
    try {
      data = await res.json();
    } catch {
      console.error('[recaptcha] Phản hồi Google siteverify không phải JSON hợp lệ');
      throw recaptchaUnavailableError();
    }

    const errorCodes = Array.isArray(data?.['error-codes'])
      ? data['error-codes'].map((c) => String(c))
      : [];

    if (
      errorCodes.includes('invalid-input-secret') ||
      errorCodes.includes('missing-input-secret')
    ) {
      console.error(
        `[recaptcha] Sai cấu hình khóa bí mật reCAPTCHA: ${errorCodes.join(', ')}`,
      );
      throw recaptchaUnavailableError();
    }

    if (data?.success !== true) {
      if (errorCodes.length > 0) {
        console.warn(`[recaptcha] Xác minh thất bại: ${errorCodes.join(', ')}`);
      }
      throw recaptchaInvalidError();
    }

    const hostname =
      typeof data.hostname === 'string' ? data.hostname.trim().toLowerCase() : '';
    if (!hostname || !allowedHosts.has(hostname)) {
      console.warn('[recaptcha] Xác minh bị từ chối: hostname không nằm trong danh sách hợp lệ');
      throw recaptchaInvalidError();
    }

    const challengeMs =
      typeof data.challenge_ts === 'string' ? Date.parse(data.challenge_ts) : Number.NaN;
    if (!Number.isFinite(challengeMs) || now() - challengeMs > MAX_CHALLENGE_AGE_MS) {
      throw recaptchaInvalidError();
    }
  }

  return { verify };
}

module.exports = {
  RECAPTCHA_VERIFY_URL,
  RECAPTCHA_KEY_RE,
  MAX_TOKEN_LENGTH,
  MAX_CHALLENGE_AGE_MS,
  resolveExpectedHostnames,
  parseRecaptchaConfig,
  createRecaptchaVerifier,
};
