'use strict';

const express = require('express');
const { verifyMessage } = require('ethers');
const { COLLECTIONS } = require('../db');
const { ApiError, validationError } = require('../api/errors');
const { parseJsonBody } = require('../api/validate');
const { createRateLimiter } = require('../security/rateLimit');
const { verifyPassword, withHashSlot } = require('../auth/password');
const {
  attachUser,
  requireUser,
  clearSessionCookie,
  getOwnerAddress,
  toPublicUser,
} = require('../auth/sessions');
const { confirmField, deleteUserData } = require('../auth/deleteUser');
const {
  base32Encode,
  generateSecret,
  verifyTotp,
  otpauthUrl,
  normalizeRecoveryCode,
  hashRecoveryCode,
  generateRecoveryCodes,
} = require('../auth/totp');
const {
  TWOFA_LOCK_AFTER,
  encryptSecret,
  decryptSecret,
  resolveTwoFactorKey,
  getRecentTwoFaFailures,
  getTwoFaLockRetryAfterSec,
  recordTwoFaFailure,
} = require('../auth/twoFactorCrypto');
const { qrMatrix } = require('../auth/qr');
const {
  newNonce,
  buildDisableTwoFactorMessage,
  siweNonceField,
  siweSignatureField,
} = require('../auth/siwe');

const SETUP_TTL_MS = 10 * 60 * 1000;
const DISABLE_CHALLENGE_TTL_MS = 5 * 60 * 1000;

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

function currentPasswordField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  if (raw.length < 1 || raw.length > 1024) {
    throw new Error('phải dài từ 1 đến 1024 ký tự');
  }
  return raw;
}

function verifyUserTwoFactorCode(user, code, config, nowMs) {
  if (/^\d{6}$/.test(code)) {
    const encKey = resolveTwoFactorKey(config);
    const secretBuf = decryptSecret(encKey, user.twoFactor.secretEnc, user._id.toHexString());
    const lastUsedStep =
      typeof user.twoFactor.lastUsedStep === 'number' ? user.twoFactor.lastUsedStep : -1;
    const check = verifyTotp(secretBuf, code, { now: nowMs, window: 1, lastUsedStep });
    return check.ok;
  }
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length > 0) {
    const codeHash = hashRecoveryCode(normalized);
    const hashes = Array.isArray(user.twoFactor.recoveryHashes)
      ? user.twoFactor.recoveryHashes
      : [];
    return hashes.includes(codeHash);
  }
  return false;
}

/**
 * Router thông tin, xác thực hai lớp và xóa tài khoản hiện tại gắn tại /api/me.
 */
function createMeRouter({ db, config, rateLimits = {}, notifier = null }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const twoFaLimiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });

  router.use(attachUser({ db }), requireUser);

  router.get('/', async (req, res) => {
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(req.user, ownerAddress, req.sessionMethod) });
  });

  router.delete('/', async (req, res) => {
    const body = parseJsonBody(req.body, {
      confirm: confirmField,
    });

    const expected = req.user.kind === 'wallet' ? req.user.address : req.user.username;
    if (!expected || body.confirm !== expected.toLowerCase()) {
      throw validationError([
        {
          field: 'confirm',
          message: 'phải nhập đúng tên đăng nhập hoặc địa chỉ ví của tài khoản',
        },
      ]);
    }

    await deleteUserData(db, req.user);

    clearSessionCookie(res, config);
    res.status(204).end();
  });

  router.post('/2fa/setup', twoFaLimiter, async (req, res) => {
    if (req.user.twoFactor?.enabled === true) {
      throw new ApiError(409, 'TWOFA_ALREADY_ENABLED', 'Xác thực hai lớp đang bật.');
    }

    const secretBuf = generateSecret();
    const secretB32 = base32Encode(secretBuf);
    const encKey = resolveTwoFactorKey(config);
    const pendingEnc = encryptSecret(encKey, secretBuf, req.user._id.toHexString());
    const pendingAt = new Date();

    await db.collection(COLLECTIONS.users).updateOne(
      { _id: req.user._id },
      { $set: { 'twoFactor.pendingEnc': pendingEnc, 'twoFactor.pendingAt': pendingAt } },
    );

    const accountLabel =
      req.user.kind === 'wallet'
        ? `${req.user.address.slice(0, 6)}...${req.user.address.slice(-4)}`
        : req.user.username;
    const url = otpauthUrl({ account: accountLabel, secretB32 });
    const qr = qrMatrix(url);

    res.status(200).json({
      secret: secretB32,
      otpauthUrl: url,
      qr,
    });
  });

  router.post('/2fa/enable', twoFaLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      code: twoFactorCodeField,
    });

    if (req.user.twoFactor?.enabled === true) {
      throw new ApiError(409, 'TWOFA_ALREADY_ENABLED', 'Xác thực hai lớp đang bật.');
    }

    const pendingEnc = req.user.twoFactor?.pendingEnc;
    const pendingAt = req.user.twoFactor?.pendingAt;
    const pendingAtMs = pendingAt instanceof Date ? pendingAt.getTime() : Number(pendingAt);
    const nowMs = Date.now();

    if (!pendingEnc || !Number.isFinite(pendingAtMs) || nowMs - pendingAtMs > SETUP_TTL_MS) {
      throw new ApiError(
        400,
        'TWOFA_NO_PENDING',
        'Phiên thiết lập đã hết hạn. Hãy bắt đầu lại.',
      );
    }

    const encKey = resolveTwoFactorKey(config);
    const secretBuf = decryptSecret(encKey, pendingEnc, req.user._id.toHexString());
    const check = verifyTotp(secretBuf, body.code, { now: nowMs, window: 1, lastUsedStep: -1 });
    if (!check.ok) {
      throw new ApiError(401, 'TWOFA_INVALID', 'Mã xác thực không đúng hoặc đã hết hạn.');
    }

    const { codes, hashes } = generateRecoveryCodes(8);
    const updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id: req.user._id, 'twoFactor.enabled': { $ne: true } },
      {
        $set: {
          'twoFactor.enabled': true,
          'twoFactor.secretEnc': pendingEnc,
          'twoFactor.enabledAt': new Date(nowMs),
          'twoFactor.lastUsedStep': check.step,
          'twoFactor.recoveryHashes': hashes,
        },
        $unset: {
          'twoFactor.pendingEnc': '',
          'twoFactor.pendingAt': '',
        },
      },
      { returnDocument: 'after' },
    );

    if (!updatedUser) {
      throw new ApiError(409, 'TWOFA_ALREADY_ENABLED', 'Xác thực hai lớp đang bật.');
    }

    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({
      user: toPublicUser(updatedUser, ownerAddress, req.sessionMethod),
      recoveryCodes: codes,
    });
  });

  router.post('/2fa/disable/challenge', twoFaLimiter, async (req, res) => {
    if (req.user.kind !== 'wallet') {
      throw new ApiError(
        400,
        'WALLET_ACCOUNT_REQUIRED',
        'Chỉ tài khoản ví mới ký xác nhận bằng ví.',
      );
    }
    if (req.user.twoFactor?.enabled !== true) {
      throw new ApiError(400, 'TWOFA_NOT_ENABLED', 'Xác thực hai lớp đang tắt.');
    }

    const nonce = newNonce();
    const issuedAt = new Date();
    const expirationTime = new Date(issuedAt.getTime() + DISABLE_CHALLENGE_TTL_MS);
    const domain = new URL(config.publicOrigin ?? 'http://localhost:5173').host;
    const message = buildDisableTwoFactorMessage({
      domain,
      address: req.user.address,
      nonce,
      issuedAt,
      expirationTime,
    });

    await db.collection(COLLECTIONS.siweNonces).insertOne({
      _id: nonce,
      purpose: 'disable-2fa',
      userId: req.user._id,
      address: req.user.address,
      message,
      createdAt: issuedAt,
      expiresAt: expirationTime,
    });

    res.status(200).json({
      nonce,
      message,
      expiresAt: expirationTime.toISOString(),
    });
  });

  router.post('/2fa/disable', twoFaLimiter, async (req, res) => {
    const body =
      req.user.kind === 'wallet'
        ? parseJsonBody(req.body, {
            nonce: siweNonceField,
            signature: siweSignatureField,
            code: twoFactorCodeField,
          })
        : req.user.kind === 'oauth'
          ? parseJsonBody(req.body, {
              code: twoFactorCodeField,
            })
          : parseJsonBody(req.body, {
              password: currentPasswordField,
              code: twoFactorCodeField,
            });

    if (req.user.twoFactor?.enabled !== true) {
      throw new ApiError(400, 'TWOFA_NOT_ENABLED', 'Xác thực hai lớp đang tắt.');
    }

    const nowMs = Date.now();
    const recentFailures = getRecentTwoFaFailures(req.user, nowMs);
    if (recentFailures.length >= TWOFA_LOCK_AFTER) {
      res.setHeader('Retry-After', String(getTwoFaLockRetryAfterSec(recentFailures, nowMs)));
      throw new ApiError(
        429,
        'TWOFA_LOCKED',
        'Nhập sai mã quá nhiều lần. Thử lại sau 15 phút.',
      );
    }

    if (req.user.kind === 'wallet') {
      const doc = await db.collection(COLLECTIONS.siweNonces).findOneAndDelete({
        _id: body.nonce,
        purpose: 'disable-2fa',
        userId: req.user._id,
      });
      const expiresMs =
        doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc?.expiresAt);
      let recoveredLower = null;
      if (doc && Number.isFinite(expiresMs) && expiresMs > nowMs) {
        try {
          recoveredLower = verifyMessage(doc.message, body.signature).toLowerCase();
        } catch {
          recoveredLower = null;
        }
      }
      if (!doc || !Number.isFinite(expiresMs) || expiresMs <= nowMs || recoveredLower !== req.user.address) {
        await recordTwoFaFailure(db, config, req, req.user, nowMs, { emitCodeAlert: false, notifier });
        throw new ApiError(
          401,
          'SIGNATURE_INVALID',
          'Chữ ký xác nhận không hợp lệ hoặc đã hết hạn. Hãy thử lại.',
        );
      }
    } else if (req.user.kind === 'password') {
      const passOk = await withHashSlot(() => verifyPassword(body.password, req.user.passwordHash));
      if (!passOk) {
        await recordTwoFaFailure(db, config, req, req.user, nowMs, { emitCodeAlert: false, notifier });
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Mật khẩu không đúng.');
      }
    }

    const codeOk = verifyUserTwoFactorCode(req.user, body.code, config, nowMs);
    if (!codeOk) {
      await recordTwoFaFailure(db, config, req, req.user, nowMs, { notifier });
      throw new ApiError(401, 'TWOFA_INVALID', 'Mã xác thực không đúng hoặc đã hết hạn.');
    }

    const updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id: req.user._id, 'twoFactor.enabled': true },
      { $unset: { twoFactor: '' } },
      { returnDocument: 'after' },
    );
    if (!updatedUser) {
      throw new ApiError(400, 'TWOFA_NOT_ENABLED', 'Xác thực hai lớp đang tắt.');
    }

    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(updatedUser, ownerAddress, req.sessionMethod) });
  });

  return router;
}

module.exports = createMeRouter;
