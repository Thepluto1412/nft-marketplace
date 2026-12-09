'use strict';

const crypto = require('node:crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const TOTP_PERIOD_SEC = 30;

/**
 * Mã hóa Buffer sang Base32 theo RFC 4648 (không padding).
 */
function base32Encode(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (bytes.length === 0) return '';

  let out = '';
  let value = 0;
  let bits = 0;

  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

/**
 * Giải mã chuỗi Base32 theo RFC 4648 (bỏ khoảng trắng, không phân biệt hoa thường, không padding).
 */
function base32Decode(str) {
  if (typeof str !== 'string') {
    throw new Error('Chuỗi base32 không hợp lệ');
  }
  const cleaned = str.replace(/\s+/g, '').toUpperCase();
  if (cleaned.length === 0) return Buffer.alloc(0);

  const bytes = [];
  let value = 0;
  let bits = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error('Chuỗi base32 chứa ký tự không hợp lệ');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Sinh khóa bí mật TOTP ngẫu nhiên 20 byte.
 */
function generateSecret() {
  return crypto.randomBytes(20);
}

/**
 * Tính mã HOTP theo RFC 4226 (HMAC-SHA1) cho một bước thời gian cụ thể.
 */
function totpAt(secret, step, digits = 6) {
  if (!Number.isInteger(step) || step < 0) {
    throw new Error('Bước TOTP không hợp lệ');
  }
  const keyBuf = Buffer.isBuffer(secret) ? secret : Buffer.from(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step), 0);

  const hmac = crypto.createHmac('sha1', keyBuf).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

/**
 * Xác minh mã TOTP 6 chữ số trong cửa sổ +-window, chỉ nhận bước lớn hơn lastUsedStep.
 */
function verifyTotp(secret, code, { now = Date.now(), window = 1, lastUsedStep = -1 } = {}) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return { ok: false };
  }

  const current = Math.floor(now / 1000 / TOTP_PERIOD_SEC);
  const codeBuf = Buffer.from(code, 'utf8');
  let matchedStep = null;

  for (let offset = -window; offset <= window; offset += 1) {
    const step = current + offset;
    if (step < 0 || step <= lastUsedStep) continue;
    const expectedBuf = Buffer.from(totpAt(secret, step, 6), 'utf8');
    if (crypto.timingSafeEqual(codeBuf, expectedBuf) && matchedStep === null) {
      matchedStep = step;
    }
  }

  if (matchedStep !== null) {
    return { ok: true, step: matchedStep };
  }
  return { ok: false };
}

/**
 * Tạo đường dẫn otpauth:// để thêm tài khoản vào ứng dụng xác thực.
 */
function otpauthUrl({ account, secretB32 }) {
  const encodedAccount = encodeURIComponent(String(account ?? ''));
  return `otpauth://totp/Atalier:${encodedAccount}?secret=${secretB32}&issuer=Atalier&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Chuẩn hóa mã khôi phục: chữ thường, bỏ dấu gạch ngang và khoảng trắng.
 */
function normalizeRecoveryCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toLowerCase().replace(/[\s-]+/g, '');
}

/**
 * Băm SHA-256 hex của mã khôi phục đã chuẩn hóa.
 */
function hashRecoveryCode(normalized) {
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Sinh bộ mã khôi phục dùng một lần dạng xxxx-xxxx kèm danh sách mã băm để lưu CSDL.
 */
function generateRecoveryCodes(count = 8) {
  const codes = [];
  const hashes = [];

  for (let i = 0; i < count; i += 1) {
    let raw = '';
    for (let j = 0; j < 8; j += 1) {
      raw += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
    hashes.push(hashRecoveryCode(raw));
  }

  return { codes, hashes };
}

module.exports = {
  base32Encode,
  base32Decode,
  generateSecret,
  totpAt,
  verifyTotp,
  otpauthUrl,
  normalizeRecoveryCode,
  hashRecoveryCode,
  generateRecoveryCodes,
};
