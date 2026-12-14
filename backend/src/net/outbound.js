'use strict';

const net = require('node:net');

/**
 * Node (từ bản 20) bật "Happy Eyeballs" (autoSelectFamily) mặc định: khi máy đích có cả địa chỉ
 * IPv4 lẫn IPv6, Node thử lần lượt từng địa chỉ và chỉ chờ 250 ms cho mỗi lần thử, quá hạn là bỏ
 * kết nối đó để sang địa chỉ kế tiếp.
 *
 * Từ VPS ở Việt Nam, bắt tay TCP tới api.telegram.org mất khoảng 280 ms, còn container Docker không
 * có IPv6. Kết quả: lần thử IPv4 bị bỏ ở mốc 250 ms, lần thử IPv6 hỏng ngay, nên mọi lần gọi
 * Telegram đều lỗi ETIMEDOUT dù mạng vẫn thông (đo ngày 14/12/2026).
 *
 * Nới thời gian chờ mỗi lần thử cho mọi kết nối đi ra từ backend (RPC, email, Telegram).
 * Máy đích nhanh vẫn kết nối ngay; chỉ máy đích chết hẳn mới làm chờ lâu hơn.
 */
const OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS = 2500;

/** Chỉ nâng, không bao giờ hạ thời gian chờ đã đặt. Trả về giá trị đang dùng. */
function configureOutboundNetwork(minAttemptTimeoutMs = OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS) {
  if (typeof net.getDefaultAutoSelectFamilyAttemptTimeout !== 'function') return null;
  if (net.getDefaultAutoSelectFamilyAttemptTimeout() < minAttemptTimeoutMs) {
    net.setDefaultAutoSelectFamilyAttemptTimeout(minAttemptTimeoutMs);
  }
  return net.getDefaultAutoSelectFamilyAttemptTimeout();
}

module.exports = { configureOutboundNetwork, OUTBOUND_CONNECT_ATTEMPT_TIMEOUT_MS };
