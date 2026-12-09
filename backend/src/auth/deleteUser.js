'use strict';

const { COLLECTIONS } = require('../db');
const { userKey } = require('./attempts');

/**
 * Kiểm tra trường confirm khi xóa tài khoản (dùng chung cho /api/me và /api/admin/users).
 */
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
 * Xóa tài khoản cùng toàn bộ phiên, vé đăng nhập, yêu cầu hỗ trợ, báo cáo và bộ đếm sai mật khẩu.
 */
async function deleteUserData(db, user) {
  const deletes = [
    db.collection(COLLECTIONS.users).deleteOne({ _id: user._id }),
    db.collection(COLLECTIONS.sessions).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.loginTickets).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.tickets).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.reports).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.kycDocuments).deleteOne({ _id: user._id }),
    db.collection(COLLECTIONS.emailTokens).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.oauthStates).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.fiatOrders).deleteMany({ userId: user._id }),
    db.collection(COLLECTIONS.vndOrders).deleteMany({ userId: user._id }),
  ];
  if (user.kind === 'password' && user.username) {
    deletes.push(
      db.collection(COLLECTIONS.loginAttempts).deleteOne({ _id: userKey(user.username) }),
    );
  }
  await Promise.all(deletes);
}

module.exports = {
  confirmField,
  deleteUserData,
};
