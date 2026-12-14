'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../api/errors');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { createRecaptchaVerifier, resolveExpectedHostnames } = require('./recaptcha');

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const NONCE_RE = /^\d{1,12}$/;

/**
 * Đếm số bit 0 liên tiếp ở đầu buffer.
 */
function leadingZeroBits(buf) {
  let bits = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const byte = buf[i];
    if (byte === 0) {
      bits += 8;
    } else {
      bits += Math.clz32(byte) - 24;
      break;
    }
  }
  return bits;
}

/**
 * Tìm chuỗi số nonce sao cho SHA-256(challenge + ':' + nonce) có ít nhất difficulty bit 0 đầu.
 */
function solveChallenge(challenge, difficulty, maxIterations = 2 ** 26) {
  for (let n = 0; n < maxIterations; n += 1) {
    const nonce = String(n);
    const digest = crypto.createHash('sha256').update(`${challenge}:${nonce}`, 'utf8').digest();
    if (leadingZeroBits(digest) >= difficulty) {
      return nonce;
    }
  }
  return null;
}

function captchaInvalidError() {
  return new ApiError(
    400,
    'CAPTCHA_INVALID',
    'Lời giải chống máy không hợp lệ hoặc đã hết hạn. Hãy thử lại.',
  );
}

/**
 * Tạo cặp hàm phát và xác minh bài toán chống máy (proof-of-work) ký HMAC-SHA256.
 */
function createCaptcha({ secret, difficulty = 18, ttlMs = 120000, now = () => Date.now() }) {
  function issue(purpose) {
    const exp = now() + ttlMs;
    const payload = {
      id: crypto.randomBytes(16).toString('base64url'),
      p: purpose,
      d: difficulty,
      exp,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return {
      challenge: `${body}.${sig}`,
      difficulty,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  async function verify(db, captcha, purpose) {
    if (captcha === undefined || captcha === null) {
      throw new ApiError(400, 'CAPTCHA_REQUIRED', 'Cần giải bài toán chống máy trước khi tiếp tục');
    }

    if (typeof captcha !== 'object' || Array.isArray(captcha)) {
      throw captchaInvalidError();
    }

    const { challenge, nonce } = captcha;
    if (typeof challenge !== 'string' || challenge.length === 0 || challenge.length > 600) {
      throw captchaInvalidError();
    }
    if (typeof nonce !== 'string' || !NONCE_RE.test(nonce)) {
      throw captchaInvalidError();
    }

    const parts = challenge.split('.');
    if (parts.length !== 2 || !BASE64URL_RE.test(parts[0]) || !BASE64URL_RE.test(parts[1])) {
      throw captchaInvalidError();
    }

    const expectedSig = crypto.createHmac('sha256', secret).update(parts[0]).digest();
    const actualSig = Buffer.from(parts[1], 'base64url');
    if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
      throw captchaInvalidError();
    }

    let payload;
    try {
      payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    } catch {
      throw captchaInvalidError();
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      typeof payload.id !== 'string' ||
      payload.id.length === 0 ||
      payload.p !== purpose ||
      !Number.isInteger(payload.d) ||
      payload.d < difficulty ||
      payload.d > 30 ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= now()
    ) {
      throw captchaInvalidError();
    }

    const digest = crypto.createHash('sha256').update(`${challenge}:${nonce}`, 'utf8').digest();
    if (leadingZeroBits(digest) < payload.d) {
      throw captchaInvalidError();
    }

    try {
      await db.collection(COLLECTIONS.captchaUsed).insertOne({
        _id: payload.id,
        expiresAt: new Date(payload.exp),
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw captchaInvalidError();
      }
      throw err;
    }
  }

  return { issue, verify };
}

/**
 * Bộ kiểm tra chống máy thống nhất: tự chọn Google reCAPTCHA hoặc proof-of-work theo cấu hình.
 */
function createCaptchaGuard({ config, fetchImpl = fetch, now = () => Date.now() }) {
  const provider =
    config?.captchaProvider === 'recaptcha' && config?.recaptcha?.secretKey
      ? 'recaptcha'
      : 'pow';

  if (provider === 'recaptcha') {
    const expectedHostnames =
      Array.isArray(config.recaptcha.expectedHostnames) &&
      config.recaptcha.expectedHostnames.length > 0
        ? config.recaptcha.expectedHostnames
        : resolveExpectedHostnames(config.publicOrigin);
    const verifier = createRecaptchaVerifier({
      secret: config.recaptcha.secretKey,
      expectedHostnames,
      fetchImpl: typeof fetchImpl === 'function' ? fetchImpl : fetch,
      now,
    });
    return {
      provider: 'recaptcha',
      issue() {
        throw new ApiError(
          409,
          'CAPTCHA_PROVIDER_RECAPTCHA',
          'Máy chủ đang dùng Google reCAPTCHA, không phát bài toán chống máy.',
        );
      },
      async verify(_db, token, _purpose, { remoteIp } = {}) {
        await verifier.verify(token, { remoteIp });
      },
    };
  }

  const pow = createCaptcha({
    secret: config.captchaSecret,
    difficulty: config.captchaDifficulty,
    now,
  });
  return {
    provider: 'pow',
    issue(purpose) {
      return pow.issue(purpose);
    },
    async verify(db, captcha, purpose) {
      await pow.verify(db, captcha, purpose);
    },
  };
}

module.exports = {
  createCaptcha,
  createCaptchaGuard,
  leadingZeroBits,
  solveChallenge,
};
