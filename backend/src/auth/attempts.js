'use strict';

const { COLLECTIONS } = require('../db');

const WINDOW_MS = 15 * 60 * 1000;
const CAPTCHA_AFTER = 3;
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60 * 1000;

function toMs(val) {
  return val instanceof Date ? val.getTime() : Number(val);
}

function userKey(username) {
  return `u:${username}`;
}

function ipKey(ip) {
  return `ip:${String(ip ?? '').slice(0, 64)}`;
}

/**
 * Đọc bản ghi đếm lỗi đăng nhập; tự xóa nếu đã quá hạn cửa sổ.
 */
async function getAttempt(db, key, now = Date.now()) {
  const nowMs = toMs(now);
  const doc = await db.collection(COLLECTIONS.loginAttempts).findOne({ _id: key });
  if (!doc) return null;

  if (toMs(doc.expiresAt) <= nowMs) {
    await db.collection(COLLECTIONS.loginAttempts).deleteOne({
      _id: key,
      expiresAt: doc.expiresAt,
    });
    return null;
  }
  return doc;
}

/**
 * Tăng bộ đếm lần đăng nhập thất bại và gia hạn cửa sổ 15 phút.
 */
async function recordFailure(db, key, now = Date.now()) {
  const nowMs = toMs(now);
  const firstAt = new Date(nowMs);
  const expiresAt = new Date(nowMs + WINDOW_MS);

  return db.collection(COLLECTIONS.loginAttempts).findOneAndUpdate(
    { _id: key },
    {
      $inc: { fails: 1 },
      $set: { expiresAt },
      $setOnInsert: { firstAt },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

/**
 * Khóa tạm khóa đếm trong 15 phút kể từ thời điểm hiện tại.
 */
async function lockKey(db, key, now = Date.now()) {
  const nowMs = toMs(now);
  const until = new Date(nowMs + LOCK_MS);
  await db.collection(COLLECTIONS.loginAttempts).updateOne(
    { _id: key },
    { $set: { lockedUntil: until, expiresAt: until } },
  );
}

async function clearAttempt(db, key) {
  await db.collection(COLLECTIONS.loginAttempts).deleteOne({ _id: key });
}

function isLocked(doc, now = Date.now()) {
  if (!doc || !doc.lockedUntil) return false;
  return toMs(doc.lockedUntil) > toMs(now);
}

module.exports = {
  WINDOW_MS,
  CAPTCHA_AFTER,
  LOCK_AFTER,
  LOCK_MS,
  userKey,
  ipKey,
  getAttempt,
  recordFailure,
  lockKey,
  clearAttempt,
  isLocked,
};
