'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { validationError } = require('../api/errors');
const { parseJsonBody } = require('../api/validate');
const {
  attachUser,
  requireUser,
  clearSessionCookie,
  getOwnerAddress,
  toPublicUser,
} = require('../auth/sessions');
const { userKey } = require('../auth/attempts');

function confirmField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải nhập đúng tên đăng nhập hoặc địa chỉ ví của tài khoản');
  }
  const trimmed = raw.trim();
  if (trimmed.length > 64) {
    throw new Error('không được vượt quá 64 ký tự');
  }
  return trimmed.toLowerCase();
}

/**
 * Router thông tin và xóa tài khoản hiện tại gắn tại /api/me.
 */
function createMeRouter({ db, config }) {
  const router = express.Router();
  router.use(attachUser({ db }), requireUser);

  router.get('/', async (req, res) => {
    const ownerAddress = await getOwnerAddress(db);
    res.status(200).json({ user: toPublicUser(req.user, ownerAddress) });
  });

  router.delete('/', async (req, res) => {
    const body = parseJsonBody(req.body, {
      confirm: confirmField,
    });

    const expected = req.user.kind === 'password' ? req.user.username : req.user.address;
    if (!expected || body.confirm !== expected.toLowerCase()) {
      throw validationError([
        {
          field: 'confirm',
          message: 'phải nhập đúng tên đăng nhập hoặc địa chỉ ví của tài khoản',
        },
      ]);
    }

    const deletes = [
      db.collection(COLLECTIONS.users).deleteOne({ _id: req.user._id }),
      db.collection(COLLECTIONS.sessions).deleteMany({ userId: req.user._id }),
      db.collection(COLLECTIONS.tickets).deleteMany({ userId: req.user._id }),
      db.collection(COLLECTIONS.reports).deleteMany({ userId: req.user._id }),
    ];
    if (req.user.kind === 'password' && req.user.username) {
      deletes.push(
        db.collection(COLLECTIONS.loginAttempts).deleteOne({ _id: userKey(req.user.username) }),
      );
    }
    await Promise.all(deletes);

    clearSessionCookie(res, config);
    res.status(204).end();
  });

  return router;
}

module.exports = createMeRouter;
