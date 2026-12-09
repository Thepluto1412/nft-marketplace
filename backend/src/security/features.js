'use strict';

const { ApiError } = require('../api/errors');

/**
 * Middleware chặn truy cập khi tính năng bị tắt trong DISABLED_FEATURES.
 */
function featureGate(config, name) {
  return (_req, _res, next) => {
    if ((config?.disabledFeatures ?? []).includes(name)) {
      return next(new ApiError(404, 'FEATURE_DISABLED', 'Tính năng này đang tắt'));
    }
    return next();
  };
}

module.exports = { featureGate };
