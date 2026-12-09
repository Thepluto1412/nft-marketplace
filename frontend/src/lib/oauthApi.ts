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
  session_mismatch: 'Phiên đăng nhập không còn hợp lệ để liên kết tài khoản. Hãy đăng nhập lại rồi thử lại.',
  already_linked: 'Tài khoản Google/GitHub này đã được liên kết với một tài khoản khác.',
  account_locked: 'Tài khoản này đang bị khóa bởi quản trị viên.',
  email_exists:
    'Email này đã được xác minh trên một tài khoản khác. Hãy đăng nhập tài khoản đó rồi chọn Liên kết trong trang Tài khoản.',
}

export function oauthStartUrl(
  provider: OAuthProvider,
  options: { mode?: 'login' | 'link'; next?: string; consent?: boolean } = {},
): string {
  const qs = new URLSearchParams()
  if (options.mode) qs.set('mode', options.mode)
  if (options.next) qs.set('next', options.next)
  if (options.consent) qs.set('consent', '1')
  const suffix = qs.toString()
  return apiUrl(`/api/auth/oauth/${provider}/start${suffix ? `?${suffix}` : ''}`)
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
