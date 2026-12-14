'use strict';

const { ApiError } = require('../api/errors');
const { getOwnerAddress, toPublicUser } = require('./sessions');

/**
 * Middleware yêu cầu tài khoản là quản trị viên (ví đang sở hữu Marketplace trên chuỗi).
 * Quyền được tính lại ở mỗi request từ chain_state, không lưu vào CSDL hay phiên.
 */
function requireAdmin({ db }) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        return next(new ApiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập'));
      }
      const ownerAddress = await getOwnerAddress(db);
      if (!toPublicUser(req.user, ownerAddress, req.sessionMethod).isAdmin) {
        return next(
          new ApiError(403, 'FORBIDDEN', 'Chỉ quản trị viên được dùng chức năng này'),
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { requireAdmin };
