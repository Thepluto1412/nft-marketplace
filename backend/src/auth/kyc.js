'use strict';

const { COLLECTIONS } = require('../db');

const KYC_MAX_IMAGE_BYTES = 900 * 1024;
const KYC_MIN_IMAGE_BYTES = 1024;
const KYC_DRAFT_TTL_MS = 30 * 60 * 1000;

const VN_OFFSET_MS = 7 * 3600 * 1000;
const BIRTH_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FULL_NAME_RE = /^\p{L}[\p{L}\p{M} .'-]*$/u;
const FULL_NAME_ERROR = "chỉ gồm chữ cái, khoảng trắng và các dấu . ' -, dài 2 đến 80 ký tự";

/**
 * Kiểm tra tính năng KYC có đang bật trong cấu hình không.
 */
function kycRequired(config) {
  return !(config?.disabledFeatures ?? []).includes('kyc');
}

/**
 * Lấy ngày hiện tại theo múi giờ Việt Nam (UTC+7).
 */
function vnToday(nowMs = Date.now()) {
  const dt = new Date(nowMs + VN_OFFSET_MS);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
  };
}

/**
 * Tính số tuổi tròn (năm) từ ngày sinh YYYY-MM-DD tới ngày hiện tại ở Việt Nam.
 */
function ageOn(birthDate, nowMs = Date.now()) {
  const [by, bm, bd] = String(birthDate).split('-').map(Number);
  const { y, m, d } = vnToday(nowMs);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) {
    age -= 1;
  }
  return age;
}

/**
 * Kiểm tra trường ngày sinh YYYY-MM-DD dùng trong parseJsonBody.
 */
function birthDateField(raw) {
  if (typeof raw !== 'string' || !BIRTH_DATE_RE.test(raw)) {
    throw new Error('phải có dạng YYYY-MM-DD');
  }
  const [by, bm, bd] = raw.split('-').map(Number);
  const check = new Date(Date.UTC(by, bm - 1, bd));
  if (
    check.getUTCFullYear() !== by ||
    check.getUTCMonth() + 1 !== bm ||
    check.getUTCDate() !== bd
  ) {
    throw new Error('ngày không tồn tại');
  }

  const today = vnToday();
  if (
    by > today.y ||
    (by === today.y && (bm > today.m || (bm === today.m && bd > today.d)))
  ) {
    throw new Error('không được sau hôm nay');
  }

  if (ageOn(raw) > 120) {
    throw new Error('ngày sinh không hợp lệ');
  }
  return raw;
}

/**
 * Chuẩn hóa và kiểm tra họ tên dùng trong parseJsonBody.
 */
function fullNameField(raw) {
  if (typeof raw !== 'string') {
    throw new Error(FULL_NAME_ERROR);
  }
  const normalized = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (normalized.length < 2 || normalized.length > 80 || !FULL_NAME_RE.test(normalized)) {
    throw new Error(FULL_NAME_ERROR);
  }
  return normalized;
}

/**
 * Chỉ nhận đúng giá trị boolean true.
 */
function trueField(raw) {
  if (raw !== true) {
    throw new Error('phải là true');
  }
  return true;
}

/**
 * Kiểm tra buffer có phải ảnh JPEG tối thiểu 1 KB (SOI FF D8 FF và EOI FF D9).
 */
function isJpeg(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < KYC_MIN_IMAGE_BYTES) {
    return false;
  }
  return (
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff &&
    buf[buf.length - 2] === 0xff &&
    buf[buf.length - 1] === 0xd9
  );
}

/**
 * Lấy danh sách địa chỉ ví (chữ thường) đã được duyệt KYC.
 */
async function getVerifiedWalletAddresses(db) {
  const docs = await db
    .collection(COLLECTIONS.users)
    .find(
      { kind: 'wallet', 'kyc.status': 'approved' },
      { projection: { _id: 0, address: 1 } },
    )
    .toArray();
  return docs
    .map((d) => (typeof d.address === 'string' ? d.address.trim().toLowerCase() : ''))
    .filter(Boolean);
}

/**
 * Kiểm tra một địa chỉ ví đã được duyệt KYC chưa.
 */
async function isWalletKycVerified(db, address) {
  if (typeof address !== 'string' || !address) return false;
  const doc = await db.collection(COLLECTIONS.users).findOne(
    { kind: 'wallet', address: address.toLowerCase(), 'kyc.status': 'approved' },
    { projection: { _id: 1 } },
  );
  return Boolean(doc);
}

function toIsoOrNull(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const dt = new Date(val);
  return Number.isFinite(dt.getTime()) ? dt.toISOString() : null;
}

/**
 * Chuyển thông tin KYC trong document users sang dạng trả về cho người dùng.
 */
function toKycView(user) {
  return {
    status: user?.kyc?.status ?? 'none',
    submittedAt: toIsoOrNull(user?.kyc?.submittedAt),
    reviewedAt: toIsoOrNull(user?.kyc?.reviewedAt),
    rejectReason: typeof user?.kyc?.rejectReason === 'string' ? user.kyc.rejectReason : null,
  };
}

module.exports = {
  KYC_MAX_IMAGE_BYTES,
  KYC_MIN_IMAGE_BYTES,
  KYC_DRAFT_TTL_MS,
  kycRequired,
  vnToday,
  ageOn,
  birthDateField,
  fullNameField,
  trueField,
  isJpeg,
  getVerifiedWalletAddresses,
  isWalletKycVerified,
  toKycView,
};
