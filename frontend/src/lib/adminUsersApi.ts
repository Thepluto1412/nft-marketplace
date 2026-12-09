import { shortAddr } from './format'
import { apiGet, apiSend } from './http'

export type AdminUserStatusFilter = 'all' | 'active' | 'locked'
export type AdminUserKind = 'password' | 'wallet' | 'oauth'

export interface AdminUser {
  id: string
  kind: AdminUserKind
  username: string | null
  address: string | null
  displayName?: string | null
  kycLevel1Verified?: boolean
  createdAt: string
  lastLoginAt: string | null
  twoFactorEnabled: boolean
  isAdmin: boolean
  locked: { at: string; reason: string } | null
}

export interface AdminUsersResponse {
  items: AdminUser[]
  total: number
  page: number
  limit: number
  counts: { all: number; active: number; locked: number }
}

export function adminListUsers(params: {
  q?: string
  status?: AdminUserStatusFilter
  kind?: AdminUserKind
  page?: number
  limit?: number
}): Promise<AdminUsersResponse> {
  const qs = new URLSearchParams()
  const q = params.q?.trim()
  if (q) qs.set('q', q)
  if (params.status) qs.set('status', params.status)
  if (params.kind) qs.set('kind', params.kind)
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  const str = qs.toString()
  return apiGet<AdminUsersResponse>(str ? `/api/admin/users?${str}` : '/api/admin/users')
}

export function adminLockUser(id: string, reason: string): Promise<{ user: AdminUser }> {
  return apiSend<{ user: AdminUser }>(
    'POST',
    `/api/admin/users/${encodeURIComponent(id)}/lock`,
    { reason },
  )
}

export function adminUnlockUser(id: string): Promise<{ user: AdminUser }> {
  return apiSend<{ user: AdminUser }>(
    'POST',
    `/api/admin/users/${encodeURIComponent(id)}/unlock`,
  )
}

export function adminDeleteUser(id: string, confirm: string): Promise<void> {
  return apiSend<void>('DELETE', `/api/admin/users/${encodeURIComponent(id)}`, { confirm })
}

export function adminUserLabel(u: AdminUser): string {
  if (u.kind !== 'wallet' && u.username) return u.username
  return shortAddr(u.address ?? '')
}
