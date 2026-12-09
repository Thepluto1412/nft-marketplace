import type { AuthUser } from '../context/AuthContext'
import { apiSend } from './http'

export interface TwoFactorQr {
  size: number
  modules: string[]
}

export interface TwoFactorSetupResponse {
  secret: string
  otpauthUrl: string
  qr: TwoFactorQr
}

export interface TwoFactorEnableResponse {
  user: AuthUser
  recoveryCodes: string[]
}

export interface TwoFactorDisableResponse {
  user: AuthUser
}

export function setupTwoFactor(): Promise<TwoFactorSetupResponse> {
  return apiSend<TwoFactorSetupResponse>('POST', '/api/me/2fa/setup')
}

export function enableTwoFactor(code: string): Promise<TwoFactorEnableResponse> {
  return apiSend<TwoFactorEnableResponse>('POST', '/api/me/2fa/enable', { code })
}

export function disableTwoFactor(
  password: string,
  code: string,
): Promise<TwoFactorDisableResponse> {
  return apiSend<TwoFactorDisableResponse>('POST', '/api/me/2fa/disable', {
    password,
    code,
  })
}

export interface TwoFactorChallengeResponse {
  nonce: string
  message: string
  expiresAt: string
}

export function requestDisableChallenge(): Promise<TwoFactorChallengeResponse> {
  return apiSend<TwoFactorChallengeResponse>('POST', '/api/me/2fa/disable/challenge')
}

export function disableTwoFactorWithWallet(
  nonce: string,
  signature: string,
  code: string,
): Promise<TwoFactorDisableResponse> {
  return apiSend<TwoFactorDisableResponse>('POST', '/api/me/2fa/disable', {
    nonce,
    signature,
    code,
  })
}

export function disableTwoFactorWithCode(code: string): Promise<TwoFactorDisableResponse> {
  return apiSend<TwoFactorDisableResponse>('POST', '/api/me/2fa/disable', { code })
}
