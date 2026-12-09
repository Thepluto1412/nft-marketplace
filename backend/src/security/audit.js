'use strict';

/**
 * Tạo bộ ghi nhật ký hành động quản trị viên vào bảng alerts.
 */
function createAudit({ alerts, modeStore }) {
  return {
    log(req, op, message, details = {}) {
      try {
        if (!alerts) return;
        const mode = modeStore ? modeStore.get() : 'IDS';
        Promise.resolve(
          alerts.record({
            ip: req?.ip ?? null,
            type: 'ADMIN_ACTION',
            sid: `ADM-${op}`,
            message,
            evidence: {
              actor: req?.user?.address ?? null,
              op,
              ...(details && typeof details === 'object' ? details : {}),
            },
            action: 'logged',
            mode,
          }),
        ).catch(() => {});
      } catch {
        // Không ném lỗi ra luồng phản hồi chính
      }
    },
  };
}

module.exports = { createAudit };
