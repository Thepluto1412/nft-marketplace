'use strict';

const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');

/**
 * Kiểm tra tài khoản có đang bị quản trị viên khóa không.
 */
function isAccountLocked(user) {
  return Boolean(user && user.adminLock);
}

/**
 * Tạo lỗi 403 ACCOUNT_LOCKED kèm lý do khóa nếu có.
 */
function accountLockedError(user) {
  const reason =
    typeof user?.adminLock?.reason === 'string' ? user.adminLock.reason.trim() : '';
  const message = reason
    ? `Tài khoản này đã bị quản trị viên khóa. Lý do: ${reason}`
    : 'Tài khoản này đã bị quản trị viên khóa.';
  return new ApiError(403, 'ACCOUNT_LOCKED', message);
}

/**
 * Lấy danh sách địa chỉ ví (chữ thường) của các tài khoản ví đang bị khóa.
 */
async function getLockedWalletAddresses(db) {
  const docs = await db
    .collection(COLLECTIONS.users)
    .find(
      { kind: 'wallet', adminLock: { $exists: true } },
      { projection: { _id: 0, address: 1 } },
    )
    .toArray();
  return docs
    .map((d) => (typeof d.address === 'string' ? d.address.trim().toLowerCase() : ''))
    .filter(Boolean);
}

/**
 * Kiểm tra một địa chỉ ví có đang bị quản trị viên khóa không.
 */
async function isWalletLocked(db, address) {
  if (typeof address !== 'string' || !address) return false;
  const doc = await db.collection(COLLECTIONS.users).findOne(
    { kind: 'wallet', address: address.toLowerCase(), adminLock: { $exists: true } },
    { projection: { _id: 1 } },
  );
  return Boolean(doc);
}

module.exports = {
  isAccountLocked,
  accountLockedError,
  getLockedWalletAddresses,
  isWalletLocked,
};
