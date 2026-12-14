'use strict';

const DEFAULT_TELEGRAM_ALERT_TYPES = Object.freeze([
  'WAF_SQLI',
  'WAF_XSS',
  'WAF_NOSQL',
  'WAF_TRAVERSAL',
  'IP_BLOCKED',
  'LOGIN_FAILED',
  'TWOFA_FAILED',
  'ADMIN_ACTION',
  'FIAT_BAD_SIGNATURE',
  'FIAT_AMOUNT_MISMATCH',
  'FIAT_UNMATCHED_TRANSFER',
  'FIAT_REFUND_REQUIRED',
  'BACKUP',
]);

const SHOP_PROVIDER_SHORT_LABELS = Object.freeze({
  bank_transfer: 'Chuyển khoản',
  sepolia_eth: 'ETH Sepolia',
  vnpay: 'VNPay',
  momo: 'MoMo',
  paypal: 'PayPal',
});

const ALERT_TYPE_LABELS = Object.freeze({
  WAF_SQLI: 'SQL Injection',
  WAF_XSS: 'XSS',
  WAF_NOSQL: 'NoSQL Injection',
  WAF_TRAVERSAL: 'Duyệt thư mục',
  IP_BLOCKED: 'Chặn IP',
  TWOFA_FAILED: 'Sai mã 2FA',
  ADMIN_ACTION: 'Thao tác quản trị',
  FIAT_BAD_SIGNATURE: 'Webhook VND sai khóa/chữ ký',
  FIAT_AMOUNT_MISMATCH: 'Webhook VND lệch số tiền',
  FIAT_UNMATCHED_TRANSFER: 'Chuyển khoản không khớp đơn',
  FIAT_REFUND_REQUIRED: 'Đơn VND cần hoàn tiền',
  BACKUP: 'Sao lưu dữ liệu lỗi',
  LOGIN_FAILED: 'Nghi dò mật khẩu',
});

// Nhãn cố định cho thao tác quản trị (sid = "ADM-<mã thao tác>").
// Tin Telegram chỉ dùng nhãn này, không chép câu mô tả vì câu đó có tên tài khoản, IP đầy đủ hay lý do tự nhập.
const ADMIN_OP_LABELS = Object.freeze({
  'fiat.refund': 'Đánh dấu hoàn tiền đơn mua NFT',
  'kyc.view': 'Xem ảnh giấy tờ KYC',
  'kyc.approve': 'Duyệt KYC',
  'kyc.reject': 'Từ chối KYC',
  'kyc.revoke': 'Thu hồi KYC',
  'nft.hide': 'Ẩn NFT',
  'nft.unhide': 'Bỏ ẩn NFT',
  'report.resolve': 'Xử lý báo cáo vi phạm',
  'security.block': 'Chặn IP thủ công',
  'security.unblock': 'Bỏ chặn IP',
  'security.mode': 'Đổi chế độ bảo vệ',
  'shop.confirm_paid': 'Xác nhận đã nhận tiền đơn Cửa hàng VND',
  'shop.refund': 'Đánh dấu hoàn tiền đơn Cửa hàng VND',
  'ticket.close': 'Đóng yêu cầu hỗ trợ',
  'ticket.reply': 'Trả lời yêu cầu hỗ trợ',
  'user.delete': 'Xóa tài khoản',
  'user.lock': 'Khóa tài khoản',
  'user.unlock': 'Mở khóa tài khoản',
});

// Thao tác chỉ liên quan tới chính bot Telegram: không báo lại, tránh mỗi lần gửi thử thành hai tin.
const SILENT_ADMIN_OPS = new Set(['security.telegram_test', 'security.telegram_chats']);

const AGGREGATE_WINDOW_MS = 10 * 60_000;
const LOGIN_FAIL_WINDOW_MS = 10 * 60_000;
const LOGIN_FAIL_THRESHOLD = 10;
// Tối đa 20 tin cảnh báo trong mọi khoảng 60 phút, tính cả tin báo "đang dồn cảnh báo".
const HOURLY_LIMIT = 20;
// Thông báo đơn hàng có hạn mức riêng để cảnh báo tấn công không làm mất tin về tiền.
const ORDER_HOURLY_LIMIT = 30;
const HOUR_MS = 60 * 60_000;
const FETCH_TIMEOUT_MS = 5000;
const VN_OFFSET_MS = 7 * 3600_000;
const BACKUP_WATCH_INTERVAL_MS = 5 * 60_000;

const SAFE_SID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const SAFE_ORDER_ID_RE = /^[A-Z0-9]{10,40}$/;
const SAFE_PATH_RE = /^\/api\/[A-Za-z0-9/_-]{1,80}$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Trả về 8 nhóm của một địa chỉ IPv6 (đã bỏ số 0 đứng đầu), hoặc null nếu chuỗi không hợp lệ.
 */
function expandIpv6Groups(raw) {
  let s = String(raw).split('%', 1)[0].toLowerCase();
  const v4Tail = s.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4Tail) {
    const b = v4Tail.slice(1).map(Number);
    if (b.some((n) => n > 255)) return null;
    s = `${s.slice(0, v4Tail.index)}${((b[0] << 8) | b[1]).toString(16)}:${((b[2] << 8) | b[3]).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let groups = head;
  if (halves.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    groups = [...head, ...Array(fill).fill('0'), ...tail];
  }
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.replace(/^0+(?=.)/, ''));
}

function maskIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return 'không rõ';
  let ip = rawIp.trim();
  if (!ip) return 'không rõ';
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const v4Candidate = ip.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4Candidate)) {
      ip = v4Candidate;
    }
  }
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) {
    return `${v4[1]}.${v4[2]}.x.x`;
  }
  if (ip.includes(':')) {
    const groups = expandIpv6Groups(ip);
    return groups ? `${groups[0]}:${groups[1]}:…` : 'ẩn';
  }
  return 'ẩn';
}

function shortenWallet(addr) {
  const s = String(addr ?? '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    return `${s.slice(0, 6)}…${s.slice(-4)}`;
  }
  return s;
}

function formatVnTime(ms) {
  const dt = new Date(ms + VN_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())} ` +
    `${pad(dt.getUTCDate())}/${pad(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()} (VN)`
  );
}

function formatVnd(amount) {
  const n = Number(amount);
  const safe = Number.isFinite(n) ? Math.round(n) : 0;
  return `${new Intl.NumberFormat('vi-VN').format(safe)} đ`;
}

function isSafeAmount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isBackupFailure(doc) {
  const msg = String(doc?.message ?? '').toLowerCase();
  if (
    msg.includes('thất bại') ||
    msg.includes('lỗi') ||
    msg.includes('fail') ||
    msg.includes('error')
  ) {
    return true;
  }
  if (doc?.evidence?.ok === false || doc?.evidence?.failed === true) {
    return true;
  }
  return false;
}

/**
 * Các dòng chi tiết của một cảnh báo, chỉ lấy từ giá trị cố định hoặc đã kiểm dạng.
 * Không bao giờ dùng doc.message: câu mô tả có thể chứa tên tài khoản, IP đầy đủ, lý do tự nhập
 * hoặc chữ do kẻ tấn công chọn (tên trường, đường dẫn), mà Telegram lại tự biến tên miền thành liên kết.
 */
function describeAlert(type, doc) {
  const sid = typeof doc?.sid === 'string' ? doc.sid : '';
  const ev = doc?.evidence && typeof doc.evidence === 'object' ? doc.evidence : {};
  const lines = [];

  if (type === 'ADMIN_ACTION') {
    const op = sid.startsWith('ADM-') ? sid.slice(4) : '';
    const known = Object.prototype.hasOwnProperty.call(ADMIN_OP_LABELS, op);
    const label = known ? ADMIN_OP_LABELS[op] : SAFE_SID_RE.test(op) ? op : 'khác';
    lines.push(`Thao tác: ${escapeHtml(label)}`);
    return lines;
  }

  if (SAFE_SID_RE.test(sid)) {
    lines.push(`Luật: <code>${escapeHtml(sid)}</code>`);
  }

  if (type === 'TWOFA_FAILED' && isSafeAmount(ev.failures)) {
    lines.push(`Số lần sai liên tiếp: ${ev.failures}`);
  }
  if (type === 'FIAT_BAD_SIGNATURE' && typeof ev.path === 'string' && SAFE_PATH_RE.test(ev.path)) {
    lines.push(`Đường dẫn: <code>${escapeHtml(ev.path)}</code>`);
  }
  if (
    (type === 'FIAT_AMOUNT_MISMATCH' || type === 'FIAT_REFUND_REQUIRED') &&
    typeof ev.orderId === 'string' &&
    SAFE_ORDER_ID_RE.test(ev.orderId)
  ) {
    lines.push(`Mã đơn: <code>${escapeHtml(ev.orderId)}</code>`);
  }
  if (type === 'FIAT_AMOUNT_MISMATCH' && isSafeAmount(ev.expectedVnd) && isSafeAmount(ev.receivedVnd)) {
    lines.push(`Cần ${escapeHtml(formatVnd(ev.expectedVnd))}, nhận ${escapeHtml(formatVnd(ev.receivedVnd))}`);
  }
  if ((type === 'FIAT_UNMATCHED_TRANSFER' || type === 'FIAT_REFUND_REQUIRED') && isSafeAmount(ev.amountVnd)) {
    lines.push(`Số tiền: ${escapeHtml(formatVnd(ev.amountVnd))}`);
  }
  return lines;
}

function sanitizeErrorForLog(err, token) {
  let msg = err instanceof Error ? err.message : String(err ?? 'unknown');
  if (token) {
    msg = msg.split(token).join('[REDACTED]');
  }
  msg = msg.replace(/bot\d{5,}:[A-Za-z0-9_-]{10,}/g, 'bot[REDACTED]');
  msg = msg.replace(/https?:\/\/api\.telegram\.org\S*/g, 'api.telegram.org/[REDACTED]');
  return msg.slice(0, 160);
}

function telegramError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function pruneOlderThanHour(list, currentMs) {
  const cutoff = currentMs - HOUR_MS;
  while (list.length > 0 && list[0] <= cutoff) {
    list.shift();
  }
}

/**
 * Tạo bộ gửi thông báo Telegram cho cảnh báo an ninh và đơn Cửa hàng VND.
 */
function createTelegramNotifier({
  config,
  fetchImpl = fetch,
  now = Date.now,
  logger = console,
} = {}) {
  const tg = config?.telegram ?? {};
  const token = typeof tg.botToken === 'string' ? tg.botToken.trim() : '';
  const chatId = typeof tg.chatId === 'string' ? tg.chatId.trim() : '';
  const configured = Boolean(token);
  const chatIdSet = Boolean(chatId);
  const enabled = configured && chatIdSet;
  const publicOrigin = String(config?.publicOrigin || 'http://localhost:5173').replace(/\/+$/, '');
  const securityLink = `<a href="${escapeHtml(`${publicOrigin}/admin/security`)}">Mở Giám sát an ninh</a>`;

  const configuredTypes =
    Array.isArray(tg.alertTypes) && tg.alertTypes.length > 0
      ? tg.alertTypes
      : DEFAULT_TELEGRAM_ALERT_TYPES;
  const allowedTypes = new Set(configuredTypes);

  // Chống spam: gom 10 phút theo type + IP đã che
  const aggregateBuckets = new Map();
  // Theo dõi LOGIN_FAILED theo IP trong cửa sổ 10 phút
  const loginFailByIp = new Map();
  // Mốc thời gian các tin cảnh báo / tin đơn hàng đã gửi trong 60 phút gần nhất
  const alertSentTimestamps = [];
  const orderSentTimestamps = [];
  let overflowNoticeUntil = 0;

  async function postTelegramMessage(htmlText) {
    if (!enabled) return false;
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res || !res.ok) {
        logger.warn(`[telegram] Gửi tin thất bại: HTTP ${res?.status ?? 'ERR'}`);
        return false;
      }
      const data = await res.json().catch(() => null);
      if (data && data.ok === false) {
        logger.warn(`[telegram] API từ chối gửi tin: mã ${data.error_code ?? 'unknown'}`);
        return false;
      }
      return true;
    } catch (err) {
      logger.warn(`[telegram] Lỗi gửi tin: ${sanitizeErrorForLog(err, token)}`);
      return false;
    }
  }

  /**
   * Gửi một tin cảnh báo trong hạn mức 20 tin / 60 phút.
   * Suất thứ 20 để dành cho đúng một tin "đang dồn cảnh báo" mỗi giờ.
   */
  async function sendAlertMessage(htmlText) {
    if (!enabled) return false;
    const currentMs = now();
    pruneOlderThanHour(alertSentTimestamps, currentMs);

    if (alertSentTimestamps.length < HOURLY_LIMIT - 1) {
      alertSentTimestamps.push(currentMs);
      return postTelegramMessage(htmlText);
    }

    if (currentMs >= overflowNoticeUntil && alertSentTimestamps.length < HOURLY_LIMIT) {
      overflowNoticeUntil = currentMs + HOUR_MS;
      alertSentTimestamps.push(currentMs);
      const notice = [
        '⚠️ <b>Đang dồn nhiều cảnh báo, xem trang Giám sát an ninh</b>',
        `Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`,
        securityLink,
      ].join('\n');
      await postTelegramMessage(notice);
    }
    return false;
  }

  function clearBucketTimer(bucket) {
    if (bucket?.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }
  }

  async function flushBucket(key, expectedStart) {
    const bucket = aggregateBuckets.get(key);
    if (!bucket || (expectedStart !== undefined && bucket.windowStart !== expectedStart)) {
      return;
    }
    clearBucketTimer(bucket);
    aggregateBuckets.delete(key);
    if (bucket.suppressed <= 0) return;

    const currentMs = now();
    const summaryText = [
      `📊 <b>${bucket.suppressed} cảnh báo ${escapeHtml(bucket.type)} từ IP ${escapeHtml(bucket.maskedIp)} trong 10 phút qua</b>`,
      `Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`,
      securityLink,
    ].join('\n');
    await sendAlertMessage(summaryText);
  }

  async function dispatchAggregatedAlert({ type, maskedIp, htmlText }) {
    const currentMs = now();
    const key = `${type}|${maskedIp}`;
    const existing = aggregateBuckets.get(key);

    if (existing) {
      if (currentMs - existing.windowStart < AGGREGATE_WINDOW_MS) {
        existing.suppressed += 1;
        return false;
      }
      // Hết cửa sổ 10 phút: gửi tóm tắt của cửa sổ cũ trước khi mở cửa sổ mới
      await flushBucket(key, existing.windowStart);
    }

    const windowStart = currentMs;
    const timer = setTimeout(() => {
      flushBucket(key, windowStart).catch(() => {});
    }, AGGREGATE_WINDOW_MS);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    aggregateBuckets.set(key, {
      type,
      maskedIp,
      windowStart,
      suppressed: 0,
      timer,
    });

    return sendAlertMessage(htmlText);
  }

  async function notifyAlert(doc) {
    if (!enabled || !doc || typeof doc !== 'object') return false;
    try {
      const type = String(doc.type ?? '').trim();
      if (!type || !allowedTypes.has(type)) return false;

      const currentMs = now();
      const maskedIp = maskIp(doc.ip);

      // Riêng LOGIN_FAILED: không gửi lẻ; chỉ báo khi cùng IP sai >= 10 lần trong 10 phút
      if (type === 'LOGIN_FAILED') {
        const ipKey = doc.ip ? String(doc.ip).trim() : 'unknown';
        const list = loginFailByIp.get(ipKey) ?? [];
        const cutoff = currentMs - LOGIN_FAIL_WINDOW_MS;
        const recent = list.filter((ts) => ts > cutoff);
        recent.push(currentMs);
        loginFailByIp.set(ipKey, recent);
        if (loginFailByIp.size > 2000) {
          loginFailByIp.clear();
          loginFailByIp.set(ipKey, recent);
        }
        if (recent.length < LOGIN_FAIL_THRESHOLD) {
          return false;
        }
        const htmlText = [
          `🚨 <b>Cảnh báo: Nghi dò mật khẩu</b>`,
          `IP: <code>${escapeHtml(maskedIp)}</code> (${recent.length} lần đăng nhập sai trong 10 phút)`,
          `Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`,
          securityLink,
        ].join('\n');
        return dispatchAggregatedAlert({ type: 'LOGIN_FAILED', maskedIp, htmlText });
      }

      if (type === 'BACKUP' && !isBackupFailure(doc)) {
        return false;
      }
      if (type === 'ADMIN_ACTION') {
        const sid = typeof doc.sid === 'string' ? doc.sid : '';
        if (SILENT_ADMIN_OPS.has(sid.startsWith('ADM-') ? sid.slice(4) : '')) return false;
      }

      const typeLabel = ALERT_TYPE_LABELS[type] ?? type;
      const lines = [
        `🛡️ <b>${escapeHtml(typeLabel)}</b> (<code>${escapeHtml(type)}</code>)`,
        ...describeAlert(type, doc),
      ];
      if (doc.ip) {
        lines.push(`IP: <code>${escapeHtml(maskedIp)}</code>`);
      }
      lines.push(`Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`);
      lines.push(securityLink);

      return dispatchAggregatedAlert({
        type,
        maskedIp,
        htmlText: lines.join('\n'),
      });
    } catch (err) {
      logger.warn(`[telegram] Lỗi xử lý cảnh báo: ${sanitizeErrorForLog(err, token)}`);
      return false;
    }
  }

  async function notifyOrderPaid(order) {
    if (!enabled || !order || typeof order !== 'object') return false;
    try {
      const status = String(order.status ?? '');
      if (status !== 'completed' && status !== 'refund_required') {
        return false;
      }
      const currentMs = now();
      pruneOlderThanHour(orderSentTimestamps, currentMs);
      if (orderSentTimestamps.length >= ORDER_HOURLY_LIMIT) {
        logger.warn('[telegram] Bỏ qua thông báo đơn hàng vì vượt hạn mức 30 tin/giờ');
        return false;
      }

      const orderId = String(order._id ?? order.id ?? '').trim();
      const shortOrder = orderId.length > 12 ? `${orderId.slice(0, 6)}…${orderId.slice(-4)}` : orderId;
      const providerLabel = SHOP_PROVIDER_SHORT_LABELS[order.provider] ?? String(order.provider ?? '');
      const itemName = String(order.itemName ?? 'Vật phẩm số');
      const amountText =
        order.currency === 'USD' && order.amountUsd
          ? `${order.amountUsd} USD (${formatVnd(order.amountVnd)})`
          : formatVnd(order.amountVnd);
      const testTag = order.testMode === true ? ' (thử nghiệm)' : '';

      const headline =
        status === 'completed'
          ? `💰 <b>Đơn ${escapeHtml(shortOrder)} đã thanh toán ${escapeHtml(amountText)} qua ${escapeHtml(providerLabel)}${testTag}</b> — ${escapeHtml(itemName)}`
          : `⚠️ <b>Đơn ${escapeHtml(shortOrder)} cần hoàn tiền ${escapeHtml(amountText)} (${escapeHtml(providerLabel)}${testTag})</b> — ${escapeHtml(itemName)}`;

      const htmlText = [
        headline,
        `Mã đơn: <code>${escapeHtml(orderId)}</code>`,
        `Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`,
        `<a href="${escapeHtml(`${publicOrigin}/admin/shop-orders`)}">Mở Đơn Cửa hàng VND</a>`,
      ].join('\n');

      orderSentTimestamps.push(currentMs);
      return postTelegramMessage(htmlText);
    } catch (err) {
      logger.warn(`[telegram] Lỗi gửi thông báo đơn hàng: ${sanitizeErrorForLog(err, token)}`);
      return false;
    }
  }

  async function sendTest() {
    if (!enabled) return { ok: false };
    const currentMs = now();
    const htmlText = [
      '✅ <b>Atalier: kết nối Telegram thành công</b>',
      `Thời điểm: ${escapeHtml(formatVnTime(currentMs))}`,
      securityLink,
    ].join('\n');
    const ok = await postTelegramMessage(htmlText);
    return { ok };
  }

  /**
   * Danh sách chat đã nhắn cho bot. Ném lỗi có code TELEGRAM_UNAUTHORIZED / TELEGRAM_CONFLICT /
   * TELEGRAM_UNAVAILABLE khi Telegram không trả được danh sách, để trang quản trị báo đúng nguyên nhân.
   */
  async function findChats() {
    if (!configured) return [];
    const url = `https://api.telegram.org/bot${token}/getUpdates?limit=25`;
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      logger.warn(`[telegram] Lỗi gọi getUpdates: ${sanitizeErrorForLog(err, token)}`);
      throw telegramError('TELEGRAM_UNAVAILABLE');
    }
    if (!res || !res.ok) {
      const status = res?.status ?? 'ERR';
      logger.warn(`[telegram] getUpdates thất bại: HTTP ${status}`);
      if (status === 401 || status === 404) throw telegramError('TELEGRAM_UNAUTHORIZED');
      if (status === 409) throw telegramError('TELEGRAM_CONFLICT');
      throw telegramError('TELEGRAM_UNAVAILABLE');
    }
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true || !Array.isArray(data.result)) {
      throw telegramError('TELEGRAM_UNAVAILABLE');
    }
    const seen = new Map();
    for (const update of data.result) {
      const chat =
        update?.message?.chat ??
        update?.edited_message?.chat ??
        update?.channel_post?.chat ??
        update?.my_chat_member?.chat ??
        null;
      if (!chat || chat.id === undefined || chat.id === null) continue;
      const idStr = String(chat.id);
      seen.set(idStr, {
        chatId: idStr,
        type: String(chat.type ?? 'private'),
        title: typeof chat.title === 'string' ? chat.title : null,
        username: typeof chat.username === 'string' ? chat.username : null,
      });
    }
    return Array.from(seen.values()).reverse();
  }

  async function flushExpired() {
    const currentMs = now();
    const toFlush = [];
    for (const [key, bucket] of aggregateBuckets.entries()) {
      if (currentMs - bucket.windowStart >= AGGREGATE_WINDOW_MS) {
        toFlush.push([key, bucket.windowStart]);
      }
    }
    for (const [key, start] of toFlush) {
      await flushBucket(key, start);
    }
  }

  // Cảnh báo BACKUP do script sao lưu trên máy chủ ghi thẳng vào MongoDB, không đi qua bộ ghi cảnh báo
  // của backend, nên phải đọc định kỳ để báo khi sao lưu lỗi.
  let backupSince = new Date(now());
  let backupPolling = false;
  let backupTimer = null;

  async function pollBackupAlerts(alertsCollection) {
    if (!enabled || !alertsCollection || backupPolling) return 0;
    backupPolling = true;
    let forwarded = 0;
    try {
      const docs = await alertsCollection
        .find({ type: 'BACKUP', ts: { $gt: backupSince } })
        .sort({ ts: 1 })
        .limit(20)
        .toArray();
      for (const doc of docs) {
        if (doc.ts instanceof Date && doc.ts > backupSince) backupSince = doc.ts;
        if (await notifyAlert(doc)) forwarded += 1;
      }
    } catch (err) {
      logger.warn(`[telegram] Lỗi đọc cảnh báo sao lưu: ${sanitizeErrorForLog(err, token)}`);
    } finally {
      backupPolling = false;
    }
    return forwarded;
  }

  function startBackupWatch(alertsCollection, intervalMs = BACKUP_WATCH_INTERVAL_MS) {
    if (!enabled || !alertsCollection || backupTimer) return;
    backupTimer = setInterval(() => {
      pollBackupAlerts(alertsCollection).catch(() => {});
    }, intervalMs);
    if (typeof backupTimer.unref === 'function') {
      backupTimer.unref();
    }
  }

  function dispose() {
    for (const bucket of aggregateBuckets.values()) {
      clearBucketTimer(bucket);
    }
    aggregateBuckets.clear();
    if (backupTimer) {
      clearInterval(backupTimer);
      backupTimer = null;
    }
  }

  return {
    enabled,
    configured,
    chatIdSet,
    alertTypes: [...configuredTypes],
    notifyAlert,
    notifyOrderPaid,
    sendTest,
    findChats,
    flushExpired,
    pollBackupAlerts,
    startBackupWatch,
    dispose,
  };
}

module.exports = {
  DEFAULT_TELEGRAM_ALERT_TYPES,
  createTelegramNotifier,
  escapeHtml,
  maskIp,
  shortenWallet,
};
