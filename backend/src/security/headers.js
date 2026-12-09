'use strict';

const helmet = require('helmet');

/**
 * Tạo middleware helmet dùng chung cho /api và đường dẫn công khai.
 */
function createHelmetMiddleware(config) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity:
      config?.hsts === true ? { maxAge: 15552000, includeSubDomains: false } : false,
    xFrameOptions: { action: 'deny' },
  });
}

/**
 * Tạo danh sách middleware gắn các header bảo mật và cache chuẩn cho /api.
 */
function createApiHeaders(config) {
  const helmetMiddleware = createHelmetMiddleware(config);

  const extraHeaders = (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    next();
  };

  return [helmetMiddleware, extraHeaders];
}

/**
 * Tạo danh sách middleware gắn header bảo mật cho đường dẫn công khai ngoài /api.
 */
function createPublicHeaders(config) {
  return [createHelmetMiddleware(config)];
}

module.exports = { createApiHeaders, createPublicHeaders };
