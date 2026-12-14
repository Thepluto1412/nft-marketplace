'use strict';

const { rateLimit } = require('express-rate-limit');
const { COLLECTIONS } = require('../db');

const RATE_LIMIT_POLICIES = Object.freeze({
  general: Object.freeze({ limit: 120, windowMs: 60_000 }),
  search: Object.freeze({ limit: 30, windowMs: 60_000 }),
  auth: Object.freeze({ limit: 10, windowMs: 900_000 }),
  oauth: Object.freeze({ limit: 20, windowMs: 60_000 }),
  oauthSignup: Object.freeze({ limit: 30, windowMs: 900_000 }),
  write: Object.freeze({ limit: 10, windowMs: 3_600_000 }),
  stream: Object.freeze({ limit: 10, windowMs: 60_000 }),
  report: Object.freeze({ limit: 30, windowMs: 60_000 }),
  seo: Object.freeze({ limit: 60, windowMs: 60_000 }),
  webhook: Object.freeze({ limit: 60, windowMs: 60_000 }),
});

/**
 * Tạo middleware giới hạn tốc độ cho một nhóm endpoint theo hợp đồng docs/API.md.
 * onLimited(req, res, retrySeconds): tùy chọn, thay câu trả lời JSON 429 mặc định. Dùng cho các
 * đường GET mà trình duyệt mở trực tiếp (ví dụ OAuth) để chuyển hướng về trang có câu báo lỗi.
 */
function createRateLimiter(
  name,
  { db = null, overrides = {}, mode = 'IDS', logger = console, skip, onLimited } = {},
) {
  if (!Object.hasOwn(RATE_LIMIT_POLICIES, name)) {
    throw new Error(`Nhóm giới hạn tốc độ không hợp lệ: ${name}`);
  }

  const base = RATE_LIMIT_POLICIES[name];
  const override = overrides && Object.hasOwn(overrides, name) ? overrides[name] : {};
  const limit = override?.limit ?? base.limit;
  const windowMs = override?.windowMs ?? base.windowMs;
  const windowSec = Math.ceil(windowMs / 1000);

  const options = {
    limit,
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier: name,
    handler(req, res) {
      const resetTime = req.rateLimit?.resetTime;
      const retry = resetTime
        ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000))
        : Math.ceil(windowMs / 1000);

      // Chỉ ghi alert ở request đầu tiên bị chặn trong cửa sổ để tránh spam CSDL
      if (db !== null && req.rateLimit?.used === req.rateLimit?.limit + 1) {
        logger.warn(`[rate-limit] ${req.ip} vượt nhóm ${name}`);
        try {
          db.collection(COLLECTIONS.alerts)
            .insertOne({
              ts: new Date(),
              ip: req.ip,
              type: 'RATE_LIMIT',
              sid: `RL-${name}`,
              message: `Vượt giới hạn ${name}: ${limit} yêu cầu / ${windowSec} giây`,
              evidence: {
                method: req.method,
                path: req.path.slice(0, 200),
                policy: name,
              },
              mode,
              action: 'throttled',
            })
            .catch((err) => {
              logger.error('[rate-limit] Lỗi ghi cảnh báo:', err);
            });
        } catch (err) {
          logger.error('[rate-limit] Lỗi ghi cảnh báo:', err);
        }
      }

      if (typeof onLimited === 'function') {
        onLimited(req, res, retry);
        return;
      }

      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Bạn gửi quá nhiều yêu cầu. Thử lại sau ${retry} giây.`,
          details: [{ field: 'policy', message: name }],
        },
      });
    },
  };

  if (typeof skip === 'function') {
    options.skip = skip;
  }

  return rateLimit(options);
}

module.exports = {
  RATE_LIMIT_POLICIES,
  createRateLimiter,
};
