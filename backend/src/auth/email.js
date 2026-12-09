'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../api/errors');

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_MS = 30_000;
const RESET_TTL_MS = 15 * 60_000;

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const OTP_RE = /^\d{6}$/;
const RESET_TOKEN_RE = /^[A-Za-z0-9_-]{32,100}$/;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Chuẩn hóa và kiểm tra địa chỉ email hợp lệ (không rỗng, dài 5..120, không chứa khoảng trắng hay '..').
 */
function emailField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi email hợp lệ');
  }
  const normalized = raw.normalize('NFC').trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 120) {
    throw new Error('phải dài từ 5 đến 120 ký tự');
  }
  if (/[\s\u0000-\u001f\u007f]/.test(normalized) || normalized.includes('..') || !EMAIL_RE.test(normalized)) {
    throw new Error('định dạng email không hợp lệ');
  }
  return normalized;
}

/**
 * Trường email tùy chọn dùng khi đăng ký tài khoản mật khẩu.
 */
function optionalEmailField(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'string' && raw.trim() === '') return undefined;
  return emailField(raw);
}

/**
 * Kiểm tra mã OTP gồm đúng 6 chữ số.
 */
function otpCodeField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('phải gồm đúng 6 chữ số');
  }
  const trimmed = raw.trim();
  if (!OTP_RE.test(trimmed)) {
    throw new Error('phải gồm đúng 6 chữ số');
  }
  return trimmed;
}

/**
 * Kiểm tra mã đặt lại mật khẩu dùng một lần.
 */
function resetTokenField(raw) {
  if (typeof raw !== 'string') {
    throw new Error('mã đặt lại mật khẩu không hợp lệ');
  }
  const trimmed = raw.trim();
  if (!RESET_TOKEN_RE.test(trimmed)) {
    throw new Error('mã đặt lại mật khẩu không hợp lệ');
  }
  return trimmed;
}

/**
 * Che bớt địa chỉ email khi hiển thị ngoài vùng tài khoản chính chủ.
 */
function maskEmail(email) {
  if (typeof email !== 'string') return null;
  const at = email.indexOf('@');
  if (at <= 0) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

/**
 * Tạo mã OTP 6 chữ số ngẫu nhiên an toàn mật mã.
 */
function generateOtpCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * Băm HMAC-SHA256 cho mã OTP gắn với định danh bản ghi để không lưu mã gốc trong MongoDB.
 */
function hashOtp(secret, docId, code) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`atelier-otp-v1:${docId}:${code}`)
    .digest('hex');
}

/**
 * So sánh chuỗi hex băm theo thời gian hằng.
 */
function verifyOtpHash(secret, docId, code, expectedHex) {
  if (typeof expectedHex !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedHex)) {
    return false;
  }
  const actual = Buffer.from(hashOtp(secret, docId, code), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function wrapDarkEmail({ preheader, eyebrow, heading, bodyHtml, footerNote }) {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0d11;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#edeae2;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b0d11;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#161a20;border:1px solid #272e36;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 18px;border-bottom:1px solid #272e36;">
              <span style="display:inline-block;width:10px;height:10px;background-color:#6e8bff;transform:rotate(45deg);margin-right:10px;vertical-align:middle;"></span>
              <span style="font-size:15px;font-weight:700;letter-spacing:0.06em;color:#edeae2;vertical-align:middle;">ATALIER</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#6e8bff;">${escapeHtml(eyebrow)}</p>
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;font-weight:700;color:#edeae2;">${escapeHtml(heading)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;border-top:1px solid #272e36;font-size:12px;line-height:1.55;color:#7e8794;">
              <p style="margin:0 0 4px;"><strong style="color:#a4abb6;">ATALIER</strong> · Sàn giao dịch NFT thử nghiệm (Sepolia)</p>
              <p style="margin:0;">${escapeHtml(footerNote)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Mẫu email HTML tối màu chứa nút bấm liên kết đặt lại mật khẩu dùng một lần.
 */
function buildPasswordResetEmailHtml({ resetUrl, expiresMinutes = 15 }) {
  const safeUrl = escapeHtml(resetUrl);
  const bodyHtml = `
    <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#a4abb6;">
      Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Nhấn nút bên dưới để chọn mật khẩu mới trên Atalier.
    </p>
    <p style="margin:0 0 22px;">
      <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#6e8bff;color:#0b1022;font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;">
        Đặt lại mật khẩu
      </a>
    </p>
    <p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#a4abb6;">
      Liên kết có hiệu lực trong <strong style="color:#edeae2;">${Number(expiresMinutes)} phút</strong> và chỉ dùng được một lần. Nếu liên kết hết hạn hoặc đã sử dụng, hãy gửi lại yêu cầu từ website.
    </p>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#a4abb6;">
      Nếu nút không hoạt động, mở trực tiếp liên kết này trong trình duyệt:<br>
      <a href="${safeUrl}" style="color:#8aa2ff;text-decoration:underline;word-break:break-all;">Mở trang đặt lại mật khẩu trên Atalier</a>
    </p>
    <div style="border-top:1px solid #272e36;padding-top:16px;font-size:12px;line-height:1.6;color:#7e8794;">
      Nếu bạn không yêu cầu đổi mật khẩu, hãy bỏ qua email này. Mật khẩu hiện tại chưa thay đổi cho đến khi bạn hoàn tất thao tác trên trang.
    </div>
  `;
  return wrapDarkEmail({
    preheader: `Liên kết đặt lại mật khẩu Atalier (hiệu lực ${expiresMinutes} phút, dùng một lần).`,
    eyebrow: 'BẢO MẬT TÀI KHOẢN',
    heading: 'Thiết lập mật khẩu mới',
    bodyHtml,
    footerNote: 'Không chia sẻ liên kết khôi phục tài khoản cho bất kỳ ai.',
  });
}

/**
 * Mẫu email HTML tối màu hiển thị mã OTP 6 chữ số xác minh email (KYC mức 1).
 */
function buildOtpEmailHtml({ code, expiresMinutes = 10 }) {
  const safeCode = escapeHtml(code);
  const bodyHtml = `
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#a4abb6;">
      Nhập mã xác thực 6 chữ số dưới đây trên trang Tài khoản Atalier để xác minh địa chỉ email và bật huy hiệu <strong style="color:#edeae2;">KYC mức 1</strong>.
    </p>
    <div style="margin:0 0 20px;padding:18px 20px;background-color:#101318;border:1px solid #272e36;border-radius:8px;text-align:center;">
      <span style="font-family:'JetBrains Mono',Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.32em;color:#6e8bff;">${safeCode}</span>
    </div>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#a4abb6;">
      Mã có hiệu lực trong <strong style="color:#edeae2;">${Number(expiresMinutes)} phút</strong>, chỉ dùng một lần và tự hủy sau 5 lần nhập sai.
    </p>
    <div style="border-top:1px solid #272e36;padding-top:16px;font-size:12px;line-height:1.6;color:#7e8794;">
      Nếu bạn không yêu cầu mã này, hãy bỏ qua email. Atalier không bao giờ hỏi mã OTP hay cụm 12 từ khôi phục ví.
    </div>
  `;
  return wrapDarkEmail({
    preheader: `Mã OTP xác minh email Atalier của bạn là ${code} (hiệu lực ${expiresMinutes} phút).`,
    eyebrow: 'XÁC MINH EMAIL · KYC MỨC 1',
    heading: 'Mã xác thực của bạn',
    bodyHtml,
    footerNote: 'Không chia sẻ mã OTP này với bất kỳ ai.',
  });
}

/**
 * Mẫu email HTML tối màu hiển thị mã OTP 6 chữ số để đăng nhập không cần mật khẩu.
 */
function buildLoginOtpEmailHtml({ code, expiresMinutes = 10 }) {
  const safeCode = escapeHtml(code);
  const bodyHtml = `
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#a4abb6;">
      Dùng mã đăng nhập một lần 6 chữ số dưới đây để truy cập vào tài khoản <strong style="color:#edeae2;">Atalier</strong> của bạn.
    </p>
    <div style="margin:0 0 20px;padding:18px 20px;background-color:#101318;border:1px solid #272e36;border-radius:8px;text-align:center;">
      <span style="font-family:'JetBrains Mono',Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:0.32em;color:#6e8bff;">${safeCode}</span>
    </div>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#a4abb6;">
      Mã có hiệu lực trong <strong style="color:#edeae2;">${Number(expiresMinutes)} phút</strong>, chỉ dùng một lần và tự hủy sau 5 lần nhập sai.
    </p>
    <div style="border-top:1px solid #272e36;padding-top:16px;font-size:12px;line-height:1.6;color:#7e8794;">
      Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này. Tài khoản của bạn vẫn an toàn.
    </div>
  `;
  return wrapDarkEmail({
    preheader: `Mã đăng nhập Atalier của bạn là ${code} (hiệu lực ${expiresMinutes} phút).`,
    eyebrow: 'ĐĂNG NHẬP BẰNG EMAIL OTP',
    heading: 'Mã đăng nhập một lần',
    bodyHtml,
    footerNote: 'Không chia sẻ mã đăng nhập này với bất kỳ ai.',
  });
}

/**
 * Mẫu email HTML biên nhận đơn Cửa hàng VND kèm mã sở hữu vật phẩm.
 */
function buildShopReceiptEmailHtml({
  itemName,
  orderId,
  claimCode,
  amountVndText,
  providerLabel,
  txHash = null,
  ordersUrl,
}) {
  const safeName = escapeHtml(itemName);
  const safeOrderId = escapeHtml(orderId);
  const safeClaim = escapeHtml(claimCode);
  const safeAmount = escapeHtml(amountVndText);
  const safeProvider = escapeHtml(providerLabel);
  const safeUrl = escapeHtml(ordersUrl);
  const txRow = txHash
    ? `<tr>
        <td style="padding:6px 0;color:#7e8794;font-size:12px;">Giao dịch Sepolia</td>
        <td align="right" style="padding:6px 0;color:#edeae2;font-family:'JetBrains Mono',Consolas,monospace;font-size:12px;word-break:break-all;">${escapeHtml(txHash)}</td>
      </tr>`
    : '';
  const bodyHtml = `
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#a4abb6;">
      Đơn hàng <strong style="color:#edeae2;">${safeName}</strong> đã hoàn tất thanh toán. Đây là mã sở hữu ấn bản số ngoài chuỗi của bạn:
    </p>
    <div style="margin:0 0 18px;padding:16px 20px;background-color:#101318;border:1px solid #2b4a3d;border-radius:8px;text-align:center;">
      <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#7e8794;margin-bottom:6px;">MÃ SỞ HỮU VẬT PHẨM</div>
      <span style="font-family:'JetBrains Mono',Consolas,monospace;font-size:20px;font-weight:700;letter-spacing:0.08em;color:#57d197;">${safeClaim}</span>
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border-top:1px solid #272e36;border-bottom:1px solid #272e36;padding:8px 0;">
      <tr>
        <td style="padding:6px 0;color:#7e8794;font-size:12px;">Mã đơn hàng</td>
        <td align="right" style="padding:6px 0;color:#edeae2;font-family:'JetBrains Mono',Consolas,monospace;font-size:12px;">${safeOrderId}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#7e8794;font-size:12px;">Phương thức</td>
        <td align="right" style="padding:6px 0;color:#edeae2;font-size:12px;">${safeProvider}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#7e8794;font-size:12px;">Số tiền</td>
        <td align="right" style="padding:6px 0;color:#edeae2;font-weight:600;font-size:12px;">${safeAmount}</td>
      </tr>
      ${txRow}
    </table>
    <p style="margin:0 0 18px;">
      <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background-color:#6e8bff;color:#0b1022;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">
        Xem vật phẩm trong tài khoản
      </a>
    </p>
    <div style="border-top:1px solid #272e36;padding-top:14px;font-size:12px;line-height:1.6;color:#7e8794;">
      Bạn luôn có thể xem lại mã sở hữu và lịch sử đơn hàng trong mục Tài khoản hoặc NFT của tôi trên Atalier.
    </div>
  `;
  return wrapDarkEmail({
    preheader: `Thanh toán thành công ${itemName} · Mã sở hữu ${claimCode}.`,
    eyebrow: 'BIÊN NHẬN CỬA HÀNG VND',
    heading: 'Thanh toán thành công',
    bodyHtml,
    footerNote: 'Lưu giữ email này để đối chiếu mã sở hữu khi cần.',
  });
}

const RESEND_MAX_ATTEMPTS = 3;
const RESEND_ATTEMPT_TIMEOUT_MS = 6000;
const RESEND_MAX_RETRY_AFTER_MS = 5000;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Đọc header retry-after (giây hoặc ngày giờ HTTP), giới hạn tối đa để không treo yêu cầu quá lâu. */
function parseRetryAfterMs(value, fallbackMs) {
  if (!value) return fallbackMs;
  const seconds = Number(value);
  let ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  if (!Number.isFinite(ms) || ms < 0) ms = fallbackMs;
  return Math.min(ms, RESEND_MAX_RETRY_AFTER_MS);
}

/**
 * Bộ gửi email không phụ thuộc thư viện ngoài:
 * - 'mock': chế độ mô phỏng cho đồ án/kiểm thử (không gọi mạng ngoài).
 * - 'resend': gửi email thật qua HTTPS API của Resend bằng fetch dựng sẵn của Node.
 *   Kèm Idempotency-Key cho mỗi lần yêu cầu (gửi lại không tạo thư trùng) và tự thử lại
 *   khi lỗi mạng, 5xx hoặc 429 (tôn trọng retry-after); các lỗi 4xx khác không thử lại.
 */
function createEmailSender({ config, transport = null, fetchImpl = null, sleep = defaultSleep }) {
  const provider = config?.email?.provider === 'resend' ? 'resend' : 'mock';
  const from = config?.email?.from || 'Atalier <lienhecskh@atalier.click>';
  const apiKey = config?.email?.resendApiKey || '';
  const doFetch = fetchImpl || ((...args) => fetch(...args));

  async function send({ to, subject, text, html, idempotencyKey }) {
    if (typeof transport === 'function') {
      await transport({ provider, from, to, subject, text, html, idempotencyKey });
      return { simulated: provider !== 'resend' };
    }

    if (provider !== 'resend') {
      return { simulated: true };
    }

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey).slice(0, 256);
    const body = JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
    });

    let lastNetworkError = false;
    for (let attempt = 1; attempt <= RESEND_MAX_ATTEMPTS; attempt += 1) {
      const backoffMs = 300 * 3 ** (attempt - 1);
      let res;
      try {
        res = await doFetch('https://api.resend.com/emails', {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(RESEND_ATTEMPT_TIMEOUT_MS),
        });
      } catch {
        lastNetworkError = true;
        if (attempt < RESEND_MAX_ATTEMPTS) {
          await sleep(backoffMs);
          continue;
        }
        break;
      }

      if (res.ok) {
        let id = null;
        try {
          id = (await res.json())?.id ?? null;
        } catch {
          id = null;
        }
        if (id) console.log(`[email] Resend đã nhận thư id=${id}`);
        return { simulated: false, id };
      }

      lastNetworkError = false;
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= RESEND_MAX_ATTEMPTS) {
        console.warn(`[email] Resend từ chối yêu cầu: HTTP ${res.status}`);
        break;
      }
      await sleep(parseRetryAfterMs(res.headers?.get?.('retry-after'), backoffMs));
    }

    if (lastNetworkError) {
      throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', 'Không thể kết nối dịch vụ gửi email. Hãy thử lại sau.');
    }
    throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', 'Dịch vụ gửi email từ chối yêu cầu. Hãy thử lại sau.');
  }

  return {
    provider,
    simulated: provider !== 'resend',
    send,
  };
}

module.exports = {
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  OTP_COOLDOWN_MS,
  RESET_TTL_MS,
  emailField,
  optionalEmailField,
  otpCodeField,
  resetTokenField,
  maskEmail,
  generateOtpCode,
  hashOtp,
  verifyOtpHash,
  buildPasswordResetEmailHtml,
  buildOtpEmailHtml,
  buildLoginOtpEmailHtml,
  buildShopReceiptEmailHtml,
  createEmailSender,
};
