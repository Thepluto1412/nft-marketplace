'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange } = require('../api/validate');
const { cleanText, parseObjectId } = require('../api/fields');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');
const { attachUser, requireUser } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');
const {
  KYC_MAX_IMAGE_BYTES,
  KYC_DRAFT_TTL_MS,
  ageOn,
  birthDateField,
  fullNameField,
  trueField,
  isJpeg,
  toKycView,
} = require('../auth/kyc');

const WALLET_ONLY_MESSAGE =
  'Xác minh KYC chỉ dành cho tài khoản ví, vì giao dịch NFT gắn với ví.';
const KYC_PENDING_MESSAGE = 'Hồ sơ đang chờ duyệt. Rút hồ sơ trước nếu muốn gửi lại.';
const KYC_ALREADY_VERIFIED_MESSAGE = 'Ví này đã được xác minh.';

function assertWalletUser(user) {
  if (!user || user.kind !== 'wallet') {
    throw new ApiError(400, 'KYC_WALLET_ONLY', WALLET_ONLY_MESSAGE);
  }
}

function assertEditableKyc(user) {
  assertWalletUser(user);
  const status = user.kyc?.status;
  if (status === 'pending') {
    throw new ApiError(409, 'KYC_PENDING', KYC_PENDING_MESSAGE);
  }
  if (status === 'approved') {
    throw new ApiError(409, 'KYC_ALREADY_VERIFIED', KYC_ALREADY_VERIFIED_MESSAGE);
  }
}

function isFreshDraft(doc, nowMs = Date.now()) {
  if (!doc || doc.submittedAt) return false;
  const expiresMs =
    doc.expiresAt instanceof Date ? doc.expiresAt.getTime() : Number(doc.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

function toIsoOrNull(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const dt = new Date(val);
  return Number.isFinite(dt.getTime()) ? dt.toISOString() : null;
}

function toAdminKycItem(user, doc = null) {
  const status = user.kyc?.status ?? 'none';
  const isPending = status === 'pending';
  const birthDate = isPending && typeof doc?.birthDate === 'string' ? doc.birthDate : null;
  return {
    userId: user._id.toHexString(),
    address: user.address,
    status,
    submittedAt: toIsoOrNull(user.kyc?.submittedAt),
    reviewedAt: toIsoOrNull(user.kyc?.reviewedAt),
    reviewedBy: typeof user.kyc?.reviewedBy === 'string' ? user.kyc.reviewedBy : null,
    rejectReason: typeof user.kyc?.rejectReason === 'string' ? user.kyc.rejectReason : null,
    fullName: isPending && typeof doc?.fullName === 'string' ? doc.fullName : null,
    birthDate,
    age: birthDate ? ageOn(birthDate) : null,
    hasDocument: Boolean(doc && typeof doc.size === 'number' && doc.size > 0),
  };
}

/**
 * Router KYC của người dùng hiện tại, gắn tại /api/me/kyc.
 */
function createMeKycRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const kycLimiter = createRateLimiter('auth', { db, overrides: rateLimits, mode });

  router.use(featureGate(config, 'kyc'), attachUser({ db }), requireUser);

  router.get('/', async (req, res) => {
    assertWalletUser(req.user);
    const doc = await db.collection(COLLECTIONS.kycDocuments).findOne(
      { _id: req.user._id },
      { projection: { _id: 1, submittedAt: 1, expiresAt: 1 } },
    );
    res.status(200).json({
      kyc: {
        ...toKycView(req.user),
        draftUploaded: isFreshDraft(doc),
      },
    });
  });

  router.put(
    '/document',
    kycLimiter,
    (req, _res, next) => {
      try {
        assertEditableKyc(req.user);
        return next();
      } catch (err) {
        return next(err);
      }
    },
    express.raw({ type: 'image/jpeg', limit: KYC_MAX_IMAGE_BYTES }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body)) {
        throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Ảnh phải gửi dạng image/jpeg.');
      }
      if (!isJpeg(req.body)) {
        throw new ApiError(
          400,
          'KYC_IMAGE_INVALID',
          'Ảnh không hợp lệ. Hãy chọn ảnh JPEG hoặc PNG khác.',
        );
      }

      const now = new Date();
      const sha256 = crypto.createHash('sha256').update(req.body).digest('hex');
      await db.collection(COLLECTIONS.kycDocuments).replaceOne(
        { _id: req.user._id },
        {
          _id: req.user._id,
          image: req.body,
          mime: 'image/jpeg',
          size: req.body.length,
          sha256,
          uploadedAt: now,
          expiresAt: new Date(now.getTime() + KYC_DRAFT_TTL_MS),
        },
        { upsert: true },
      );

      res.status(200).json({ uploaded: true, size: req.body.length });
    },
  );

  router.post('/', kycLimiter, async (req, res) => {
    assertEditableKyc(req.user);

    const body = parseJsonBody(req.body, {
      fullName: fullNameField,
      birthDate: birthDateField,
      confirmAdult: trueField,
      consent: trueField,
    });

    if (ageOn(body.birthDate) < 18) {
      await db.collection(COLLECTIONS.kycDocuments).deleteOne({ _id: req.user._id });
      throw new ApiError(
        400,
        'KYC_UNDERAGE',
        'Bạn chưa đủ 18 tuổi nên không thể xác minh để giao dịch trên Atalier.',
      );
    }

    const now = new Date();
    const draft = await db.collection(COLLECTIONS.kycDocuments).findOne(
      { _id: req.user._id },
      { projection: { _id: 1, submittedAt: 1, expiresAt: 1 } },
    );
    if (!isFreshDraft(draft, now.getTime())) {
      throw new ApiError(
        400,
        'KYC_DOCUMENT_REQUIRED',
        'Hãy tải ảnh giấy tờ trước khi gửi (ảnh đã tải chỉ giữ 30 phút).',
      );
    }

    const updatedUser = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id: req.user._id, 'kyc.status': { $nin: ['pending', 'approved'] } },
      { $set: { kyc: { status: 'pending', submittedAt: now } } },
      { returnDocument: 'after' },
    );
    if (!updatedUser) {
      throw new ApiError(409, 'KYC_PENDING', KYC_PENDING_MESSAGE);
    }

    await db.collection(COLLECTIONS.kycDocuments).updateOne(
      { _id: req.user._id },
      {
        $set: {
          fullName: body.fullName,
          birthDate: body.birthDate,
          submittedAt: now,
        },
        $unset: { expiresAt: '' },
      },
    );

    res.status(200).json({
      kyc: {
        ...toKycView(updatedUser),
        draftUploaded: false,
      },
    });
  });

  router.delete('/', kycLimiter, async (req, res) => {
    assertWalletUser(req.user);
    if (req.user.kyc?.status === 'approved') {
      throw new ApiError(409, 'KYC_ALREADY_VERIFIED', KYC_ALREADY_VERIFIED_MESSAGE);
    }
    if (req.user.kyc?.status === 'pending') {
      await db
        .collection(COLLECTIONS.users)
        .updateOne({ _id: req.user._id, 'kyc.status': 'pending' }, { $unset: { kyc: '' } });
    }
    await db.collection(COLLECTIONS.kycDocuments).deleteOne({ _id: req.user._id });
    res.status(204).end();
  });

  return router;
}

const ADMIN_KYC_QUERY_SPEC = {
  status: oneOf(['pending', 'approved', 'rejected']),
  page: intInRange(1, 10000),
  limit: intInRange(1, 50),
};

/**
 * Router duyệt KYC dành cho quản trị viên, gắn tại /api/admin/kyc.
 */
function createAdminKycRouter({ db, config, audit = null }) {
  const router = express.Router();

  router.use(featureGate(config, 'kyc'), attachUser({ db }), requireAdmin({ db }));

  router.get('/', async (req, res) => {
    const q = parseQuery(req.query, ADMIN_KYC_QUERY_SPEC);
    const status = q.status ?? 'pending';
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const skip = (page - 1) * limit;
    const sort = status === 'pending' ? { 'kyc.submittedAt': 1, _id: 1 } : { 'kyc.reviewedAt': -1, _id: -1 };
    const filter = { kind: 'wallet', 'kyc.status': status };

    const usersCol = db.collection(COLLECTIONS.users);
    const [users, total] = await Promise.all([
      usersCol
        .find(filter, { projection: { address: 1, kyc: 1 } })
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .toArray(),
      usersCol.countDocuments(filter),
    ]);

    const docMap = new Map();
    if (status === 'pending' && users.length > 0) {
      const ids = users.map((u) => u._id);
      const docs = await db
        .collection(COLLECTIONS.kycDocuments)
        .find(
          { _id: { $in: ids } },
          { projection: { fullName: 1, birthDate: 1, size: 1 } },
        )
        .toArray();
      for (const doc of docs) {
        docMap.set(doc._id.toHexString(), doc);
      }
    }

    const items = users.map((u) => toAdminKycItem(u, docMap.get(u._id.toHexString()) ?? null));
    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.status(200).json({ items, page, limit, total, totalPages });
  });

  router.get('/:userId/document', async (req, res) => {
    const _id = parseObjectId(req.params.userId);
    const [user, doc] = await Promise.all([
      db
        .collection(COLLECTIONS.users)
        .findOne({ _id, kind: 'wallet' }, { projection: { address: 1, kyc: 1 } }),
      db
        .collection(COLLECTIONS.kycDocuments)
        .findOne({ _id }, { projection: { image: 1 } }),
    ]);

    if (!user || user.kyc?.status !== 'pending' || !doc || !doc.image) {
      throw new ApiError(404, 'KYC_DOCUMENT_NOT_FOUND', 'Không có ảnh giấy tờ cho hồ sơ này.');
    }

    const buf = Buffer.isBuffer(doc.image)
      ? doc.image
      : Buffer.from(doc.image.buffer, doc.image.byteOffset ?? 0, doc.image.length());
    const userId = _id.toHexString();
    const address = user.address;

    audit?.log(req, 'kyc.view', `Xem ảnh giấy tờ KYC của ví ${address}`, { userId, address });

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'inline; filename="kyc.jpg"');
    res.status(200).send(buf);
  });

  router.post('/:userId/approve', async (req, res) => {
    const _id = parseObjectId(req.params.userId);
    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id, kind: 'wallet' }, { projection: { address: 1, kyc: 1 } });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }
    if (user.kyc?.status !== 'pending') {
      throw new ApiError(409, 'KYC_NOT_PENDING', 'Hồ sơ này không ở trạng thái chờ duyệt.');
    }

    const doc = await db
      .collection(COLLECTIONS.kycDocuments)
      .findOne({ _id }, { projection: { birthDate: 1 } });
    if (typeof doc?.birthDate !== 'string' || ageOn(doc.birthDate) < 18) {
      throw new ApiError(
        409,
        'KYC_UNDERAGE',
        'Hồ sơ không chứng minh được người gửi đủ 18 tuổi.',
      );
    }

    const now = new Date();
    const updated = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id, 'kyc.status': 'pending' },
      {
        $set: {
          'kyc.status': 'approved',
          'kyc.reviewedAt': now,
          'kyc.reviewedBy': req.user.address,
        },
        $unset: { 'kyc.rejectReason': '' },
      },
      { returnDocument: 'after', projection: { address: 1, kyc: 1 } },
    );
    if (!updated) {
      throw new ApiError(409, 'KYC_NOT_PENDING', 'Hồ sơ này không ở trạng thái chờ duyệt.');
    }

    await db.collection(COLLECTIONS.kycDocuments).deleteOne({ _id });

    const userId = _id.toHexString();
    const address = updated.address;
    const self = address === req.user.address;
    audit?.log(
      req,
      'kyc.approve',
      `Duyệt KYC cho ví ${address}${self ? ' (tự duyệt)' : ''}`,
      { userId, address, self },
    );

    res.status(200).json({ item: toAdminKycItem(updated, null) });
  });

  router.post('/:userId/reject', async (req, res) => {
    const _id = parseObjectId(req.params.userId);
    const body = parseJsonBody(req.body, {
      reason: cleanText({ min: 3, max: 200 }),
    });

    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id, kind: 'wallet' }, { projection: { address: 1, kyc: 1 } });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }

    const status = user.kyc?.status;
    if (status !== 'pending' && status !== 'approved') {
      throw new ApiError(409, 'KYC_NOT_REVIEWABLE', 'Hồ sơ này không ở trạng thái duyệt được.');
    }

    const wasApproved = status === 'approved';
    const now = new Date();
    const updated = await db.collection(COLLECTIONS.users).findOneAndUpdate(
      { _id, 'kyc.status': status },
      {
        $set: {
          'kyc.status': 'rejected',
          'kyc.reviewedAt': now,
          'kyc.reviewedBy': req.user.address,
          'kyc.rejectReason': body.reason,
        },
      },
      { returnDocument: 'after', projection: { address: 1, kyc: 1 } },
    );
    if (!updated) {
      throw new ApiError(409, 'KYC_NOT_REVIEWABLE', 'Hồ sơ này không ở trạng thái duyệt được.');
    }

    await db.collection(COLLECTIONS.kycDocuments).deleteOne({ _id });

    const userId = _id.toHexString();
    const address = updated.address;
    if (wasApproved) {
      audit?.log(
        req,
        'kyc.revoke',
        `Thu hồi KYC của ví ${address}. Lý do: ${body.reason}`,
        { userId, address, reason: body.reason },
      );
    } else {
      audit?.log(
        req,
        'kyc.reject',
        `Từ chối KYC của ví ${address}. Lý do: ${body.reason}`,
        { userId, address, reason: body.reason },
      );
    }

    res.status(200).json({ item: toAdminKycItem(updated, null) });
  });

  return router;
}

module.exports = {
  createMeKycRouter,
  createAdminKycRouter,
};
