import { shortAddr } from './format'
import { apiGet, apiSend } from './http'

export type TicketCategory = 'transaction' | 'account' | 'bug' | 'other'
export type TicketStatus = 'open' | 'answered' | 'closed'
export type ReportReason = 'illegal' | 'copyright' | 'offensive' | 'scam' | 'other'
export type ReportStatus = 'open' | 'resolved' | 'dismissed'

export interface TicketMessage {
  from: 'user' | 'staff'
  body: string
  at: string
}

export interface UserRef {
  kind: 'password' | 'wallet' | 'oauth'
  username: string | null
  address: string | null
}

export interface TicketSummary {
  id: string
  category: TicketCategory
  subject: string
  status: TicketStatus
  createdAt: string
  updatedAt: string
  messageCount: number
  lastFrom: 'user' | 'staff' | null
}

export interface Ticket {
  id: string
  category: TicketCategory
  subject: string
  status: TicketStatus
  createdAt: string
  updatedAt: string
  messages: TicketMessage[]
}

export type AdminTicketSummary = TicketSummary & {
  user: UserRef | null
}

export type AdminTicket = Ticket & {
  user: UserRef | null
}

export interface Report {
  id: string
  tokenId: number
  lot: string
  reason: ReportReason
  details: string | null
  status: ReportStatus
  createdAt: string
  resolvedAt: string | null
  note: string | null
}

export type AdminReport = Report & {
  reporter: UserRef | null
  nftHidden: boolean
}

export interface HiddenNft {
  tokenId: number
  lot: string
  reason: string
  hiddenAt: string
}

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  limit: number
}

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  transaction: 'Giao dịch (mua, bán, rút tiền)',
  account: 'Tài khoản và đăng nhập',
  bug: 'Lỗi giao diện hoặc dữ liệu',
  other: 'Khác',
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Đang chờ trả lời',
  answered: 'Đã trả lời',
  closed: 'Đã đóng',
}

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  illegal: 'Vi phạm pháp luật Việt Nam',
  copyright: 'Xâm phạm quyền tác giả',
  offensive: 'Xúc phạm, thô tục hoặc gây thù ghét',
  scam: 'Lừa đảo hoặc giả mạo',
  other: 'Lý do khác',
}

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Đang chờ xử lý',
  resolved: 'Đã ẩn NFT',
  dismissed: 'Đã xem xét, không ẩn',
}

export const STATUS_BADGE_CLASS: Record<TicketStatus | ReportStatus, string> = {
  open: 'badge badge-warn',
  answered: 'badge badge-accent',
  resolved: 'badge badge-accent',
  closed: 'badge',
  dismissed: 'badge',
}

export const TEXT_LIMITS = {
  subject: { min: 5, max: 120 },
  body: { min: 10, max: 2000 },
  details: { max: 1000, minForOther: 10 },
  note: { min: 5, max: 200 },
} as const

export function userRefLabel(u: UserRef | null): string {
  if (!u) return 'Tài khoản đã xóa'
  if (u.username) return u.username
  return shortAddr(u.address ?? '')
}

/** Cách người gửi đăng nhập: mật khẩu không chứng minh sở hữu ví nào, còn ví đã ký xác nhận lúc đăng nhập. */
export function userRefKindLabel(u: UserRef | null): string {
  if (!u) return ''
  if (u.kind === 'wallet') return 'ví đã ký xác nhận'
  if (u.kind === 'oauth') return 'tài khoản liên kết (OAuth)'
  return 'tài khoản mật khẩu'
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN')
}

function buildQueryPath(base: string, params?: Record<string, string | number | undefined>): string {
  if (!params) return base
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      qs.set(k, String(v))
    }
  }
  const str = qs.toString()
  return str ? `${base}?${str}` : base
}

export function listMyTickets(params?: {
  page?: number
  limit?: number
}): Promise<Paged<TicketSummary> & { totalPages: number }> {
  return apiGet<Paged<TicketSummary> & { totalPages: number }>(
    buildQueryPath('/api/support/tickets', params),
  )
}

export function createTicket(input: {
  category: TicketCategory
  subject: string
  body: string
}): Promise<{ ticket: Ticket }> {
  return apiSend<{ ticket: Ticket }>('POST', '/api/support/tickets', input)
}

export function getMyTicket(id: string): Promise<{ ticket: Ticket }> {
  return apiGet<{ ticket: Ticket }>(`/api/support/tickets/${encodeURIComponent(id)}`)
}

export function replyMyTicket(id: string, body: string): Promise<{ ticket: Ticket }> {
  return apiSend<{ ticket: Ticket }>(
    'POST',
    `/api/support/tickets/${encodeURIComponent(id)}/messages`,
    { body },
  )
}

export function closeMyTicket(id: string): Promise<{ ticket: Ticket }> {
  return apiSend<{ ticket: Ticket }>(
    'POST',
    `/api/support/tickets/${encodeURIComponent(id)}/close`,
  )
}

export function listMyReports(): Promise<{ items: Report[] }> {
  return apiGet<{ items: Report[] }>('/api/reports')
}

export function createReport(input: {
  tokenId: number
  reason: ReportReason
  details?: string
}): Promise<{ report: Report }> {
  return apiSend<{ report: Report }>('POST', '/api/reports', input)
}

export function adminListTickets(params?: {
  status?: TicketStatus | ''
  page?: number
  limit?: number
}): Promise<Paged<AdminTicketSummary>> {
  return apiGet<Paged<AdminTicketSummary>>(buildQueryPath('/api/admin/tickets', params))
}

export function adminGetTicket(id: string): Promise<{ ticket: AdminTicket }> {
  return apiGet<{ ticket: AdminTicket }>(`/api/admin/tickets/${encodeURIComponent(id)}`)
}

export function adminReplyTicket(id: string, body: string): Promise<{ ticket: AdminTicket }> {
  return apiSend<{ ticket: AdminTicket }>(
    'POST',
    `/api/admin/tickets/${encodeURIComponent(id)}/messages`,
    { body },
  )
}

export function adminCloseTicket(id: string): Promise<{ ticket: AdminTicket }> {
  return apiSend<{ ticket: AdminTicket }>(
    'POST',
    `/api/admin/tickets/${encodeURIComponent(id)}/close`,
  )
}

export function adminListReports(params?: {
  status?: ReportStatus | ''
  page?: number
  limit?: number
}): Promise<Paged<AdminReport>> {
  return apiGet<Paged<AdminReport>>(buildQueryPath('/api/admin/reports', params))
}

export function adminResolveReport(
  id: string,
  input: { action: 'hide' | 'dismiss'; note: string },
): Promise<{ report: AdminReport }> {
  return apiSend<{ report: AdminReport }>(
    'POST',
    `/api/admin/reports/${encodeURIComponent(id)}/resolve`,
    input,
  )
}

export function adminListHidden(): Promise<{ items: HiddenNft[] }> {
  return apiGet<{ items: HiddenNft[] }>('/api/admin/hidden')
}

export function adminHideNft(input: {
  tokenId: number
  reason: string
}): Promise<{ hidden: HiddenNft }> {
  return apiSend<{ hidden: HiddenNft }>('POST', '/api/admin/hidden', input)
}

export function adminUnhideNft(tokenId: number): Promise<void> {
  return apiSend<void>('DELETE', `/api/admin/hidden/${encodeURIComponent(String(tokenId))}`)
}
