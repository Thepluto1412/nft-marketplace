import { apiGet, apiSend } from './http'

export type SecurityMode = 'IDS' | 'IPS'

export interface SecurityAlert {
  id: string
  ts: string
  ip: string | null
  type: string
  sid: string
  message: string
  action: string
  mode: string | null
  evidence: Record<string, string | number | boolean | null> | null
}

export interface BlockedIp {
  ip: string
  reason: string
  source: 'auto' | 'manual'
  createdAt: string
  expiresAt: string | null
  createdBy: string | null
}

export interface AlertsResponse {
  items: SecurityAlert[]
  alerts: SecurityAlert[]
  page: number
  limit: number
  total: number
  totalPages: number
  serverTime: string
}

export interface SecuritySummary {
  mode: SecurityMode
  since: string
  total: number
  blocked: number
  byType: Record<string, number>
  topIps: { ip: string; count: number }[]
  blockedIps: number
}

export function getAlerts(
  params: { since?: string; page?: number; limit?: number } = {},
): Promise<AlertsResponse> {
  const qs = new URLSearchParams()
  if (params.since) qs.set('since', params.since)
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  const s = qs.toString()
  return apiGet<AlertsResponse>(`/api/admin/security/alerts${s ? `?${s}` : ''}`)
}

export function getSummary(): Promise<SecuritySummary> {
  return apiGet<SecuritySummary>('/api/admin/security/summary')
}

export function getBlockedIps(): Promise<{ items: BlockedIp[] }> {
  return apiGet<{ items: BlockedIp[] }>('/api/admin/security/blocked-ips')
}

export function blockIp(
  ip: string,
  minutes: number,
  reason?: string,
): Promise<{ item: BlockedIp }> {
  return apiSend<{ item: BlockedIp }>('POST', '/api/admin/security/blocked-ips', {
    ip,
    minutes,
    reason,
  })
}

export function unblockIp(ip: string): Promise<{ ok: true }> {
  return apiSend<{ ok: true }>('DELETE', `/api/admin/security/blocked-ips/${encodeURIComponent(ip)}`)
}

export interface TelegramStatus {
  configured: boolean
  chatIdSet: boolean
  types: string[]
}

export interface TelegramChatItem {
  chatId: string
  type: string
  title: string | null
  username: string | null
}

export function setMode(mode: SecurityMode): Promise<{ mode: SecurityMode }> {
  return apiSend<{ mode: SecurityMode }>('POST', '/api/admin/security/mode', { mode })
}

export function getTelegramStatus(): Promise<TelegramStatus> {
  return apiGet<TelegramStatus>('/api/admin/security/telegram')
}

export function sendTelegramTest(): Promise<{ ok: boolean }> {
  return apiSend<{ ok: boolean }>('POST', '/api/admin/security/telegram/test')
}

export function findTelegramChats(): Promise<{ items: TelegramChatItem[] }> {
  return apiGet<{ items: TelegramChatItem[] }>('/api/admin/security/telegram/chats')
}
