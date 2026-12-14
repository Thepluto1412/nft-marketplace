import { apiGet, apiSend, apiUrl } from './http'
import type { AuthUser } from '../context/AuthContext'

export type OAuthProvider = 'google' | 'github'

export const OAUTH_PROVIDER_LABELS: Record<OAuthProvider, string> = {
  google: 'Google',
  github: 'GitHub',
}

export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  not_configured: 'Nhà cung cấp đăng nhập này chưa được cấu hình khóa trên máy chủ.',
  invalid_state: 'Phiên xác thực đã hết hạn hoặc không hợp lệ (chống giả mạo CSRF). Hãy thử lại.',
  cancelled: 'Bạn đã hủy bước xác nhận đăng nhập.',
  provider_error: 'Nhà cung cấp đăng nhập trả về lỗi. Hãy thử lại sau.',
  exchange_failed: 'Không lấy được thông tin tài khoản từ nhà cung cấp. Hãy thử lại.',
  provider_unavailable:
    'Google hoặc GitHub đang phản hồi chậm nên chưa hoàn tất được. Đợi vài phút rồi thử lại; bạn không cần cấp quyền lại từ đầu.',
  session_mismatch: 'Phiên đăng nhập không còn hợp lệ để liên kết tài khoản. Hãy đăng nhập lại rồi thử lại.',
  already_linked: 'Tài khoản Google/GitHub này đã được liên kết với một tài khoản khác.',
  account_locked: 'Tài khoản này đang bị khóa bởi quản trị viên.',
  email_exists:
    'Email này đã được xác minh trên một tài khoản khác. Hãy đăng nhập tài khoản đó rồi chọn Liên kết trong trang Tài khoản.',
  admin_not_allowed: 'Tài khoản chủ sàn chỉ đăng nhập bằng ví.',
  rate_limited:
    'Mạng của bạn vừa gửi quá nhiều lượt đăng nhập bằng Google/GitHub. Hãy đợi khoảng một phút rồi thử lại.',
  server_error: 'Hệ thống gặp sự cố tạm thời khi xử lý đăng nhập liên kết. Hãy thử lại sau.',
}

export function oauthStartUrl(
  provider: OAuthProvider,
  options: { mode?: 'login'; next?: string } = {},
): string {
  const qs = new URLSearchParams()
  if (options.mode) qs.set('mode', options.mode)
  if (options.next) qs.set('next', options.next)
  const suffix = qs.toString()
  return apiUrl(`/api/auth/oauth/${provider}/start${suffix ? `?${suffix}` : ''}`)
}

export function startOAuthLink(
  provider: OAuthProvider,
  input: { code?: string; next?: string } = {},
): Promise<{ url: string }> {
  return apiSend<{ url: string }>('POST', `/api/me/oauth/${provider}/link`, {
    ...(input.code ? { code: input.code } : {}),
    ...(input.next ? { next: input.next } : {}),
  })
}

export function fetchPendingOAuthTwoFactor(): Promise<{ ticket: string; expiresInSec: number }> {
  return apiGet<{ ticket: string; expiresInSec: number }>('/api/auth/oauth/pending-2fa')
}

export interface PendingOAuthSignup {
  provider: OAuthProvider
  displayName: string | null
  emailMasked: string | null
  next: string
}

export function fetchPendingOAuthSignup(): Promise<PendingOAuthSignup> {
  return apiGet<PendingOAuthSignup>('/api/auth/oauth/pending-signup')
}

export function completeOAuthSignup(input: {
  consentTerms: true
  consentPrivacy: true
}): Promise<{ user: AuthUser; next: string }> {
  return apiSend<{ user: AuthUser; next: string }>('POST', '/api/auth/oauth/complete-signup', input)
}

export async function unlinkOAuthProvider(provider: OAuthProvider): Promise<AuthUser> {
  const res = await apiSend<{ user: AuthUser }>('DELETE', `/api/me/oauth/${provider}`)
  return res.user
}
