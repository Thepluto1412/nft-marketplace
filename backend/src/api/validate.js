'use strict';

const { validationError } = require('./errors');

const FORBIDDEN_KEY_RE = /[$.[\]]/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Kiểm tra và chuẩn hóa query string theo spec { tenThamSo: hamKiemTra }.
 * Gom toàn bộ lỗi rồi ném một ApiError(400, 'VALIDATION_ERROR', ...) duy nhất.
 */
function parseQuery(query, spec) {
  const out = {};
  const details = [];

  for (const [rawKey, rawVal] of Object.entries(query || {})) {
    const field = String(rawKey).slice(0, 50);

    if (FORBIDDEN_KEY_RE.test(rawKey)) {
      details.push({ field, message: 'tên tham số không được chứa $ . [ ]' });
      continue;
    }
    if (!Object.hasOwn(spec, rawKey)) {
      details.push({ field, message: 'tham số không được hỗ trợ' });
      continue;
    }
    if (typeof rawVal !== 'string') {
      details.push({ field, message: 'chỉ được truyền một lần' });
      continue;
    }

    const trimmed = rawVal.trim();
    if (trimmed === '') continue;

    try {
      out[rawKey] = spec[rawKey](trimmed);
    } catch (err) {
      details.push({ field, message: err.message });
    }
  }

  if (details.length > 0) {
    throw validationError(details);
  }
  return out;
}

function intInRange(min, max) {
  const rangeMsg =
    max === Number.MAX_SAFE_INTEGER
      ? `phải là số nguyên lớn hơn hoặc bằng ${min}`
      : `phải là số nguyên từ ${min} đến ${max}`;

  return (raw) => {
    if (!/^-?\d+$/.test(raw)) {
      throw new Error(rangeMsg);
    }
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < min || n > max) {
      throw new Error(rangeMsg);
    }
    return n;
  };
}

function uintString() {
  return (raw) => {
    if (!/^\d+$/.test(raw) || raw.length > 78) {
      throw new Error('phải là chuỗi số nguyên không âm (tối đa 78 chữ số)');
    }
    return BigInt(raw);
  };
}

function address() {
  return (raw) => {
    if (!ADDRESS_RE.test(raw)) {
      throw new Error('phải là địa chỉ ví hợp lệ (0x và 40 ký tự hex)');
    }
    return raw.toLowerCase();
  };
}

function oneOf(allowed) {
  return (raw) => {
    if (!allowed.includes(raw)) {
      throw new Error(`phải là một trong: ${allowed.join(', ')}`);
    }
    return raw;
  };
}

function text(maxLen) {
  return (raw) => {
    if (raw.length > maxLen) {
      throw new Error(`không được vượt quá ${maxLen} ký tự`);
    }
    return raw;
  };
}

function parseTokenId(raw) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw validationError([{ field: 'tokenId', message: 'phải là số nguyên không âm' }]);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) {
    throw validationError([{ field: 'tokenId', message: 'tokenId vượt quá giới hạn an toàn' }]);
  }
  return n;
}

function parseAddressParam(raw) {
  if (typeof raw !== 'string' || !ADDRESS_RE.test(raw)) {
    throw validationError([
      { field: 'address', message: 'phải là địa chỉ ví hợp lệ (0x và 40 ký tự hex)' },
    ]);
  }
  return raw.toLowerCase();
}

module.exports = {
  parseQuery,
  intInRange,
  uintString,
  address,
  oneOf,
  text,
  parseTokenId,
  parseAddressParam,
};
