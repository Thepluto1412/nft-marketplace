'use strict';

const { ObjectId } = require('mongodb');
const { validationError } = require('./errors');

// Ký tự điều khiển (trừ tab \t và xuống dòng \n/\r) và ký tự đổi chiều chữ (bidi).
const FORBIDDEN_TEXT_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

/**
 * Chuẩn hóa và kiểm tra trường chữ dùng cho parseJsonBody.
 */
function cleanText({ min = 0, max, multiline = false, optional = false }) {
  return (raw) => {
    if (raw === undefined || raw === null) {
      if (optional) return undefined;
      throw new Error('bắt buộc');
    }
    if (typeof raw !== 'string') {
      throw new Error('phải là chuỗi');
    }

    let s = raw.normalize('NFC').replace(/\r\n?/g, '\n');
    if (FORBIDDEN_TEXT_RE.test(s)) {
      throw new Error('chứa ký tự điều khiển hoặc ký tự đổi chiều chữ không được phép');
    }

    s = s.trim();
    if (!multiline && s.includes('\n')) {
      throw new Error('không được xuống dòng');
    }
    if (s === '' && optional) {
      return undefined;
    }
    if (s.length < min) {
      throw new Error(`cần ít nhất ${min} ký tự`);
    }
    if (s.length > max) {
      throw new Error(`tối đa ${max} ký tự`);
    }
    return s;
  };
}

/**
 * Kiểm tra giá trị chuỗi nằm trong danh sách cho phép (dùng cho parseJsonBody).
 */
function jsonOneOf(allowed) {
  return (raw) => {
    if (raw === undefined) {
      throw new Error('bắt buộc');
    }
    if (typeof raw !== 'string' || !allowed.includes(raw)) {
      throw new Error(`phải là một trong: ${allowed.join(', ')}`);
    }
    return raw;
  };
}

/**
 * Kiểm tra tokenId là số nguyên JSON không âm an toàn.
 */
function jsonTokenId(raw) {
  if (raw === undefined) {
    throw new Error('bắt buộc');
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) {
    throw new Error('phải là số nguyên không âm');
  }
  return raw;
}

/**
 * Kiểm tra và chuyển tham số :id thành ObjectId.
 */
function parseObjectId(raw) {
  if (typeof raw === 'string' && OBJECT_ID_RE.test(raw)) {
    return new ObjectId(raw.toLowerCase());
  }
  throw validationError([{ field: 'id', message: 'phải là mã 24 ký tự hex' }]);
}

module.exports = {
  FORBIDDEN_TEXT_RE,
  cleanText,
  jsonOneOf,
  jsonTokenId,
  parseObjectId,
};
