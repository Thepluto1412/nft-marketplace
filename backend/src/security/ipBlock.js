'use strict';

const { attachUser, getOwnerAddress, toPublicUser } = require('../auth/sessions');

/**
 * Middleware chặn truy cập đối với các IP nằm trong danh sách chặn.
 * Phiên đăng nhập hợp lệ của chủ sàn luôn được phép đi qua để mở trang quản trị bỏ chặn.
 */
function createIpBlock({ db, blockStore, now = Date.now }) {
  const attach = attachUser({ db });

  return async (req, res, next) => {
    const entry = await blockStore.check(req.ip);
    if (!entry) {
      return next();
    }

    try {
      await new Promise((resolve, reject) => {
        attach(req, res, (err) => (err ? reject(err) : resolve()));
      });
      if (req.user) {
        const ownerAddress = await getOwnerAddress(db);
        if (toPublicUser(req.user, ownerAddress, req.sessionMethod).isAdmin) {
          return next();
        }
      }
    } catch {
      // Lỗi khi kiểm tra phiên thì coi như không phải chủ sàn
    }

    if (entry.until) {
      const remainingMs = Math.max(1, entry.until.getTime() - now());
      const retryAfterSec = Math.max(1, Math.ceil(remainingMs / 1000));
      const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(403).json({
        error: {
          code: 'IP_BLOCKED',
          message: `Địa chỉ IP của bạn đang bị chặn tạm thời do có dấu hiệu tấn công. Thử lại sau ${minutes} phút.`,
        },
      });
    }

    return res.status(403).json({
      error: {
        code: 'IP_BLOCKED',
        message: 'Địa chỉ IP của bạn đã bị quản trị viên chặn.',
      },
    });
  };
}

module.exports = { createIpBlock };
