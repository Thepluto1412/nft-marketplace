'use strict';

const { ApiError } = require('../api/errors');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Middleware kiểm tra header Origin cho các phương thức thay đổi trạng thái nhằm chặn CSRF.
 */
function createOriginCheck(config, { alerts = null, modeStore = null } = {}) {
  const expectedOrigin = config?.publicOrigin ?? 'http://localhost:5173';

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }
    const rawOrigin = req.get('origin');
    if (rawOrigin !== expectedOrigin) {
      const err = new ApiError(
        403,
        'CSRF_REJECTED',
        'Yêu cầu bị từ chối vì không đến từ trang Atelier',
      );
      if (alerts) {
        const hasOrigin = typeof rawOrigin === 'string' && rawOrigin.length > 0;
        const message = hasOrigin
          ? 'Chặn yêu cầu giả mạo (CSRF) từ nguồn lạ'
          : 'Chặn yêu cầu thiếu header Origin';
        const origin = hasOrigin ? rawOrigin.slice(0, 100) : '(không có)';
        const mode = modeStore ? modeStore.get() : (config?.mode ?? 'IDS');
        Promise.resolve(
          alerts.record({
            ip: req.ip,
            type: 'CSRF',
            sid: 'CSRF-origin',
            message,
            evidence: {
              method: req.method,
              path: String(req.path || '').slice(0, 200),
              origin,
            },
            action: 'blocked',
            mode,
          }),
        )
          .catch(() => {})
          .then(() => next(err));
        return;
      }
      return next(err);
    }
    return next();
  };
}

module.exports = { createOriginCheck };
