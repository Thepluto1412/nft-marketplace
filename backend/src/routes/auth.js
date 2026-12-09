'use strict';

const express = require('express');
const { verifyMessage } = require('ethers');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError, validationError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, address } = require('../api/validate');
const { createRateLimiter } = require('../security/rateLimit');
const {
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
  getDummyHash,
  withHashSlot,
} = require('../auth/password');
const { createCaptcha } = require('../auth/captcha');
const { newNonce, buildSiweMessage } = require('../auth/siwe');
const {
  createSession,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  getOwnerAddress,
  toPublicUser,
} = require('../auth/sessions');
const {
  CAPTCHA_AFTER,
  LOCK_AFTER,
  userKey,
  ipKey,
  getAttempt,
  recordFailure,
  lockKey,
  clearAttempt,
  isLocked,
} = require('../auth/attempts');

const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,23}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'atelier',
  'support',
  'system',
  'moderator',
  'owner',
]);
const SIWE_NONCE_RE = /^[A-Za-z0-9]{16}$/;
const SIWE_SIG_RE = /^0x[0-9a-fA-F]{130}$/;
const SIWE_TTL_MS = 5 * 60 * 1000;

function requireFeature(config, name) {
  return (_req, _res, next) => {
    const disabled = config?.disabledFeatures ?? [];
    if (disabled.includes(name)) {
      return next(new ApiError(404, 'FEATURE_DISABLED', 'Tính năng này đang tắt'));
    }
    return next();
  };
}

function optionalBool(raw) {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'boolean') {
    throw new Error('phải là true hoặc false');
  }
  return raw;
}

function registerUsername(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  const normalized = raw.trim().toLowerCase();
  if (!USERNAME_RE.test(normalized)) {
    throw new Error('3–24 ký tự a-z, 0-9, _ . -, bắt đầu bằng chữ hoặc số');
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    throw new Error('tên này được dành riêng');
  }
  return normalized;
}

function registerPassword(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  if (raw.length > 1024) {
    throw new Error('không được vượt quá 1024 ký tự');
  }
  return raw;
}

function loginUsername(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 1 || normalized.length > 64) {
    throw new Error('phải dài từ 1 đến 64 ký tự');
  }
  return normalized;
}

function loginPassword(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  if (raw.length < 1 || raw.length > 1024) {
    throw new Error('phải dài từ 1 đến 1024 ký tự');
  }
  return raw;
}

function rawField(raw) {
  return raw;
}

function siweNonceField(raw) {
  if (typeof raw !== 'string' || !SIWE_NONCE_RE.test(raw)) {
    throw new Error('nonce không hợp lệ');
  }
  return raw;
}

function siweSignatureField(raw) {
  if (typeof raw !== 'string' || !SIWE_SIG_RE.test(raw)) {
    throw new Error('chữ ký không hợp lệ');
  }
  return raw;
}

function siweInvalidError() {
  return new ApiError(
    401,
    'SIWE_INVALID',
    'Chữ ký đăng nhập không hợp lệ hoặc đã hết hạn. Hãy thử lại.',
  );
}

function consentRequiredError() {
  return new ApiError(
    400,
    'CONSENT_REQUIRED',
    'Bạn cần đồng ý Điều khoản và Chính sách dữ liệu',
  );
}

/**
 * Router xác thực tài khoản gắn tại /api/auth.
 */
function createAuthRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  const mode = config.mode ?? 'IDS';
  const authLimiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const captcha = createCaptcha({
    secret: config.captchaSecret,
    difficulty: config.captchaDifficulty,
  });

  const needPassword = requireFeature(config, 'passwordLogin');
  const needWallet = requireFeature(config, 'walletLogin');

  router.get('/captcha', needPassword, (req, res) => {
    const query = parseQuery(req.query, {
      purpose: oneOf(['login', 'register']),
    });
    if (!query.purpose) {
      throw validationError([
        { field: 'purpose', message: 'phải là một trong: login, register' },
      ]);
    }
    res.json(captcha.issue(query.purpose));
  });

  router.post('/register', needPassword, authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      username: registerUsername,
      password: registerPassword,
      consentTerms: optionalBool,
      consentPrivacy: optionalBool,
      captcha: rawField,
    });

    const passwordReasons = checkPasswordPolicy(body.password, body.username);
    if (passwordReasons.length > 0) {
      throw validationError(
        passwordReasons.map((message) => ({ field: 'password', message })),
      );
    }

    if (body.consentTerms !== true || body.consentPrivacy !== true) {
      throw consentRequiredError();
    }

    await captcha.verify(db, body.captcha, 'register');

    const existing = await db
      .collection(COLLECTIONS.users)
      .findOne({ username: body.username }, { projection: { _id: 1 } });
    if (existing) {
      throw new ApiError(409, 'USERNAME_TAKEN', 'Tên đăng nhập này đã có người dùng');
    }

    const passwordHash = await withHashSlot(() => hashPassword(body.password));
    const now = new Date();
    const userDoc = {
      kind: 'password',
      username: body.username,
      passwordHash,
      createdAt: now,
      lastLoginAt: now,
      consent: { terms: 1, privacy: 1, at: now },
    };

    try {
      const insertRes = await db.collection(COLLECTIONS.users).insertOne(userDoc);
      userDoc._id = insertRes.insertedId;
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'Tên đăng nhập này đã có người dùng');
      }
      throw err;
    }

    const token = await createSession(db, userDoc._id);
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(201).json({ user: toPublicUser(userDoc, ownerAddress) });
  });

  router.post('/login', needPassword, authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      username: loginUsername,
      password: loginPassword,
      captcha: rawField,
    });

    const nowMs = Date.now();
    const uKey = userKey(body.username);
    const iKey = ipKey(req.ip);
    const [uDoc, ipDoc] = await Promise.all([
      getAttempt(db, uKey, nowMs),
      getAttempt(db, iKey, nowMs),
    ]);

    if (isLocked(uDoc, nowMs)) {
      const lockMs =
        uDoc.lockedUntil instanceof Date ? uDoc.lockedUntil.getTime() : Number(uDoc.lockedUntil);
      const retrySec = Math.max(1, Math.ceil((lockMs - nowMs) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      throw new ApiError(
        429,
        'LOGIN_LOCKED',
        'Tên đăng nhập này đang bị khóa tạm vì nhập sai mật khẩu nhiều lần. Thử lại sau.',
      );
    }

    if ((uDoc?.fails ?? 0) >= CAPTCHA_AFTER || (ipDoc?.fails ?? 0) >= CAPTCHA_AFTER) {
      await captcha.verify(db, body.captcha, 'login');
    }

    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ username: body.username, kind: 'password' });
    const targetHash = user ? user.passwordHash : await getDummyHash();
    const hashMatched = await withHashSlot(() => verifyPassword(body.password, targetHash));
    const ok = Boolean(user) && hashMatched;

    if (!ok) {
      const [nextUserDoc] = await Promise.all([
        recordFailure(db, uKey, nowMs),
        recordFailure(db, iKey, nowMs),
      ]);
      if ((nextUserDoc?.fails ?? 0) >= LOCK_AFTER) {
        await lockKey(db, uKey, nowMs);
        try {
          await db.collection(COLLECTIONS.alerts).insertOne({
            ts: new Date(nowMs),
            ip: req.ip,
            type: 'BRUTE_FORCE',
            sid: 'BF-login',
            message: 'Khóa tạm tên đăng nhập sau 5 lần sai mật khẩu',
            evidence: { username: body.username.slice(0, 24), fails: nextUserDoc.fails },
            mode,
            action: 'locked',
          });
        } catch (err) {
          console.error('[auth] Lỗi ghi cảnh báo BRUTE_FORCE:', err);
        }
      }
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng');
    }

    const loginAt = new Date(nowMs);
    await Promise.all([
      clearAttempt(db, uKey),
      db
        .collection(COLLECTIONS.users)
        .updateOne({ _id: user._id }, { $set: { lastLoginAt: loginAt } }),
    ]);

    const token = await createSession(db, user._id);
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(user, ownerAddress) });
  });

  router.post('/siwe/nonce', needWallet, async (req, res) => {
    const checkAddress = address();
    const body = parseJsonBody(req.body, {
      address: (raw) => {
        if (typeof raw !== 'string') {
          throw new Error('phải là địa chỉ ví hợp lệ (0x và 40 ký tự hex)');
        }
        return checkAddress(raw.trim());
      },
    });

    const nonce = newNonce();
    const issuedAt = new Date();
    const expirationTime = new Date(issuedAt.getTime() + SIWE_TTL_MS);
    const publicOrigin = config.publicOrigin ?? 'http://localhost:5173';
    const domain = new URL(publicOrigin).host;

    const message = buildSiweMessage({
      domain,
      address: body.address,
      uri: publicOrigin,
      chainId: config.chainId,
      nonce,
      issuedAt,
      expirationTime,
    });

    await db.collection(COLLECTIONS.siweNonces).insertOne({
      _id: nonce,
      address: body.address,
      message,
      expiresAt: expirationTime,
    });

    res.json({
      nonce,
      message,
      expiresAt: expirationTime.toISOString(),
    });
  });

  router.post('/siwe/verify', needWallet, authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      nonce: siweNonceField,
      signature: siweSignatureField,
      consentTerms: optionalBool,
      consentPrivacy: optionalBool,
    });

    const doc = await db.collection(COLLECTIONS.siweNonces).findOneAndDelete({
      _id: body.nonce,
    });

    const now = new Date();
    let recoveredLower = null;
    if (doc && doc.expiresAt > now) {
      try {
        recoveredLower = verifyMessage(doc.message, body.signature).toLowerCase();
      } catch {
        recoveredLower = null;
      }
    }

    if (!doc || doc.expiresAt <= now || !recoveredLower || recoveredLower !== doc.address) {
      await recordFailure(db, ipKey(req.ip), now.getTime());
      throw siweInvalidError();
    }

    let user = await db
      .collection(COLLECTIONS.users)
      .findOne({ kind: 'wallet', address: doc.address });

    if (!user) {
      if (body.consentTerms !== true || body.consentPrivacy !== true) {
        throw consentRequiredError();
      }
      const newUser = {
        kind: 'wallet',
        address: doc.address,
        createdAt: now,
        lastLoginAt: now,
        consent: { terms: 1, privacy: 1, at: now },
      };
      try {
        const insertRes = await db.collection(COLLECTIONS.users).insertOne(newUser);
        newUser._id = insertRes.insertedId;
        user = newUser;
      } catch (err) {
        if (!isDuplicateKey(err)) {
          throw err;
        }
        user = await db
          .collection(COLLECTIONS.users)
          .findOne({ kind: 'wallet', address: doc.address });
        if (user) {
          await db
            .collection(COLLECTIONS.users)
            .updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
        }
      }
    } else {
      await db
        .collection(COLLECTIONS.users)
        .updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
    }

    const token = await createSession(db, user._id);
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(user, ownerAddress) });
  });

  router.post('/logout', attachUser({ db }), async (req, res) => {
    if (req.sessionId) {
      await db.collection(COLLECTIONS.sessions).deleteOne({ _id: req.sessionId });
    }
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  return router;
}

module.exports = createAuthRouter;
