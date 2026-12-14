import { ACTIVE_NETWORK } from '../chain/networks'
import { getCurrentLang } from '../i18n/store'
import type { Lang } from '../i18n/types'

export interface RuntimeConfig {
  chainId: number
  network: string
  contracts: {
    myNft: string
    marketplace: string
  }
  startBlock: number | null
  contractsVerified: boolean
  market: {
    paused: boolean | null
    feeBps: number | null
  }
  protection: {
    mode: string
  }
  faucets: Array<{ name: string; url: string }>
  features: {
    liveEvents: boolean
    walletLogin: boolean
    passwordLogin: boolean
    support: boolean
    reports: boolean
    kyc: boolean
    email?: boolean
    oauthLogin?: boolean
    fiatSandbox?: boolean
  }
  email?: {
    mode: 'mock' | 'resend'
    simulated: boolean
  }
  oauth?: {
    google: boolean
    github: boolean
  }
  captcha?: {
    provider: 'pow' | 'recaptcha'
    siteKey?: string
  }
  fiatSandbox?: {
    vnpay: boolean
    momo: boolean
    bankTransfer?: boolean
    vndPerEth: number
    fulfillmentMode: string
  }
  publicOrigin: string
  syncedToBlock: number | null
}

const FEATURE_KEYS = [
  'liveEvents',
  'walletLogin',
  'passwordLogin',
  'support',
  'reports',
  'kyc',
] as const

let cachedPromise: Promise<RuntimeConfig | null> | null = null

function isValidRuntimeConfig(data: unknown): data is RuntimeConfig {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const obj = data as Record<string, unknown>

  if (typeof obj.chainId !== 'number' || !Number.isFinite(obj.chainId)) return false

  if (!obj.contracts || typeof obj.contracts !== 'object' || Array.isArray(obj.contracts)) {
    return false
  }
  const contracts = obj.contracts as Record<string, unknown>
  if (typeof contracts.myNft !== 'string' || typeof contracts.marketplace !== 'string') {
    return false
  }

  if (typeof obj.contractsVerified !== 'boolean') return false

  if (!obj.features || typeof obj.features !== 'object' || Array.isArray(obj.features)) {
    return false
  }
  const features = obj.features as Record<string, unknown>
  if (!FEATURE_KEYS.every((k) => typeof features[k] === 'boolean')) return false

  if (!Array.isArray(obj.faucets)) return false

  return true
}

export function loadRuntimeConfig(): Promise<RuntimeConfig | null> {
  if (cachedPromise) return cachedPromise

  const base = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '')
  const url = `${base}/api/config`

  cachedPromise = (async () => {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      })
      if (!res.ok) {
        console.warn(`[runtimeConfig] Không tải được cấu hình máy chủ (HTTP ${res.status}).`)
        return null
      }
      const data: unknown = await res.json()
      if (!isValidRuntimeConfig(data)) {
        console.warn('[runtimeConfig] Phản hồi /api/config không đúng định dạng.')
        return null
      }
      return data
    } catch (err) {
      console.warn('[runtimeConfig] Không kết nối được /api/config:', err)
      return null
    }
  })()

  return cachedPromise
}

export function findConfigMismatch(rc: RuntimeConfig, lang: Lang = getCurrentLang()): string[] {
  const issues: string[] = []
  if (rc.chainId !== ACTIVE_NETWORK.chainId) {
    issues.push(
      lang === 'en'
        ? `Server reported chain ID ${rc.chainId}, UI uses ${ACTIVE_NETWORK.chainId}`
        : `Chain ID máy chủ báo ${rc.chainId}, giao diện dùng ${ACTIVE_NETWORK.chainId}`,
    )
  }
  if (rc.contracts.myNft.toLowerCase() !== ACTIVE_NETWORK.myNftAddress.toLowerCase()) {
    issues.push(
      lang === 'en' ? 'MyNFT contract address mismatch' : 'Địa chỉ hợp đồng MyNFT khác nhau',
    )
  }
  if (rc.contracts.marketplace.toLowerCase() !== ACTIVE_NETWORK.marketAddress.toLowerCase()) {
    issues.push(
      lang === 'en'
        ? 'Marketplace contract address mismatch'
        : 'Địa chỉ hợp đồng Marketplace khác nhau',
    )
  }
  return issues
}

export function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' ? raw : null
  } catch {
    return null
  }
}
