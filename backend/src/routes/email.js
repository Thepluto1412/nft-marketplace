'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError, validationError } = require('../api/errors');
const { parseJsonBody } = require('../api/validate');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const {
  attachUser,
  requireUser,
  createSession,
  setSessionCookie,
  hashToken,
  clearSessionCookie,
  getOwnerAddress,
  toPublicUser,
} = require('../auth/sessions');
const { createCaptcha } = require('../auth/captcha');
const { checkPasswordPolicy, hashPassword, verifyPassword, withHashSlot } = require('../auth/password');
const { clearAttempt, userKey } = require('../auth/attempts');
const { isAccountLocked, accountLockedError } = require('../auth/accountLock');
const {
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  OTP_COOLDOWN_MS,
  RESET_TTL_MS,
  emailField,
  otpCodeField,
  resetTokenField,
  generateOtpCode,
  hashOtp,
  verifyOtpHash,
  buildPasswordResetEmailHtml,
  buildOtpEmailHtml,
  buildLoginOtpEmailHtml,
  createEmailSender,
} = require('../auth/email');

const LOGIN_TICKET_TTL_MS = 5 * 60 * 1000;
const GENERIC_EMAIL_LOGIN_MESSAGE =
  'Nếu email này đã được xác minh trên Atalier, mã đăng nhập 6 chữ số đã được gửi tới hộp thư của bạn.';

const GENERIC_FORGOT_MESSAGE =
  'Nếu email này đã được xác minh cho một tài khoản mật khẩu, liên kết đặt lại mật khẩu đã được gửi.';

function rawField(raw) {
  return raw;
}

function passwordInput(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 1024) {
    throw new Error('phải là chuỗi mật khẩu hợp lệ');
  }
  return raw;
}

/**
 * Router quản lý email & xác minh OTP (KYC mức 1), gắn tại /api/me/email.
 * Áp dụng tùy chọn cho cả tài khoản mật khẩu, tài khoản ví và tài khoản OAuth.
 */
function createMeEmailRouter({ db, config, rateLimits = {}, emailTransport = null, now = Date.now }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const limiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const sender = createEmailSender({ config, transport: emailTransport });

  router.use(featureGate(config, 'email'), attachUser({ db }), requireUser);

  router.post('/request-otp', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      email: emailField,
    });

    if (req.user.emailVerified === true && req.user.email === body.email) {
      throw new ApiError(409, 'EMAIL_ALREADY_VERIFIED', 'Email này đã được xác minh cho tài khoản của bạn.');
    }

    const existingOwner = await db.collection(COLLECTIONS.users).findOne(
      { email: body.email, emailVerified: true, _id: { $ne: req.user._id } },
      { projection: { _id: 1 } },
    );
    if (existingOwner) {
      throw new ApiError(409, 'EMAIL_IN_USE', 'Email này đã được xác minh bởi một tài khoản khác.');
    }

    const nowMs = now();
    const tokensCol = db.collection(COLLECTIONS.emailTokens);
    const prev = await tokensCol.findOne(
      { userId: req.user._id, purpose: 'verify-email' },
      { projection: { createdAt: 1 } },
    );
    const prevCreatedMs =
      prev?.createdAt instanceof Date ? prev.createdAt.getTime() : Number(prev?.createdAt);
    if (Number.isFinite(prevCreatedMs) && nowMs - prevCreatedMs < OTP_COOLDOWN_MS) {
      const retrySec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (nowMs - prevCreatedMs)) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      throw new ApiError(
        429,
        'OTP_COOLDOWN',
        `Vui lòng đợi ${retrySec} giây trước khi yêu cầu mã OTP mới.`,
      );
    }

    const docId = crypto.randomBytes(16).toString('base64url');
    const code = generateOtpCode();
    const codeHash = hashOtp(config.captchaSecret, docId, code);
    const createdAt = new Date(nowMs);
    const expiresAt = new Date(nowMs + OTP_TTL_MS);

    await tokensCol.deleteMany({ userId: req.user._id, purpose: 'verify-email' });
    await tokensCol.insertOne({
      _id: docId,
      purpose: 'verify-email',
      userId: req.user._id,
      email: body.email,
      codeHash,
      attempts: 0,
      createdAt,
      expiresAt,
    });

    try {
      await sender.send({
        to: body.email,
        subject: 'Atalier · Mã xác thực email (KYC mức 1)',
        text: `Mã OTP xác minh email của bạn trên Atalier là: ${code}\nMã có hiệu lực trong 10 phút và chỉ dùng một lần. Không chia sẻ mã này với bất kỳ ai.`,
        html: buildOtpEmailHtml({ code, expiresMinutes: Math.floor(OTP_TTL_MS / 60_000) }),
        idempotencyKey: `verify-email/${docId}`,
      });
    } catch (err) {
      await tokensCol.deleteOne({ _id: docId });
      throw err;
    }

    const payload = {
      ok: true,
      email: body.email,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      simulated: sender.simulated,
    };
    if (sender.simulated) {
      payload.previewCode = code;
      payload.notice =
        'Chế độ mô phỏng: mã OTP được hiển thị trực tiếp để thử nghiệm, hệ thống không gửi email thật.';
    }
    res.status(200).json(payload);
  });

  router.post('/verify-otp', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      email: emailField,
      code: otpCodeField,
    });

    const nowMs = now();
    const tokensCol = db.collection(COLLECTIONS.emailTokens);
    const doc = await tokensCol.findOne({ userId: req.user._id, purpose: 'verify-email' });
    const expiresMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);

    if (!doc || !Number.isFinite(expiresMs) || expiresMs <= nowMs) {
      if (doc) await tokensCol.deleteOne({ _id: doc._id });
      throw new ApiError(400, 'OTP_INVALID', 'Mã OTP không đúng hoặc đã hết hạn. Hãy yêu cầu mã mới.');
    }

    const emailMatches = doc.email === body.email;
    const codeMatches =
      emailMatches && verifyOtpHash(config.captchaSecret, doc._id, body.code, doc.codeHash);

    if (!codeMatches) {
      const updated = await tokensCol.findOneAndUpdate(
        { _id: doc._id },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      );
      if (updated && updated.attempts >= OTP_MAX_ATTEMPTS) {
        await tokensCol.deleteOne({ _id: doc._id });
        throw new ApiError(
          429,
          'OTP_TOO_MANY_ATTEMPTS',
          'Bạn đã nhập sai mã OTP quá 5 lần. Hãy yêu cầu gửi mã mới.',
        );
      }
      throw new ApiError(400, 'OTP_INVALID', 'Mã OTP không đúng hoặc đã hết hạn.');
    }

    // Xóa nguyên tử để một mã OTP không thể dùng hai lần khi gửi song song.
    const consumed = await tokensCol.findOneAndDelete({ _id: doc._id });
    if (!consumed) {
      throw new ApiError(400, 'OTP_INVALID', 'Mã OTP đã được sử dụng hoặc hết hạn.');
    }

    const verifiedAt = new Date(nowMs);
    let updatedUser;
    try {
      updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
        { _id: req.user._id },
        {
          $set: {
            email: consumed.email,
            emailVerified: true,
            emailVerifiedAt: verifiedAt,
          },
        },
        { returnDocument: 'after' },
      );
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ApiError(409, 'EMAIL_IN_USE', 'Email này đã được xác minh bởi một tài khoản khác.');
      }
      throw err;
    }

    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(updatedUser ?? req.user, ownerAddress) });
  });

  router.delete('/', limiter, async (req, res) => {
    if (req.user.kind === 'password') {
      const body = parseJsonBody(req.body, { password: passwordInput });
      const ok = await withHashSlot(() => verifyPassword(body.password, req.user.passwordHash));
      if (!ok) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
      }
    } else if (req.body !== undefined && req.body !== null) {
      parseJsonBody(req.body, {});
    }

    const [updatedUser] = await Promise.all([
      db.collection(COLLECTIONS.users).findOneAndUpdate(
        { _id: req.user._id },
        { $unset: { email: '', emailVerified: '', emailVerifiedAt: '' } },
        { returnDocument: 'after' },
      ),
      db.collection(COLLECTIONS.emailTokens).deleteMany({ userId: req.user._id }),
    ]);

    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(updatedUser ?? req.user, ownerAddress) });
  });

  return router;
}

/**
 * Router quên mật khẩu / đặt lại mật khẩu dùng một lần cho tài khoản mật khẩu, gắn tại /api/auth/password.
 */
function createPasswordResetRouter({
  db,
  config,
  rateLimits = {},
  alerts = null,
  modeStore = null,
  emailTransport = null,
  now = Date.now,
}) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const limiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const captcha = createCaptcha({
    secret: config.captchaSecret,
    difficulty: config.captchaDifficulty,
    now,
  });
  const sender = createEmailSender({ config, transport: emailTransport });

  router.use(featureGate(config, 'email'), featureGate(config, 'passwordLogin'));

  router.post('/forgot', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      email: emailField,
      captcha: rawField,
    });

    await captcha.verify(db, body.captcha, 'forgot');

    const user = await db.collection(COLLECTIONS.users).findOne({
      kind: 'password',
      email: body.email,
      emailVerified: true,
    });

    const response = {
      ok: true,
      simulated: sender.simulated,
      expiresInSec: Math.floor(RESET_TTL_MS / 1000),
      message: GENERIC_FORGOT_MESSAGE,
    };

    // Không tiết lộ email đã tồn tại hay chưa (đặc biệt khi gửi email thật).
    if (!user || isAccountLocked(user)) {
      res.status(200).json(response);
      return;
    }

    const nowMs = now();
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenId = hashToken(rawToken);
    const tokensCol = db.collection(COLLECTIONS.emailTokens);

    await tokensCol.deleteMany({ userId: user._id, purpose: 'reset-password' });
    await tokensCol.insertOne({
      _id: tokenId,
      purpose: 'reset-password',
      userId: user._id,
      email: user.email,
      createdAt: new Date(nowMs),
      expiresAt: new Date(nowMs + RESET_TTL_MS),
    });

    // Đặt token trong phần #fragment để không đi qua nhật ký truy cập máy chủ hay header Referer.
    const resetUrl = `${config.publicOrigin}/forgot-password#token=${rawToken}`;
    const expiresMinutes = Math.floor(RESET_TTL_MS / 60_000);
    try {
      await sender.send({
        to: user.email,
        subject: 'Atalier · Đặt lại mật khẩu',
        text: `Bạn vừa yêu cầu đặt lại mật khẩu tài khoản Atalier.\nMở liên kết dùng một lần (hiệu lực ${expiresMinutes} phút) để chọn mật khẩu mới:\n${resetUrl}\n\nNếu không phải bạn yêu cầu, hãy bỏ qua email này.`,
        html: buildPasswordResetEmailHtml({ resetUrl, expiresMinutes }),
        idempotencyKey: `reset-password/${tokenId}`,
      });
    } catch (err) {
      await tokensCol.deleteOne({ _id: tokenId });
      throw err;
    }

    if (sender.simulated) {
      // Chỉ hiển thị liên kết/mã thử khi EMAIL_PROVIDER=mock để phục vụ chấm đồ án không cần máy chủ mail.
      response.previewToken = rawToken;
      response.previewUrl = resetUrl;
      response.notice =
        'Chế độ mô phỏng: liên kết đặt lại mật khẩu chỉ hiển thị ở đây để thử nghiệm. Khi bật dịch vụ gửi email thật (Resend), máy chủ gửi email HTML chứa nút bấm và luôn trả lời giống hệt nhau để không lộ email đã đăng ký.';
    }

    res.status(200).json(response);
  });

  router.post('/reset', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      token: resetTokenField,
      newPassword: passwordInput,
    });

    const nowMs = now();
    const tokenId = hashToken(body.token);
    const tokensCol = db.collection(COLLECTIONS.emailTokens);
    const doc = await tokensCol.findOne({ _id: tokenId, purpose: 'reset-password' });
    const expiresMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);

    if (!doc || !Number.isFinite(expiresMs) || expiresMs <= nowMs) {
      if (doc) await tokensCol.deleteOne({ _id: tokenId });
      throw new ApiError(
        400,
        'RESET_TOKEN_INVALID',
        'Mã đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
      );
    }

    const user = await db.collection(COLLECTIONS.users).findOne({ _id: doc.userId });
    if (!user || user.kind !== 'password' || isAccountLocked(user)) {
      await tokensCol.deleteOne({ _id: tokenId });
      throw new ApiError(
        400,
        'RESET_TOKEN_INVALID',
        'Mã đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
      );
    }

    // Kiểm tra độ mạnh mật khẩu trước khi hủy token để người dùng sửa lỗi gõ không bị mất mã.
    const policyErrors = checkPasswordPolicy(body.newPassword, user.username);
    if (policyErrors.length > 0) {
      throw validationError(policyErrors.map((msg) => ({ field: 'newPassword', message: msg })));
    }

    const consumed = await tokensCol.findOneAndDelete({ _id: tokenId, purpose: 'reset-password' });
    if (!consumed) {
      throw new ApiError(
        400,
        'RESET_TOKEN_INVALID',
        'Mã đặt lại mật khẩu đã được sử dụng hoặc hết hạn.',
      );
    }

    const newHash = await withHashSlot(() => hashPassword(body.newPassword));
    await Promise.all([
      db.collection(COLLECTIONS.users).updateOne(
        { _id: user._id },
        { $set: { passwordHash: newHash, passwordChangedAt: new Date(nowMs) } },
      ),
      db.collection(COLLECTIONS.sessions).deleteMany({ userId: user._id }),
      db.collection(COLLECTIONS.loginTickets).deleteMany({ userId: user._id }),
      clearAttempt(db, userKey(user.username)),
    ]);

    if (alerts) {
      await alerts.record({
        ip: req.ip,
        type: 'PASSWORD_RESET',
        sid: 'AUTH-password-reset',
        message: 'Đặt lại mật khẩu qua email đã xác minh',
        evidence: { username: user.username },
        action: 'logged',
        mode: modeStore ? modeStore.get() : mode,
      });
    }

    clearSessionCookie(res, config);
    res.status(200).json({
      ok: true,
      message: 'Đặt lại mật khẩu thành công. Mọi phiên đăng nhập cũ đã được đăng xuất.',
    });
  });

  return router;
}

/**
 * Router đăng nhập không cần mật khẩu bằng mã OTP qua email đã xác minh, gắn tại /api/auth/email-login.
 */
function createEmailLoginRouter({ db, config, rateLimits = {}, emailTransport = null, now = Date.now }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const limiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });
  const captcha = createCaptcha({
    secret: config.captchaSecret,
    difficulty: config.captchaDifficulty,
    now,
  });
  const sender = createEmailSender({ config, transport: emailTransport });

  router.use(featureGate(config, 'email'));

  router.post('/request', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      email: emailField,
      captcha: rawField,
    });

    await captcha.verify(db, body.captcha, 'email-login');

    const user = await db.collection(COLLECTIONS.users).findOne({
      email: body.email,
      emailVerified: true,
    });

    const response = {
      ok: true,
      simulated: sender.simulated,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      message: GENERIC_EMAIL_LOGIN_MESSAGE,
    };

    if (!user || isAccountLocked(user)) {
      res.status(200).json(response);
      return;
    }

    const nowMs = now();
    const docId = crypto.randomBytes(16).toString('hex');
    const code = generateOtpCode();
    const codeHash = hashOtp(config.captchaSecret, docId, code);
    const createdAt = new Date(nowMs);
    const expiresAt = new Date(nowMs + OTP_TTL_MS);
    const tokensCol = db.collection(COLLECTIONS.emailTokens);

    await tokensCol.deleteMany({ userId: user._id, purpose: 'login-email' });
    await tokensCol.insertOne({
      _id: docId,
      purpose: 'login-email',
      userId: user._id,
      email: user.email,
      codeHash,
      attempts: 0,
      createdAt,
      expiresAt,
    });

    const expiresMinutes = Math.floor(OTP_TTL_MS / 60_000);
    try {
      await sender.send({
        to: user.email,
        subject: 'Atalier · Mã đăng nhập một lần (OTP)',
        text: `Mã đăng nhập 6 chữ số của bạn trên Atalier là: ${code}\nMã có hiệu lực trong ${expiresMinutes} phút, chỉ dùng một lần và tự hủy sau 5 lần nhập sai.`,
        html: buildLoginOtpEmailHtml({ code, expiresMinutes }),
        idempotencyKey: `login-email/${docId}`,
      });
    } catch (err) {
      await tokensCol.deleteOne({ _id: docId });
      throw err;
    }

    if (sender.simulated) {
      response.previewCode = code;
      response.notice =
        'Chế độ mô phỏng: mã OTP được hiển thị trực tiếp để thử nghiệm, hệ thống không gửi email thật.';
    }

    res.status(200).json(response);
  });

  router.post('/verify', limiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      email: emailField,
      code: otpCodeField,
    });

    const nowMs = now();
    const tokensCol = db.collection(COLLECTIONS.emailTokens);
    const doc = await tokensCol.findOne({ email: body.email, purpose: 'login-email' });
    const expiresMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);

    if (!doc || !Number.isFinite(expiresMs) || expiresMs <= nowMs) {
      if (doc) await tokensCol.deleteOne({ _id: doc._id });
      throw new ApiError(401, 'OTP_INVALID', 'Email hoặc mã đăng nhập không đúng hoặc đã hết hạn.');
    }

    const codeMatches = verifyOtpHash(config.captchaSecret, doc._id, body.code, doc.codeHash);
    if (!codeMatches) {
      const updated = await tokensCol.findOneAndUpdate(
        { _id: doc._id },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      );
      if (updated && updated.attempts >= OTP_MAX_ATTEMPTS) {
        await tokensCol.deleteOne({ _id: doc._id });
        throw new ApiError(
          429,
          'OTP_TOO_MANY_ATTEMPTS',
          'Bạn đã nhập sai mã đăng nhập quá 5 lần. Hãy yêu cầu mã mới.',
        );
      }
      throw new ApiError(401, 'OTP_INVALID', 'Email hoặc mã đăng nhập không đúng hoặc đã hết hạn.');
    }

    const consumed = await tokensCol.findOneAndDelete({ _id: doc._id, purpose: 'login-email' });
    if (!consumed) {
      throw new ApiError(401, 'OTP_INVALID', 'Mã đăng nhập đã được sử dụng hoặc hết hạn.');
    }

    const user = await db.collection(COLLECTIONS.users).findOne({
      _id: consumed.userId,
      email: body.email,
      emailVerified: true,
    });
    if (!user) {
      throw new ApiError(401, 'OTP_INVALID', 'Email hoặc mã đăng nhập không đúng hoặc đã hết hạn.');
    }
    if (isAccountLocked(user)) {
      throw accountLockedError(user);
    }

    if (user.twoFactor?.enabled === true) {
      const ticket = crypto.randomBytes(32).toString('base64url');
      const createdAt = new Date(nowMs);
      const expiresAt = new Date(nowMs + LOGIN_TICKET_TTL_MS);
      await db.collection(COLLECTIONS.loginTickets).insertOne({
        _id: hashToken(ticket),
        userId: user._id,
        method: 'email',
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
      .updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date(nowMs) } });
    const token = await createSession(db, user._id);
    setSessionCookie(res, token, config);
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(user, ownerAddress) });
  });

  return router;
}

module.exports = {
  createMeEmailRouter,
  createPasswordResetRouter,
  createEmailLoginRouter,
};
