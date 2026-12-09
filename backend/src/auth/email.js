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

/**
 * Bộ gửi email không phụ thuộc thư viện ngoài:
 * - 'mock': chế độ mô phỏng cho đồ án/kiểm thử (không gọi mạng ngoài).
 * - 'resend': gửi email thật qua HTTPS API của Resend bằng fetch dựng sẵn của Node.
 */
function createEmailSender({ config, transport = null }) {
  const provider = config?.email?.provider === 'resend' ? 'resend' : 'mock';
  const from = config?.email?.from || 'Atelier <no-reply@atalier.click>';
  const apiKey = config?.email?.resendApiKey || '';

  async function send({ to, subject, text }) {
    if (typeof transport === 'function') {
      await transport({ provider, from, to, subject, text });
      return { simulated: provider !== 'resend' };
    }

    if (provider !== 'resend') {
      return { simulated: true };
    }

    let res;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', 'Không thể kết nối dịch vụ gửi email. Hãy thử lại sau.');
    }

    if (!res.ok) {
      throw new ApiError(502, 'EMAIL_DELIVERY_FAILED', 'Dịch vụ gửi email từ chối yêu cầu. Hãy thử lại sau.');
    }
    return { simulated: false };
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
  otpCodeField,
  resetTokenField,
  maskEmail,
  generateOtpCode,
  hashOtp,
  verifyOtpHash,
  createEmailSender,
};
