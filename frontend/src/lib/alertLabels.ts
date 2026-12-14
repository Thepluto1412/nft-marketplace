export type AlertGroup = 'attack' | 'auth' | 'block' | 'admin' | 'system'
export type AlertSeverity = 'high' | 'medium' | 'info'

export interface AlertTypeInfo {
  label: string
  group: AlertGroup
  severity: AlertSeverity
}

const ALERT_TYPE_MAP: Record<string, AlertTypeInfo> = {
  WAF_SQLI: { label: 'SQL Injection', group: 'attack', severity: 'high' },
  WAF_XSS: { label: 'XSS (chèn mã script)', group: 'attack', severity: 'high' },
  WAF_TRAVERSAL: { label: 'Duyệt thư mục', group: 'attack', severity: 'high' },
  WAF_NOSQL: { label: 'NoSQL Injection', group: 'attack', severity: 'high' },
  WAF_PROBE: { label: 'Dò file nhạy cảm', group: 'attack', severity: 'high' },
  WAF_SCANNER: { label: 'Công cụ quét tự động', group: 'attack', severity: 'high' },
  CSRF: { label: 'Giả mạo yêu cầu (CSRF)', group: 'attack', severity: 'high' },
  CSP_VIOLATION: { label: 'Vi phạm CSP', group: 'attack', severity: 'medium' },
  LOGIN_FAILED: { label: 'Đăng nhập sai', group: 'auth', severity: 'medium' },
  TWOFA_FAILED: { label: 'Sai mã 2FA', group: 'auth', severity: 'medium' },
  BRUTE_FORCE: { label: 'Dò mật khẩu', group: 'auth', severity: 'high' },
  PASSWORD_RESET: { label: 'Đặt lại mật khẩu qua email', group: 'auth', severity: 'info' },
  FIAT_BAD_SIGNATURE: { label: 'Webhook VND sai chữ ký', group: 'attack', severity: 'high' },
  FIAT_AMOUNT_MISMATCH: { label: 'Webhook VND lệch số tiền', group: 'attack', severity: 'high' },
  FIAT_UNMATCHED_TRANSFER: { label: 'Chuyển khoản không khớp đơn', group: 'system', severity: 'medium' },
  FIAT_REFUND_REQUIRED: { label: 'Đơn VND cần hoàn tiền', group: 'system', severity: 'medium' },
  RATE_LIMIT: { label: 'Vượt giới hạn tần suất', group: 'block', severity: 'medium' },
  IP_BLOCKED: { label: 'Chặn IP', group: 'block', severity: 'high' },
  ADMIN_ACTION: { label: 'Thao tác quản trị', group: 'admin', severity: 'info' },
  BACKUP: { label: 'Sao lưu dữ liệu', group: 'system', severity: 'info' },
  RESTORE_TEST: { label: 'Kiểm tra phục hồi', group: 'system', severity: 'info' },
}

const ALERT_ACTION_MAP: Record<string, string> = {
  logged: 'Đã ghi lại',
  blocked: 'Đã chặn',
  throttled: 'Đã giới hạn',
  locked: 'Đã khóa',
  captcha: 'Yêu cầu captcha',
  'browser-blocked': 'Trình duyệt đã chặn',
}

export function alertTypeInfo(type: string): AlertTypeInfo {
  return ALERT_TYPE_MAP[type] ?? { label: type, group: 'system', severity: 'info' }
}

export function alertActionLabel(action: string): string {
  return ALERT_ACTION_MAP[action] ?? action
}
