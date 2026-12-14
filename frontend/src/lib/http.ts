import { getCurrentLang } from '../i18n/store'

export const SECURITY_BLOCK_EVENT = 'atelier:security-block'

export interface SecurityBlockDetail {
  code: 'IP_BLOCKED' | 'WAF_BLOCKED'
  message: string
  retryAfterSec?: number
}

export function emitSecurityBlock(detail: SecurityBlockDetail): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<SecurityBlockDetail>(SECURITY_BLOCK_EVENT, { detail }))
}

export interface ApiErrorDetail {
  field: string
  message: string
}

export class ApiRequestError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: ApiErrorDetail[]
  readonly retryAfterSec?: number

  constructor(
    status: number,
    message: string,
    code?: string,
    details?: ApiErrorDetail[],
    retryAfterSec?: number,
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.details = details
    this.retryAfterSec = retryAfterSec
  }
}

export function apiUrl(path: string): string {
  const base = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '')
  return `${base}${path}`
}

async function parseErrorAndThrow(res: Response): Promise<never> {
  let message =
    getCurrentLang() === 'en' ? `Server error (${res.status})` : `Lỗi máy chủ (${res.status})`
  let code: string | undefined
  let details: ApiErrorDetail[] | undefined

  const rawRetry = res.headers.get('Retry-After')
  const retryAfterSec =
    rawRetry !== null && /^\d+$/.test(rawRetry.trim()) ? Number(rawRetry.trim()) : undefined

  try {
    const body = (await res.json()) as {
      error?: {
        code?: string
        message?: string
        details?: ApiErrorDetail[]
      }
    }
    if (body?.error?.message) message = body.error.message
    if (body?.error?.code) code = body.error.code
    if (Array.isArray(body?.error?.details)) details = body.error.details
  } catch {
    // Giữ thông báo mặc định nếu phản hồi không phải JSON
  }

  if (code === 'IP_BLOCKED' || code === 'WAF_BLOCKED') {
    emitSecurityBlock({ code, message, retryAfterSec })
  }

  throw new ApiRequestError(res.status, message, code, details, retryAfterSec)
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (res.status === 204) {
    return undefined as T
  }
  if (!res.ok) {
    return parseErrorAndThrow(res)
  }
  return (await res.json()) as T
}

export async function apiSend<T>(
  method: 'POST' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers,
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }

  const res = await fetch(apiUrl(path), init)
  if (res.status === 204) {
    return undefined as T
  }
  if (!res.ok) {
    return parseErrorAndThrow(res)
  }
  return (await res.json()) as T
}

export async function apiPutBlob<T>(
  path: string,
  blob: Blob,
  contentType: string,
): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': contentType,
    },
    body: blob,
  })
  if (res.status === 204) {
    return undefined as T
  }
  if (!res.ok) {
    return parseErrorAndThrow(res)
  }
  return (await res.json()) as T
}
