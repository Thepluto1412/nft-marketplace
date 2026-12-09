'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../api/errors');
const { COLLECTIONS } = require('../db');
const { isAccountLocked } = require('./accountLock');

const COOKIE_NAME = 'atelier_sid';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Tách header Cookie thủ công và đọc token phiên hợp lệ.
 */
function readSessionToken(req) {
  const rawCookie = req.get('cookie');
  if (!rawCookie || typeof rawCookie !== 'string') {
    return null;
  }

  const pairs = rawCookie.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (name !== COOKIE_NAME) continue;
    const rawVal = pair.slice(eqIdx + 1).trim();
    let val = rawVal;
    try {
      val = decodeURIComponent(rawVal);
    } catch {
      return null;
    }
    if (TOKEN_RE.test(val)) {
      return val;
    }
    return null;
  }
  return null;
}

/**
 * Băm token phiên bằng SHA-256 hex trước khi lưu hoặc tra cứu trong CSDL.
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Tạo phiên đăng nhập mới trong CSDL và trả về token gốc để gắn vào cookie.
 */
async function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + SESSION_TTL_MS);

  await db.collection(COLLECTIONS.sessions).insertOne({
    _id: hashToken(token),
    userId,
    createdAt,
    expiresAt,
  });

  return token;
}

function setSessionCookie(res, token, config) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api',
    maxAge: SESSION_TTL_MS,
    secure: config?.cookieSecure === true,
  });
}

function clearSessionCookie(res, config) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api',
    secure: config?.cookieSecure === true,
  });
}

/**
 * Middleware gắn req.user và req.sessionId từ cookie phiên nếu còn hạn.
 */
function attachUser({ db }) {
  return async (req, _res, next) => {
    req.user = null;
    req.sessionId = null;

    try {
      const token = readSessionToken(req);
      if (!token) return next();

      const sessionId = hashToken(token);
      const session = await db.collection(COLLECTIONS.sessions).findOne({
        _id: sessionId,
        expiresAt: { $gt: new Date() },
      });
      if (!session) return next();

      const user = await db.collection(COLLECTIONS.users).findOne({ _id: session.userId });
      if (!user) return next();
      // Phiên của tài khoản bị khóa bị bỏ qua.
      if (isAccountLocked(user)) return next();

      req.user = user;
      req.sessionId = sessionId;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireUser(req, _res, next) {
  if (!req.user) {
    return next(new ApiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập'));
  }
  return next();
}

/**
 * Đọc địa chỉ owner của hợp đồng Marketplace từ chain_state (chữ thường).
 */
async function getOwnerAddress(db) {
  const doc = await db
    .collection(COLLECTIONS.chainState)
    .findOne({ _id: 'market' }, { projection: { owner: 1 } });
  if (doc && typeof doc.owner === 'string' && doc.owner.length > 0) {
    return doc.owner.toLowerCase();
  }
  return null;
}

/**
 * Chuyển document users sang dạng User công khai theo docs/API.md.
 */
function toPublicUser(user, ownerAddress) {
  const isAdmin =
    user.kind === 'wallet' &&
    Boolean(ownerAddress) &&
    user.address === String(ownerAddress).toLowerCase();

  return {
    id: user._id.toHexString(),
    kind: user.kind,
    username: user.kind === 'password' ? user.username : null,
    address: user.kind === 'wallet' ? user.address : null,
    createdAt: user.createdAt instanceof Date ? user.createdAt.toISOString() : String(user.createdAt),
    isAdmin,
    twoFactorEnabled: user.twoFactor?.enabled === true,
    consent: {
      terms: user.consent?.terms ?? 1,
      privacy: user.consent?.privacy ?? 1,
      at:
        user.consent?.at instanceof Date
          ? user.consent.at.toISOString()
          : String(user.consent?.at ?? user.createdAt),
    },
  };
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  readSessionToken,
  hashToken,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  requireUser,
  getOwnerAddress,
  toPublicUser,
};
