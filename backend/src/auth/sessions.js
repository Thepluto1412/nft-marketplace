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

const SESSION_METHODS = Object.freeze(['wallet', 'password', 'oauth']);

/**
 * Băm token phiên bằng SHA-256 hex trước khi lưu hoặc tra cứu trong CSDL.
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Tạo phiên đăng nhập mới trong CSDL (kèm phương thức đăng nhập) và trả về token gốc để gắn vào cookie.
 */
async function createSession(db, userId, method) {
  // Bắt buộc ghi rõ phương thức đăng nhập: quyền quản trị chỉ có khi method === 'wallet', nên không
  // được tự suy ra từ loại tài khoản (một lần đăng nhập OAuth vào tài khoản ví không phải là 'wallet').
  if (!SESSION_METHODS.includes(method)) {
    throw new TypeError(`createSession cần method là một trong: ${SESSION_METHODS.join(', ')}`);
  }
  const sessionMethod = method;

  const token = crypto.randomBytes(32).toString('base64url');
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + SESSION_TTL_MS);

  const sessionDoc = {
    _id: hashToken(token),
    userId,
    createdAt,
    expiresAt,
  };
  if (typeof sessionMethod === 'string' && sessionMethod.length > 0) {
    sessionDoc.method = sessionMethod;
  }

  await db.collection(COLLECTIONS.sessions).insertOne(sessionDoc);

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
    req.sessionMethod = null;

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
      req.sessionMethod = typeof session.method === 'string' ? session.method : null;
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

function toIsoValue(val) {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

/**
 * Đọc giá trị cookie bất kỳ theo tên từ header Cookie (trả null nếu thiếu hoặc lỗi giải mã).
 */
function readNamedCookie(req, cookieName) {
  const header = req.headers?.cookie;
  if (typeof header !== 'string' || !header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (name !== cookieName) continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Kiểm tra tài khoản có phải ví chủ sàn trên chuỗi hay không (không phụ thuộc phương thức phiên).
 */
function isOwnerWalletUser(user, ownerAddress) {
  return (
    user?.kind === 'wallet' &&
    Boolean(ownerAddress) &&
    user.address === String(ownerAddress).toLowerCase()
  );
}

/**
 * Chuyển document users sang dạng User công khai theo docs/API.md.
 * Quyền quản trị chỉ hiệu lực khi là ví chủ sàn VÀ phiên hiện tại đăng nhập bằng chữ ký ví.
 */
function toPublicUser(user, ownerAddress, sessionMethod = null) {
  const isAdmin = isOwnerWalletUser(user, ownerAddress) && sessionMethod === 'wallet';

  const oauthProviders = {};
  for (const provider of ['google', 'github']) {
    const info = user.oauth?.[provider];
    if (info && typeof info.sub === 'string' && info.sub.length > 0) {
      oauthProviders[provider] = {
        linked: true,
        email: info.email ?? null,
        displayName: info.displayName ?? null,
        linkedAt: toIsoValue(info.linkedAt),
      };
    }
  }

  return {
    id: user._id.toHexString(),
    kind: user.kind,
    username: user.kind === 'wallet' ? null : (user.username ?? null),
    address: user.kind === 'wallet' ? user.address : null,
    displayName: user.displayName ?? null,
    email: user.email ?? null,
    emailVerified: user.emailVerified === true,
    emailVerifiedAt: toIsoValue(user.emailVerifiedAt),
    kycLevel1Verified: user.emailVerified === true,
    oauthProviders,
    createdAt: toIsoValue(user.createdAt),
    isAdmin,
    twoFactorEnabled: user.twoFactor?.enabled === true,
    consent: {
      terms: user.consent?.terms ?? 1,
      privacy: user.consent?.privacy ?? 1,
      at: toIsoValue(user.consent?.at ?? user.createdAt),
    },
  };
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  readNamedCookie,
  readSessionToken,
  hashToken,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  requireUser,
  getOwnerAddress,
  isOwnerWalletUser,
  toPublicUser,
};
