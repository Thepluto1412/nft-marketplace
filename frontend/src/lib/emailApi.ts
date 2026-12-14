import { apiSend } from './http'
import { getCaptcha } from './pow'
import type { AuthUser } from '../context/AuthContext'

export interface RequestOtpResponse {
  ok: true
  email: string
  expiresInSec: number
  simulated: boolean
  previewCode?: string
  notice?: string
}

export interface ForgotPasswordResponse {
  ok: true
  simulated: boolean
  expiresInSec: number
  message: string
  previewToken?: string
  previewUrl?: string
  notice?: string
}

export function requestEmailOtp(email: string): Promise<RequestOtpResponse> {
  return apiSend<RequestOtpResponse>('POST', '/api/me/email/request-otp', { email })
}

export async function verifyEmailOtp(email: string, code: string): Promise<AuthUser> {
  const res = await apiSend<{ user: AuthUser }>('POST', '/api/me/email/verify-otp', {
    email,
    code,
  })
  return res.user
}

export async function removeMyEmail(password?: string): Promise<AuthUser> {
  const res = await apiSend<{ user: AuthUser }>(
    'DELETE',
    '/api/me/email',
    password !== undefined ? { password } : undefined,
  )
  return res.user
}

export async function requestPasswordReset(
  email: string,
  onStage?: (stage: 'captcha') => void,
  captchaToken?: string,
): Promise<ForgotPasswordResponse> {
  let captchaPayload: unknown
  if (captchaToken !== undefined) {
    captchaPayload = captchaToken
  } else {
    onStage?.('captcha')
    captchaPayload = await getCaptcha('forgot')
  }
  return apiSend<ForgotPasswordResponse>('POST', '/api/auth/password/forgot', {
    email,
    captcha: captchaPayload,
  })
}

export function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<{ ok: true; message: string }> {
  return apiSend<{ ok: true; message: string }>('POST', '/api/auth/password/reset', {
    token,
    newPassword,
  })
}
