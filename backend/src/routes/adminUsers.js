'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError, validationError } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange, text } = require('../api/validate');
const { cleanText, parseObjectId } = require('../api/fields');
const { attachUser, getOwnerAddress } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');
const { confirmField, deleteUserData } = require('../auth/deleteUser');

const LIST_QUERY_SPEC = {
  q: text(64),
  status: oneOf(['all', 'active', 'locked']),
  kind: oneOf(['password', 'wallet', 'oauth']),
  page: intInRange(1, 10000),
  limit: intInRange(1, 50),
};

const USER_PROJECTION = {
  kind: 1,
  username: 1,
  address: 1,
  displayName: 1,
  emailVerified: 1,
  createdAt: 1,
  lastLoginAt: 1,
  'twoFactor.enabled': 1,
  adminLock: 1,
};

function isAdminUser(user, ownerAddress) {
  return (
    user.kind === 'wallet' &&
    Boolean(ownerAddress) &&
    user.address === String(ownerAddress).toLowerCase()
  );
}

function userLabel(user) {
  return user.kind === 'wallet' ? user.address : user.username;
}

function toIsoString(val) {
  return val instanceof Date ? val.toISOString() : String(val);
}

/**
 * Chuyển document users sang dạng AdminUser (không trả adminLock.by hay trường bí mật).
 */
function toAdminUser(user, ownerAddress) {
  return {
    id: user._id.toHexString(),
    kind: user.kind,
    username: user.kind === 'wallet' ? null : (user.username ?? null),
    address: user.kind === 'wallet' ? user.address ?? null : null,
    displayName: user.displayName ?? null,
    kycLevel1Verified: user.emailVerified === true,
    createdAt: toIsoString(user.createdAt),
    lastLoginAt: user.lastLoginAt ? toIsoString(user.lastLoginAt) : null,
    twoFactorEnabled: user.twoFactor?.enabled === true,
    isAdmin: isAdminUser(user, ownerAddress),
    locked: user.adminLock
      ? {
          at: toIsoString(user.adminLock.at),
          reason: user.adminLock.reason ?? '',
        }
      : null,
  };
}

/**
 * Router quản lý người dùng dành cho quản trị viên, gắn tại /api/admin/users.
 */
function createAdminUsersRouter({ db, audit = null }) {
  const router = express.Router();
  router.use(attachUser({ db }), requireAdmin({ db }));

  router.get('/', async (req, res) => {
    const q = parseQuery(req.query, LIST_QUERY_SPEC);
    const status = q.status ?? 'all';
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const skip = (page - 1) * limit;

    const filter = {};
    if (status === 'active') {
      filter.adminLock = { $exists: false };
    } else if (status === 'locked') {
      filter.adminLock = { $exists: true };
    }
    if (q.kind) {
      filter.kind = q.kind;
    }

    const search = q.q ? q.q.trim() : '';
    if (search) {
      const esc = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { username: { $regex: esc, $options: 'i' } },
        { address: { $regex: esc.toLowerCase() } },
      ];
    }

    const usersCol = db.collection(COLLECTIONS.users);
    const [docs, total, allCount, activeCount, lockedCount, ownerAddress] = await Promise.all([
      usersCol
        .find(filter, { projection: USER_PROJECTION })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      usersCol.countDocuments(filter),
      usersCol.countDocuments({}),
      usersCol.countDocuments({ adminLock: { $exists: false } }),
      usersCol.countDocuments({ adminLock: { $exists: true } }),
      getOwnerAddress(db),
    ]);

    res.status(200).json({
      items: docs.map((doc) => toAdminUser(doc, ownerAddress)),
      total,
      page,
      limit,
      counts: {
        all: allCount,
        active: activeCount,
        locked: lockedCount,
      },
    });
  });

  router.post('/:id/lock', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const body = parseJsonBody(req.body, {
      reason: cleanText({ min: 3, max: 200 }),
    });

    const usersCol = db.collection(COLLECTIONS.users);
    const [existing, ownerAddress] = await Promise.all([
      usersCol.findOne({ _id }, { projection: USER_PROJECTION }),
      getOwnerAddress(db),
    ]);
    if (!existing) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }
    if (isAdminUser(existing, ownerAddress)) {
      throw new ApiError(
        400,
        'CANNOT_MODIFY_ADMIN',
        'Không thể khóa hoặc xóa tài khoản quản trị viên',
      );
    }

    const updated = await usersCol.findOneAndUpdate(
      { _id, adminLock: { $exists: false } },
      {
        $set: {
          adminLock: {
            at: new Date(),
            reason: body.reason,
            by: req.user.address ?? null,
          },
        },
      },
      { returnDocument: 'after', projection: USER_PROJECTION },
    );
    if (!updated) {
      throw new ApiError(409, 'ALREADY_LOCKED', 'Tài khoản này đang bị khóa');
    }

    await Promise.all([
      db.collection(COLLECTIONS.sessions).deleteMany({ userId: _id }),
      db.collection(COLLECTIONS.loginTickets).deleteMany({ userId: _id }),
    ]);

    const id = _id.toHexString();
    audit?.log(req, 'user.lock', `Khóa tài khoản ${userLabel(updated)}. Lý do: ${body.reason}`, {
      userId: id,
      kind: updated.kind,
      reason: body.reason,
    });

    res.status(200).json({ user: toAdminUser(updated, ownerAddress) });
  });

  router.post('/:id/unlock', async (req, res) => {
    const _id = parseObjectId(req.params.id);

    const usersCol = db.collection(COLLECTIONS.users);
    const [existing, ownerAddress] = await Promise.all([
      usersCol.findOne({ _id }, { projection: USER_PROJECTION }),
      getOwnerAddress(db),
    ]);
    if (!existing) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }

    const updated = await usersCol.findOneAndUpdate(
      { _id, adminLock: { $exists: true } },
      { $unset: { adminLock: '' } },
      { returnDocument: 'after', projection: USER_PROJECTION },
    );
    if (!updated) {
      throw new ApiError(409, 'NOT_LOCKED', 'Tài khoản này không bị khóa');
    }

    const id = _id.toHexString();
    audit?.log(req, 'user.unlock', `Mở khóa tài khoản ${userLabel(updated)}`, {
      userId: id,
      kind: updated.kind,
    });

    res.status(200).json({ user: toAdminUser(updated, ownerAddress) });
  });

  router.delete('/:id', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const body = parseJsonBody(req.body, {
      confirm: confirmField,
    });

    const usersCol = db.collection(COLLECTIONS.users);
    const [user, ownerAddress] = await Promise.all([
      usersCol.findOne({ _id }, { projection: USER_PROJECTION }),
      getOwnerAddress(db),
    ]);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }
    if (isAdminUser(user, ownerAddress)) {
      throw new ApiError(
        400,
        'CANNOT_MODIFY_ADMIN',
        'Không thể khóa hoặc xóa tài khoản quản trị viên',
      );
    }

    const expected = user.kind === 'wallet' ? user.address : user.username;
    if (!expected || body.confirm !== expected.toLowerCase()) {
      throw validationError([
        {
          field: 'confirm',
          message: 'phải nhập đúng tên đăng nhập hoặc địa chỉ ví của tài khoản',
        },
      ]);
    }

    await deleteUserData(db, user);

    const id = _id.toHexString();
    audit?.log(req, 'user.delete', `Xóa tài khoản ${userLabel(user)}`, {
      userId: id,
      kind: user.kind,
    });

    res.status(204).end();
  });

  return router;
}

module.exports = createAdminUsersRouter;
