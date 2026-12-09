'use strict';

const { ApiError } = require('../api/errors');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Middleware kiểm tra header Origin cho các phương thức thay đổi trạng thái nhằm chặn CSRF.
 */
function createOriginCheck(config) {
  const expectedOrigin = config?.publicOrigin ?? 'http://localhost:5173';

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }
    if (req.get('origin') !== expectedOrigin) {
      return next(
        new ApiError(
          403,
          'CSRF_REJECTED',
          'Yêu cầu bị từ chối vì không đến từ trang Atelier',
        ),
      );
    }
    return next();
  };
}

module.exports = { createOriginCheck };
