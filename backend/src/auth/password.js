'use strict';

const crypto = require('node:crypto');
const util = require('node:util');
const { ApiError } = require('../api/errors');
const { COMMON_PASSWORDS } = require('./commonPasswords');

const scryptAsync = util.promisify(crypto.scrypt);

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

const MAX_CONCURRENT_HASHES = 2;
const MAX_HASH_QUEUE = 20;

let activeHashes = 0;
const hashQueue = [];
let dummyHashPromise = null;

/**
 * Kiểm tra mật khẩu theo chính sách an toàn; trả về mảng lý do lỗi (rỗng nếu đạt).
 */
function checkPasswordPolicy(password, username) {
  if (typeof password !== 'string') {
    return ['phải là chuỗi'];
  }

  const normalized = password.normalize('NFC');
  const reasons = [];

  if (normalized.length < 10) {
    reasons.push('cần ít nhất 10 ký tự');
  }
  if (normalized.length > 128) {
    reasons.push('tối đa 128 ký tự');
  }

  const classes =
    (/[a-z]/.test(normalized) ? 1 : 0) +
    (/[A-Z]/.test(normalized) ? 1 : 0) +
    (/[0-9]/.test(normalized) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(normalized) ? 1 : 0);
  if (classes < 3) {
    reasons.push('cần ít nhất 3 trong 4 loại ký tự: chữ thường, chữ hoa, chữ số, ký hiệu');
  }

  if (typeof username === 'string' && username.length > 0) {
    const lowerUser = username.normalize('NFC').toLowerCase();
    if (normalized.toLowerCase().includes(lowerUser)) {
      reasons.push('không được chứa tên đăng nhập');
    }
  }

  if (COMMON_PASSWORDS.has(normalized.toLowerCase())) {
    reasons.push('mật khẩu quá phổ biến, dễ bị đoán');
  }

  return reasons;
}

/**
 * Băm mật khẩu bằng scrypt với muối ngẫu nhiên 16 byte.
 */
async function hashPassword(password) {
  const normalized = password.normalize('NFC');
  const salt = crypto.randomBytes(SALT_LEN);
  const derived = await scryptAsync(normalized, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

/**
 * Kiểm tra mật khẩu so với chuỗi băm đã lưu bằng so sánh thời gian hằng số.
 */
async function verifyPassword(password, stored) {
  try {
    if (typeof password !== 'string' || typeof stored !== 'string') {
      return false;
    }
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false;
    }

    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (
      !Number.isSafeInteger(n) ||
      !Number.isSafeInteger(r) ||
      !Number.isSafeInteger(p) ||
      n < 2 ||
      n > 1048576 ||
      r < 1 ||
      r > 64 ||
      p < 1 ||
      p > 16
    ) {
      return false;
    }

    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (salt.length === 0 || expected.length === 0) {
      return false;
    }

    const derived = await scryptAsync(password.normalize('NFC'), salt, expected.length, {
      N: n,
      r: r,
      p: p,
      maxmem: SCRYPT_MAXMEM,
    });
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Băm một chuỗi ngẫu nhiên một lần để dùng khi tên đăng nhập không tồn tại (chống dò tên qua thời gian).
 */
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(crypto.randomBytes(24).toString('base64url'));
  }
  return dummyHashPromise;
}

/**
 * Giới hạn số lượng tác vụ scrypt chạy đồng thời và hàng đợi để tránh cạn kiệt RAM.
 */
async function withHashSlot(fn) {
  if (activeHashes >= MAX_CONCURRENT_HASHES) {
    if (hashQueue.length >= MAX_HASH_QUEUE) {
      throw new ApiError(503, 'BUSY', 'Máy chủ đang bận, thử lại sau ít giây');
    }
    await new Promise((resolve) => hashQueue.push(resolve));
  } else {
    activeHashes += 1;
  }

  try {
    return await fn();
  } finally {
    if (hashQueue.length > 0) {
      const next = hashQueue.shift();
      next();
    } else {
      activeHashes -= 1;
    }
  }
}

module.exports = {
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
  getDummyHash,
  withHashSlot,
};
