'use strict';

const crypto = require('node:crypto');
const { COLLECTIONS } = require('../db/collections');

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const TWOFA_WINDOW_MS = 15 * 60 * 1000;
const TWOFA_LOCK_AFTER = 5;

function toAad(userId) {
  if (userId === undefined || userId === null || String(userId) === '') {
    throw new Error('Thiếu userId để xác thực mã hóa 2FA');
  }
  return Buffer.from(`atelier-2fa:${String(userId)}`, 'utf8');
}

function assertKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('Khóa mã hóa 2FA phải là Buffer 32 byte');
  }
}

/**
 * Mã hóa khóa bí mật 2FA bằng AES-256-GCM với IV 12 byte và AAD gắn userId.
 */
function encryptSecret(key, plainBuf, userId) {
  assertKey(key);
  const plain = Buffer.isBuffer(plainBuf) ? plainBuf : Buffer.from(plainBuf);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(toAad(userId));
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

/**
 * Giải mã chuỗi v1.<iv>.<tag>.<ciphertext>; sai định dạng, sai khóa hay sai userId sẽ ném lỗi.
 */
function decryptSecret(key, str, userId) {
  assertKey(key);
  if (typeof str !== 'string') {
    throw new Error('Chuỗi mã hóa 2FA không hợp lệ');
  }
  const parts = str.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Định dạng chuỗi mã hóa 2FA không hợp lệ');
  }
  if (!BASE64URL_RE.test(parts[1]) || !BASE64URL_RE.test(parts[2]) || !BASE64URL_RE.test(parts[3])) {
    throw new Error('Chuỗi mã hóa 2FA chứa ký tự không hợp lệ');
  }

  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Độ dài thành phần mã hóa 2FA không hợp lệ');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(toAad(userId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Lấy khóa 32 byte dùng mã hóa 2FA từ config hoặc dẫn xuất từ captchaSecret.
 */
function resolveTwoFactorKey(config) {
  if (Buffer.isBuffer(config?.twoFactorKey) && config.twoFactorKey.length === 32) {
    return config.twoFactorKey;
  }
  if (typeof config?.captchaSecret === 'string' && config.captchaSecret.length > 0) {
    return Buffer.from(
      crypto.hkdfSync('sha256', config.captchaSecret, 'atelier', 'twofa-enc-v1', 32),
    );
  }
  throw new Error('Thiếu khóa mã hóa 2FA trong cấu hình');
}

function toMs(val) {
  return val instanceof Date ? val.getTime() : Number(val);
}

/**
 * Lọc các mốc nhập sai mã 2FA còn nằm trong cửa sổ 15 phút gần nhất.
 */
function getRecentTwoFaFailures(user, nowMs = Date.now()) {
  const cutoff = nowMs - TWOFA_WINDOW_MS;
  const list = Array.isArray(user?.twoFactor?.failures) ? user.twoFactor.failures : [];
  return list.filter((d) => {
    const ms = toMs(d);
    return Number.isFinite(ms) && ms > cutoff;
  });
}

function getTwoFaLockRetryAfterSec(recentFailures, nowMs = Date.now()) {
  if (recentFailures.length === 0) return 900;
  const oldestMs = Math.min(...recentFailures.map(toMs));
  return Math.max(1, Math.ceil((oldestMs + TWOFA_WINDOW_MS - nowMs) / 1000));
}

/**
 * Ghi cảnh báo vào bảng alerts không chặn luồng trả phản hồi HTTP.
 * Có notifier thì chuyển tiếp cảnh báo cho bot Telegram sau khi ghi xong.
 */
function emitAlert(db, config, req, payload, notifier = null) {
  const fallbackMode = config?.mode ?? 'IDS';
  Promise.resolve()
    .then(async () => {
      let mode = fallbackMode;
      try {
        const modeDoc = await db.collection(COLLECTIONS.settings).findOne({ _id: 'mode' });
        if (modeDoc && typeof modeDoc.value === 'string') {
          mode = modeDoc.value;
        }
      } catch {
        mode = fallbackMode;
      }
      const doc = {
        ts: new Date(),
        ip: req.ip,
        mode,
        ...payload,
      };
      await db.collection(COLLECTIONS.alerts).insertOne(doc);
      if (notifier && typeof notifier.notifyAlert === 'function') {
        Promise.resolve(notifier.notifyAlert(doc)).catch(() => {});
      }
    })
    .catch((err) => {
      console.error('[auth] Lỗi ghi cảnh báo:', err);
    });
}

/**
 * Ghi nhận một lần nhập sai 2FA vào users.twoFactor.failures và phát cảnh báo phù hợp.
 */
async function recordTwoFaFailure(
  db,
  config,
  req,
  user,
  nowMs = Date.now(),
  { emitCodeAlert = true, notifier = null } = {},
) {
  const cutoffDate = new Date(nowMs - TWOFA_WINDOW_MS);
  const nowDate = new Date(nowMs);
  const usersCol = db.collection(COLLECTIONS.users);

  await usersCol.updateOne(
    { _id: user._id },
    { $pull: { 'twoFactor.failures': { $lte: cutoffDate } } },
  );
  const updated = await usersCol.findOneAndUpdate(
    { _id: user._id },
    { $push: { 'twoFactor.failures': nowDate } },
    { returnDocument: 'after' },
  );

  const recent = getRecentTwoFaFailures(updated ?? user, nowMs);
  const failures = recent.length;
  const isWallet = user.kind === 'wallet';
  const label = isWallet
    ? String(user.address ?? '').slice(0, 42)
    : String(user.username ?? '').slice(0, 32);
  const evidence = isWallet ? { address: label, failures } : { username: label, failures };

  if (emitCodeAlert) {
    emitAlert(db, config, req, {
      type: 'TWOFA_FAILED',
      sid: 'AUTH-2fa',
      message: `Sai mã xác thực hai lớp cho tài khoản "${label}"`,
      evidence,
      action: 'logged',
    }, notifier);
  }

  if (failures === TWOFA_LOCK_AFTER) {
    emitAlert(db, config, req, {
      type: 'BRUTE_FORCE',
      sid: 'BF-2fa',
      message: `Khóa nhập mã 2FA 15 phút cho tài khoản "${label}" sau 5 lần sai`,
      evidence,
      action: 'locked',
    }, notifier);
  }

  return failures;
}

module.exports = {
  TWOFA_WINDOW_MS,
  TWOFA_LOCK_AFTER,
  encryptSecret,
  decryptSecret,
  resolveTwoFactorKey,
  getRecentTwoFaFailures,
  getTwoFaLockRetryAfterSec,
  emitAlert,
  recordTwoFaFailure,
};
