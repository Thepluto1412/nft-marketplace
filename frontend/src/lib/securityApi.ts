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
  alerts: SecurityAlert[]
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

export function getAlerts(since?: string, limit = 100): Promise<AlertsResponse> {
  const qs = new URLSearchParams()
  qs.set('since', since ?? '')
  qs.set('limit', String(limit))
  return apiGet<AlertsResponse>(`/api/admin/security/alerts?${qs.toString()}`)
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

export function setMode(mode: SecurityMode): Promise<{ mode: SecurityMode }> {
  return apiSend<{ mode: SecurityMode }>('POST', '/api/admin/security/mode', { mode })
}
