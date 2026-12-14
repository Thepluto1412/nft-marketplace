'use strict';

const crypto = require('node:crypto');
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
const { createCaptchaGuard } = require('../auth/captcha');
const {
  newNonce,
  buildSiweMessage,
  siweNonceField,
  siweSignatureField,
} = require('../auth/siwe');
const {
  createSession,
  setSessionCookie,
  clearSessionCookie,
  attachUser,
  getOwnerAddress,
  isOwnerWalletUser,
  toPublicUser,
  hashToken,
} = require('../auth/sessions');
const { isAccountLocked, accountLockedError } = require('../auth/accountLock');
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
const { verifyTotp, normalizeRecoveryCode, hashRecoveryCode } = require('../auth/totp');
const {
  TWOFA_LOCK_AFTER,
  decryptSecret,
  resolveTwoFactorKey,
  getRecentTwoFaFailures,
  getTwoFaLockRetryAfterSec,
  emitAlert,
  recordTwoFaFailure,
} = require('../auth/twoFactorCrypto');
const { optionalEmailField } = require('../auth/email');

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
const SIWE_TTL_MS = 5 * 60 * 1000;
const LOGIN_TICKET_TTL_MS = 5 * 60 * 1000;

function requireFeature(config, name) {
  return (_req, _res, next) => {
    const disabled = config?.disabledFeatures ?? [];
    if (disabled.includes(name)) {
      return next(new ApiError(404, 'FEATURE_DISABLED', 'Tính năng này đang tắt'));
    }
    return next();
  };
}

function requireAnyFeature(config, names) {
  return (_req, _res, next) => {
    const disabled = config?.disabledFeatures ?? [];
    if (names.every((name) => disabled.includes(name))) {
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
  if (normalized.length < 1 || normalized.length > 120) {
    throw new Error('phải dài từ 1 đến 120 ký tự');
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

function twoFactorTicketField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  if (raw.length < 20 || raw.length > 100) {
    throw new Error('phải dài từ 20 đến 100 ký tự');
  }
  return raw;
}

function twoFactorCodeField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 20) {
    throw new Error('phải dài từ 1 đến 20 ký tự');
  }
  return trimmed;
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
function createAuthRouter({
  db,
  config,
  rateLimits = {},
  notifier = null,
  recaptchaFetcher = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config.mode ?? 'IDS';
  const authLimiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const captcha = createCaptchaGuard({
    config,
    fetchImpl: typeof recaptchaFetcher === 'function' ? recaptchaFetcher : fetch,
    now,
  });

  const needPassword = requireFeature(config, 'passwordLogin');
  const needWallet = requireFeature(config, 'walletLogin');
  const needAnyLogin = requireAnyFeature(config, ['passwordLogin', 'walletLogin', 'oauthLogin']);

  router.get('/captcha', needAnyLogin, (req, res) => {
    if (captcha.provider === 'recaptcha') {
      throw new ApiError(
        409,
        'CAPTCHA_PROVIDER_RECAPTCHA',
        'Máy chủ đang dùng Google reCAPTCHA, không phát bài toán chống máy.',
      );
    }
    const query = parseQuery(req.query, {
      purpose: oneOf(['login', 'register', 'forgot']),
    });
    if (!query.purpose) {
      throw validationError([
        { field: 'purpose', message: 'phải là một trong: login, register, forgot' },
      ]);
    }
    res.json(captcha.issue(query.purpose));
  });

  router.post('/register', needPassword, authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      username: registerUsername,
      password: registerPassword,
      email: optionalEmailField,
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

    await captcha.verify(db, body.captcha, 'register', { remoteIp: req.ip });

    const existing = await db
      .collection(COLLECTIONS.users)
      .findOne({ username: body.username }, { projection: { _id: 1 } });
    if (existing) {
      throw new ApiError(409, 'USERNAME_TAKEN', 'Tên đăng nhập này đã có người dùng');
    }

    if (body.email) {
      const emailTaken = await db
        .collection(COLLECTIONS.users)
        .findOne({ email: body.email, emailVerified: true }, { projection: { _id: 1 } });
      if (emailTaken) {
        throw new ApiError(409, 'EMAIL_IN_USE', 'Email này đã được xác minh bởi một tài khoản khác.');
      }
    }

    const passwordHash = await withHashSlot(() => hashPassword(body.password));
    const now = new Date();
    const userDoc = {
      kind: 'password',
      username: body.username,
      passwordHash,
      ...(body.email ? { email: body.email, emailVerified: false } : {}),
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

    const token = await createSession(db, userDoc._id, 'password');
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(201).json({ user: toPublicUser(userDoc, ownerAddress, 'password') });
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
      await captcha.verify(db, body.captcha, 'login', { remoteIp: req.ip });
    }

    const userQuery = body.username.includes('@')
      ? { email: body.username, emailVerified: true, kind: 'password' }
      : { username: body.username, kind: 'password' };
    const user = await db
      .collection(COLLECTIONS.users)
      .findOne(userQuery);
    const targetHash = user ? user.passwordHash : await getDummyHash();
    const hashMatched = await withHashSlot(() => verifyPassword(body.password, targetHash));
    const ok = Boolean(user) && hashMatched;

    if (!ok) {
      const [nextUserDoc, nextIpDoc] = await Promise.all([
        recordFailure(db, uKey, nowMs),
        recordFailure(db, iKey, nowMs),
      ]);
      const userFails = nextUserDoc?.fails ?? 1;
      const ipFails = nextIpDoc?.fails ?? 1;
      const safeUsername = body.username.slice(0, 32);
      let loginAction = 'logged';

      if (userFails >= LOCK_AFTER) {
        loginAction = 'locked';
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
      } else if (userFails === CAPTCHA_AFTER || ipFails === CAPTCHA_AFTER) {
        loginAction = 'captcha';
      }

      emitAlert(db, config, req, {
        type: 'LOGIN_FAILED',
        sid: 'AUTH-password',
        message: `Đăng nhập sai cho tài khoản "${safeUsername}"`,
        evidence: { username: safeUsername, failures: ipFails },
        action: loginAction,
      }, notifier);

      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng');
    }

    if (isAccountLocked(user)) {
      await clearAttempt(db, uKey);
      throw accountLockedError(user);
    }

    if (user.twoFactor?.enabled === true) {
      await clearAttempt(db, uKey);
      const ticket = crypto.randomBytes(32).toString('base64url');
      const createdAt = new Date(nowMs);
      const expiresAt = new Date(nowMs + LOGIN_TICKET_TTL_MS);
      await db.collection(COLLECTIONS.loginTickets).insertOne({
        _id: hashToken(ticket),
        userId: user._id,
        method: 'password',
        createdAt,
        expiresAt,
        attempts: 0,
      });
      res.status(200).json({
        twoFactorRequired: true,
        ticket,
        expiresInSec: 300,
      });
      return;
    }

    const loginAt = new Date(nowMs);
    await Promise.all([
      clearAttempt(db, uKey),
      ...(user.username && user.username !== body.username
        ? [clearAttempt(db, userKey(user.username))]
        : []),
      db
        .collection(COLLECTIONS.users)
        .updateOne({ _id: user._id }, { $set: { lastLoginAt: loginAt } }),
    ]);

    const token = await createSession(db, user._id, 'password');
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(user, ownerAddress, 'password') });
  });

  router.post('/login/2fa', needAnyLogin, authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      ticket: twoFactorTicketField,
      code: twoFactorCodeField,
    });

    const nowMs = Date.now();
    const ticketId = hashToken(body.ticket);
    const ticketDoc = await db.collection(COLLECTIONS.loginTickets).findOne({ _id: ticketId });
    const ticketExpiresMs =
      ticketDoc?.expiresAt instanceof Date
        ? ticketDoc.expiresAt.getTime()
        : Number(ticketDoc?.expiresAt);

    if (!ticketDoc || !Number.isFinite(ticketExpiresMs) || ticketExpiresMs <= nowMs) {
      if (ticketDoc) {
        await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      }
      throw new ApiError(
        401,
        'TWOFA_TICKET_EXPIRED',
        'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
      );
    }

    const method =
      ticketDoc.method === 'wallet'
        ? 'wallet'
        : ticketDoc.method === 'oauth'
          ? 'oauth'
          : 'password';
    const disabled = config?.disabledFeatures ?? [];
    if (
      (method === 'wallet' && disabled.includes('walletLogin')) ||
      (method === 'password' && disabled.includes('passwordLogin')) ||
      (method === 'oauth' && disabled.includes('oauthLogin'))
    ) {
      await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      throw new ApiError(404, 'FEATURE_DISABLED', 'Tính năng này đang tắt');
    }

    const user = await db.collection(COLLECTIONS.users).findOne({ _id: ticketDoc.userId });
    const hasLinkedOAuth = Boolean(user?.oauth?.google?.sub || user?.oauth?.github?.sub);
    const methodMatches =
      method === 'oauth' ? hasLinkedOAuth : user?.kind === method;
    if (!user || !methodMatches || user.twoFactor?.enabled !== true) {
      await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      throw new ApiError(
        401,
        'TWOFA_TICKET_EXPIRED',
        'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
      );
    }

    if (isAccountLocked(user)) {
      await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      throw accountLockedError(user);
    }

    const ownerAddress = await getOwnerAddress(db);
    if (method === 'oauth' && isOwnerWalletUser(user, ownerAddress)) {
      await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      throw new ApiError(
        403,
        'OAUTH_ADMIN_NOT_ALLOWED',
        'Tài khoản chủ sàn chỉ đăng nhập bằng ví.',
      );
    }

    const recentFailures = getRecentTwoFaFailures(user, nowMs);
    if (recentFailures.length >= TWOFA_LOCK_AFTER) {
      res.setHeader('Retry-After', String(getTwoFaLockRetryAfterSec(recentFailures, nowMs)));
      throw new ApiError(
        429,
        'TWOFA_LOCKED',
        'Nhập sai mã quá nhiều lần. Thử lại sau 15 phút.',
      );
    }

    let verified = false;
    if (/^\d{6}$/.test(body.code)) {
      const encKey = resolveTwoFactorKey(config);
      const secretBuf = decryptSecret(encKey, user.twoFactor.secretEnc, user._id.toHexString());
      const lastUsedStep =
        typeof user.twoFactor.lastUsedStep === 'number' ? user.twoFactor.lastUsedStep : -1;
      const check = verifyTotp(secretBuf, body.code, { now: nowMs, window: 1, lastUsedStep });
      if (check.ok) {
        // Cập nhật có điều kiện để hai request dùng cùng một mã không cùng qua.
        const stepUpdate = await db.collection(COLLECTIONS.users).updateOne(
          {
            _id: user._id,
            'twoFactor.enabled': true,
            $or: [
              { 'twoFactor.lastUsedStep': { $lt: check.step } },
              { 'twoFactor.lastUsedStep': { $exists: false } },
            ],
          },
          { $set: { 'twoFactor.lastUsedStep': check.step } },
        );
        if (stepUpdate.modifiedCount === 1) {
          verified = true;
        }
      }
    } else {
      const normalized = normalizeRecoveryCode(body.code);
      if (normalized.length > 0) {
        const codeHash = hashRecoveryCode(normalized);
        const recUpdate = await db.collection(COLLECTIONS.users).updateOne(
          {
            _id: user._id,
            'twoFactor.enabled': true,
            'twoFactor.recoveryHashes': codeHash,
          },
          { $pull: { 'twoFactor.recoveryHashes': codeHash } },
        );
        if (recUpdate.modifiedCount === 1) {
          verified = true;
        }
      }
    }

    if (!verified) {
      const nextTicket = await db.collection(COLLECTIONS.loginTickets).findOneAndUpdate(
        { _id: ticketId },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      );
      if (nextTicket && nextTicket.attempts >= 5) {
        await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
      }
      await recordTwoFaFailure(db, config, req, user, nowMs, { notifier });
      throw new ApiError(401, 'TWOFA_INVALID', 'Mã xác thực không đúng hoặc đã hết hạn.');
    }

    const loginAt = new Date(nowMs);
    const delResult = await db.collection(COLLECTIONS.loginTickets).deleteOne({ _id: ticketId });
    if (delResult.deletedCount !== 1) {
      throw new ApiError(
        401,
        'TWOFA_TICKET_EXPIRED',
        'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
      );
    }
    const updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id: user._id },
      {
        $unset: { 'twoFactor.failures': '' },
        $set: { lastLoginAt: loginAt },
      },
      { returnDocument: 'after' },
    );

    const token = await createSession(db, user._id, method);
    setSessionCookie(res, token, config);
    res.status(200).json({ user: toPublicUser(updatedUser ?? user, ownerAddress, method) });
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
      purpose: { $exists: false },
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
      }
    }

    if (!user) {
      throw siweInvalidError();
    }

    if (isAccountLocked(user)) {
      throw accountLockedError(user);
    }

    if (user.twoFactor?.enabled === true) {
      const nowMs = now.getTime();
      const ticket = crypto.randomBytes(32).toString('base64url');
      const createdAt = new Date(nowMs);
      const expiresAt = new Date(nowMs + LOGIN_TICKET_TTL_MS);
      await db.collection(COLLECTIONS.loginTickets).insertOne({
        _id: hashToken(ticket),
        userId: user._id,
        method: 'wallet',
        createdAt,
        expiresAt,
        attempts: 0,
      });
      res.status(200).json({
        twoFactorRequired: true,
        ticket,
        expiresInSec: 300,
      });
      return;
    }

    await db
      .collection(COLLECTIONS.users)
      .updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });

    const token = await createSession(db, user._id, 'wallet');
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(user, ownerAddress, 'wallet') });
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
