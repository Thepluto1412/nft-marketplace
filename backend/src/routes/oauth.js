'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, text } = require('../api/validate');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const {
  attachUser,
  readNamedCookie,
  readSessionToken,
  hashToken,
  createSession,
  setSessionCookie,
  getOwnerAddress,
  toPublicUser,
} = require('../auth/sessions');
const { isAccountLocked } = require('../auth/accountLock');
const { maskEmail } = require('../auth/email');
const {
  OAUTH_STATE_TTL_MS,
  OAUTH_PENDING_TTL_MS,
  OAUTH_2FA_COOKIE_TTL_MS,
  BIND_COOKIE_NAME,
  PENDING_SIGNUP_COOKIE_NAME,
  PENDING_2FA_COOKIE_NAME,
  isValidProvider,
  getProviderConfig,
  getRedirectUri,
  safeNextPath,
  createPkcePair,
  generateOAuthUsername,
  buildAuthorizeUrl,
  exchangeCodeAndFetchProfile,
} = require('../auth/oauth');

function trueConsentField(raw) {
  if (raw !== true) {
    throw new Error('bạn cần đồng ý điều khoản này');
  }
  return true;
}

function setTempCookie(res, name, value, { maxAgeMs, sameSite = 'strict', secure = false }) {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite,
    path: '/api/auth/oauth',
    secure: secure === true,
    maxAge: maxAgeMs,
  });
}

function clearTempCookie(res, name, { sameSite = 'strict', secure = false }) {
  res.clearCookie(name, {
    httpOnly: true,
    sameSite,
    path: '/api/auth/oauth',
    secure: secure === true,
  });
}

function redirectWithParams(res, publicOrigin, pathname, params) {
  const url = new URL(pathname, publicOrigin);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  res.redirect(302, url.toString());
}

/**
 * Tạo tài khoản OAuth mới, xử lý va chạm tên sinh ngẫu nhiên và chỉ gắn email đã xác minh khi chưa trùng.
 */
async function createOAuthUser(db, { provider, profile, nowMs }) {
  const createdAt = new Date(nowMs);
  const canAssignEmail =
    profile.emailVerified === true &&
    typeof profile.email === 'string' &&
    !(await db.collection(COLLECTIONS.users).findOne(
      { email: profile.email, emailVerified: true },
      { projection: { _id: 1 } },
    ));

  const oauthEntry = {
    sub: profile.sub,
    email: profile.email ?? null,
    displayName: profile.displayName ?? null,
    linkedAt: createdAt,
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const doc = {
      kind: 'oauth',
      username: generateOAuthUsername(provider, profile.hint),
      displayName: profile.displayName ?? null,
      oauth: { [provider]: oauthEntry },
      createdAt,
      lastLoginAt: createdAt,
      consent: { terms: 1, privacy: 1, at: createdAt },
    };
    if (canAssignEmail) {
      doc.email = profile.email;
      doc.emailVerified = true;
      doc.emailVerifiedAt = createdAt;
    }

    try {
      const inserted = await db.collection(COLLECTIONS.users).insertOne(doc);
      return { ...doc, _id: inserted.insertedId };
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      const msg = String(err.message || '');
      if (msg.includes('uniq_username')) {
        continue;
      }
      if (msg.includes('uniq_verified_email')) {
        throw new ApiError(
          409,
          'OAUTH_EMAIL_EXISTS',
          'Email này đã thuộc về một tài khoản khác. Hãy đăng nhập tài khoản đó rồi liên kết.',
        );
      }
      throw new ApiError(409, 'OAUTH_ALREADY_LINKED', 'Tài khoản liên kết này đã được sử dụng.');
    }
  }

  throw new ApiError(500, 'INTERNAL', 'Không thể tạo tên định danh cho tài khoản mới.');
}

/**
 * Router OAuth 2.0 (Google / GitHub) gắn tại /api/auth/oauth.
 */
function createOAuthRouter({ db, config, rateLimits = {}, oauthFetcher = null, now = Date.now }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const authLimiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const publicOrigin = config?.publicOrigin || 'http://localhost:5173';
  const cookieSecure = config?.cookieSecure === true;

  router.use(featureGate(config, 'oauthLogin'));

  router.get('/pending-2fa', (req, res) => {
    const ticket = readNamedCookie(req, PENDING_2FA_COOKIE_NAME);
    clearTempCookie(res, PENDING_2FA_COOKIE_NAME, { sameSite: 'strict', secure: cookieSecure });
    if (!ticket || ticket.length < 20 || ticket.length > 100) {
      throw new ApiError(404, 'TWOFA_TICKET_EXPIRED', 'Không có phiên xác thực hai lớp đang chờ.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ticket, expiresInSec: Math.floor(OAUTH_2FA_COOKIE_TTL_MS / 1000) });
  });

  router.get('/pending-signup', async (req, res) => {
    const raw = readNamedCookie(req, PENDING_SIGNUP_COOKIE_NAME);
    if (!raw || raw.length < 20 || raw.length > 120) {
      throw new ApiError(404, 'OAUTH_PENDING_EXPIRED', 'Phiên đăng ký đã hết hạn. Hãy thử lại.');
    }
    const doc = await db.collection(COLLECTIONS.oauthPending).findOne({ _id: hashToken(raw) });
    const expMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);
    if (!doc || !Number.isFinite(expMs) || expMs <= now()) {
      clearTempCookie(res, PENDING_SIGNUP_COOKIE_NAME, { sameSite: 'strict', secure: cookieSecure });
      if (doc) await db.collection(COLLECTIONS.oauthPending).deleteOne({ _id: doc._id });
      throw new ApiError(404, 'OAUTH_PENDING_EXPIRED', 'Phiên đăng ký đã hết hạn. Hãy thử lại.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      provider: doc.provider,
      displayName: doc.profile?.displayName ?? null,
      emailMasked: maskEmail(doc.profile?.email),
      next: doc.next ?? '/account',
    });
  });

  router.post('/complete-signup', authLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      consentTerms: trueConsentField,
      consentPrivacy: trueConsentField,
    });
    if (!body.consentTerms || !body.consentPrivacy) {
      throw new ApiError(400, 'CONSENT_REQUIRED', 'Bạn cần đồng ý Điều khoản và Chính sách dữ liệu.');
    }

    const raw = readNamedCookie(req, PENDING_SIGNUP_COOKIE_NAME);
    clearTempCookie(res, PENDING_SIGNUP_COOKIE_NAME, { sameSite: 'strict', secure: cookieSecure });
    if (!raw || raw.length < 20 || raw.length > 120) {
      throw new ApiError(400, 'OAUTH_PENDING_EXPIRED', 'Phiên đăng ký đã hết hạn. Hãy đăng nhập lại.');
    }

    const nowMs = now();
    const doc = await db.collection(COLLECTIONS.oauthPending).findOneAndDelete({
      _id: hashToken(raw),
    });
    const expMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);
    if (!doc || !Number.isFinite(expMs) || expMs <= nowMs) {
      throw new ApiError(400, 'OAUTH_PENDING_EXPIRED', 'Phiên đăng ký đã hết hạn. Hãy đăng nhập lại.');
    }

    if (doc.profile?.emailVerified && doc.profile?.email) {
      const conflict = await db.collection(COLLECTIONS.users).findOne(
        { email: doc.profile.email, emailVerified: true },
        { projection: { _id: 1 } },
      );
      if (conflict) {
        throw new ApiError(
          409,
          'OAUTH_EMAIL_EXISTS',
          'Email này đã thuộc về một tài khoản khác. Hãy đăng nhập tài khoản đó rồi liên kết.',
        );
      }
    }

    const user = await createOAuthUser(db, {
      provider: doc.provider,
      profile: doc.profile,
      nowMs,
    });
    const token = await createSession(db, user._id);
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(201).json({
      user: toPublicUser(user, ownerAddress),
      next: safeNextPath(doc.next, '/account'),
    });
  });

  router.get('/:provider/start', attachUser({ db }), async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!isValidProvider(provider)) {
      throw new ApiError(404, 'NOT_FOUND', 'Nhà cung cấp đăng nhập không được hỗ trợ.');
    }
    const providerCfg = getProviderConfig(config, provider);
    if (!providerCfg) {
      throw new ApiError(404, 'PROVIDER_NOT_CONFIGURED', 'Nhà cung cấp đăng nhập này chưa được cấu hình.');
    }

    const query = parseQuery(req.query, {
      mode: oneOf(['login', 'link']),
      next: text(200),
      consent: oneOf(['1']),
    });
    const flowMode = query.mode ?? 'login';
    const nextPath = safeNextPath(query.next, '/account');

    const rawSid = flowMode === 'link' ? readSessionToken(req) : null;
    if (flowMode === 'link' && (!req.user || !rawSid)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập trước khi liên kết tài khoản.');
    }

    const nowMs = now();
    const state = crypto.randomBytes(32).toString('base64url');
    const bindToken = crypto.randomBytes(32).toString('base64url');
    const nonce = crypto.randomBytes(16).toString('base64url');
    const { codeVerifier, codeChallenge } = createPkcePair();

    await db.collection(COLLECTIONS.oauthStates).insertOne({
      _id: hashToken(state),
      provider,
      mode: flowMode,
      userId: flowMode === 'link' ? req.user._id : null,
      sessionHash: flowMode === 'link' ? hashToken(rawSid) : null,
      bindHash: hashToken(bindToken),
      codeVerifier,
      nonce,
      next: nextPath,
      consentAccepted: query.consent === '1',
      createdAt: new Date(nowMs),
      expiresAt: new Date(nowMs + OAUTH_STATE_TTL_MS),
    });

    // SameSite=Lax để trình duyệt gửi lại cookie bind khi Google/GitHub chuyển hướng top-level GET về callback.
    setTempCookie(res, BIND_COOKIE_NAME, bindToken, {
      maxAgeMs: OAUTH_STATE_TTL_MS,
      sameSite: 'lax',
      secure: cookieSecure,
    });

    const authUrl = buildAuthorizeUrl({
      provider,
      clientId: providerCfg.clientId,
      redirectUri: getRedirectUri(config, provider),
      state,
      codeChallenge,
      nonce,
    });
    res.redirect(302, authUrl);
  });

  router.get('/:provider/callback', attachUser({ db }), async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    const bindToken = readNamedCookie(req, BIND_COOKIE_NAME);
    clearTempCookie(res, BIND_COOKIE_NAME, { sameSite: 'lax', secure: cookieSecure });

    if (!isValidProvider(provider) || !getProviderConfig(config, provider)) {
      redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'not_configured' });
      return;
    }

    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';
    const codeParam = typeof req.query.code === 'string' ? req.query.code : '';
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';

    if (!stateParam || !bindToken) {
      redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'invalid_state' });
      return;
    }

    const nowMs = now();
    const stateDoc = await db.collection(COLLECTIONS.oauthStates).findOneAndDelete({
      _id: hashToken(stateParam),
      provider,
    });
    const expMs =
      stateDoc?.expiresAt instanceof Date ? stateDoc.expiresAt.getTime() : Number(stateDoc?.expiresAt);
    const bindActual = Buffer.from(hashToken(bindToken), 'hex');
    const bindExpected =
      typeof stateDoc?.bindHash === 'string' && /^[0-9a-f]{64}$/.test(stateDoc.bindHash)
        ? Buffer.from(stateDoc.bindHash, 'hex')
        : null;
    const bindOk = Boolean(
      bindExpected &&
        bindActual.length === bindExpected.length &&
        crypto.timingSafeEqual(bindActual, bindExpected),
    );

    if (!stateDoc || !bindOk || !Number.isFinite(expMs) || expMs <= nowMs) {
      redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'invalid_state' });
      return;
    }

    const failPath = stateDoc.mode === 'link' ? '/account' : '/login';
    if (errorParam || !codeParam || codeParam.length > 512) {
      redirectWithParams(res, publicOrigin, failPath, {
        oauth_error: errorParam === 'access_denied' ? 'cancelled' : 'provider_error',
      });
      return;
    }

    let profile;
    try {
      profile = await exchangeCodeAndFetchProfile({
        provider,
        config,
        code: codeParam,
        codeVerifier: stateDoc.codeVerifier,
        expectedNonce: stateDoc.nonce,
        fetcher: oauthFetcher,
      });
    } catch {
      redirectWithParams(res, publicOrigin, failPath, { oauth_error: 'exchange_failed' });
      return;
    }

    const subField = `oauth.${provider}.sub`;
    const usersCol = db.collection(COLLECTIONS.users);

    if (stateDoc.mode === 'link') {
      // Trình duyệt không gửi cookie SameSite=Strict (atelier_sid) trên top-level GET từ Google/GitHub về;
      // đối chiếu cookie bind SameSite=Lax (đã kiểm ở trên) cùng phiên gốc còn hiệu lực trong MongoDB.
      if (!stateDoc.userId || !stateDoc.sessionHash) {
        redirectWithParams(res, publicOrigin, '/account', { oauth_error: 'session_mismatch' });
        return;
      }
      if (req.user && !req.user._id.equals(stateDoc.userId)) {
        redirectWithParams(res, publicOrigin, '/account', { oauth_error: 'session_mismatch' });
        return;
      }
      const [activeSession, targetUser] = await Promise.all([
        db.collection(COLLECTIONS.sessions).findOne({
          _id: stateDoc.sessionHash,
          userId: stateDoc.userId,
          expiresAt: { $gt: new Date(nowMs) },
        }),
        usersCol.findOne({ _id: stateDoc.userId }),
      ]);
      if (!activeSession || !targetUser || isAccountLocked(targetUser)) {
        redirectWithParams(res, publicOrigin, '/account', { oauth_error: 'session_mismatch' });
        return;
      }
      const existing = await usersCol.findOne(
        { [subField]: profile.sub, _id: { $ne: targetUser._id } },
        { projection: { _id: 1 } },
      );
      if (existing) {
        redirectWithParams(res, publicOrigin, '/account', { oauth_error: 'already_linked' });
        return;
      }
      const entry = {
        sub: profile.sub,
        email: profile.email ?? null,
        displayName: profile.displayName ?? null,
        linkedAt: new Date(nowMs),
      };
      try {
        await usersCol.updateOne({ _id: targetUser._id }, { $set: { [`oauth.${provider}`]: entry } });
      } catch (err) {
        if (isDuplicateKey(err)) {
          redirectWithParams(res, publicOrigin, '/account', { oauth_error: 'already_linked' });
          return;
        }
        throw err;
      }
      redirectWithParams(res, publicOrigin, safeNextPath(stateDoc.next, '/account'), {
        oauth_linked: provider,
      });
      return;
    }

    // Chế độ đăng nhập (login)
    const linkedUser = await usersCol.findOne({ [subField]: profile.sub });
    if (linkedUser) {
      if (isAccountLocked(linkedUser)) {
        redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'account_locked' });
        return;
      }
      if (linkedUser.twoFactor?.enabled === true) {
        const ticket = crypto.randomBytes(32).toString('base64url');
        await db.collection(COLLECTIONS.loginTickets).insertOne({
          _id: hashToken(ticket),
          userId: linkedUser._id,
          method: 'oauth',
          createdAt: new Date(nowMs),
          expiresAt: new Date(nowMs + OAUTH_2FA_COOKIE_TTL_MS),
          attempts: 0,
        });
        setTempCookie(res, PENDING_2FA_COOKIE_NAME, ticket, {
          maxAgeMs: OAUTH_2FA_COOKIE_TTL_MS,
          sameSite: 'strict',
          secure: cookieSecure,
        });
        redirectWithParams(res, publicOrigin, '/login', {
          oauth_2fa: '1',
          next: safeNextPath(stateDoc.next, '/account'),
        });
        return;
      }

      await usersCol.updateOne({ _id: linkedUser._id }, { $set: { lastLoginAt: new Date(nowMs) } });
      const sessionToken = await createSession(db, linkedUser._id);
      setSessionCookie(res, sessionToken, config);
      res.redirect(302, new URL(safeNextPath(stateDoc.next, '/account'), publicOrigin).toString());
      return;
    }

    // Không tự gộp tài khoản theo email để tránh chiếm tài khoản ngoài ý muốn; yêu cầu đăng nhập rồi liên kết.
    if (profile.emailVerified && profile.email) {
      const sameEmailUser = await usersCol.findOne(
        { email: profile.email, emailVerified: true },
        { projection: { _id: 1 } },
      );
      if (sameEmailUser) {
        redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'email_exists' });
        return;
      }
    }

    if (stateDoc.consentAccepted === true) {
      try {
        const newUser = await createOAuthUser(db, { provider, profile, nowMs });
        const sessionToken = await createSession(db, newUser._id);
        setSessionCookie(res, sessionToken, config);
        res.redirect(302, new URL(safeNextPath(stateDoc.next, '/account'), publicOrigin).toString());
        return;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'OAUTH_EMAIL_EXISTS') {
          redirectWithParams(res, publicOrigin, '/login', { oauth_error: 'email_exists' });
          return;
        }
        throw err;
      }
    }

    const pendingToken = crypto.randomBytes(32).toString('base64url');
    await db.collection(COLLECTIONS.oauthPending).insertOne({
      _id: hashToken(pendingToken),
      provider,
      profile,
      next: safeNextPath(stateDoc.next, '/account'),
      createdAt: new Date(nowMs),
      expiresAt: new Date(nowMs + OAUTH_PENDING_TTL_MS),
    });
    setTempCookie(res, PENDING_SIGNUP_COOKIE_NAME, pendingToken, {
      maxAgeMs: OAUTH_PENDING_TTL_MS,
      sameSite: 'strict',
      secure: cookieSecure,
    });
    redirectWithParams(res, publicOrigin, '/login', {
      oauth_consent: '1',
      provider,
      next: safeNextPath(stateDoc.next, '/account'),
    });
  });

  return router;
}

/**
 * Router gỡ liên kết Google / GitHub của tài khoản đang đăng nhập, gắn tại /api/me/oauth.
 */
function createMeOAuthRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const limiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });

  router.use(attachUser({ db }), (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập để thực hiện thao tác này.'));
    }
    return next();
  });

  router.delete('/:provider', limiter, async (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (!isValidProvider(provider)) {
      throw new ApiError(404, 'NOT_FOUND', 'Nhà cung cấp đăng nhập không được hỗ trợ.');
    }

    const linked = req.user.oauth ?? {};
    if (!linked[provider]?.sub) {
      throw new ApiError(404, 'OAUTH_NOT_LINKED', 'Tài khoản chưa liên kết nhà cung cấp này.');
    }

    const otherLinked = ['google', 'github'].filter((p) => p !== provider && linked[p]?.sub);
    if (req.user.kind === 'oauth' && otherLinked.length === 0) {
      throw new ApiError(
        409,
        'LAST_LOGIN_METHOD',
        'Không thể gỡ phương thức đăng nhập duy nhất của tài khoản.',
      );
    }

    const updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id: req.user._id },
      { $unset: { [`oauth.${provider}`]: '' } },
      { returnDocument: 'after' },
    );
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(updatedUser ?? req.user, ownerAddress) });
  });

  return router;
}

module.exports = {
  createOAuthRouter,
  createMeOAuthRouter,
};
