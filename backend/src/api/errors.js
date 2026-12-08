'use strict';

/**
 * Lỗi API có cấu trúc để trả về JSON chuẩn cho client.
 */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

function validationError(details) {
  return new ApiError(400, 'VALIDATION_ERROR', 'Tham số không hợp lệ', details);
}

function nftNotFound() {
  return new ApiError(404, 'NFT_NOT_FOUND', 'Không tìm thấy NFT');
}

module.exports = { ApiError, validationError, nftNotFound };
