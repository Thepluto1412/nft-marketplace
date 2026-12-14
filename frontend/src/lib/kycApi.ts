import { apiGet, apiPutBlob, apiSend, apiUrl } from './http'

export type KycStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface MyKyc {
  status: KycStatus
  submittedAt: string | null
  reviewedAt: string | null
  rejectReason: string | null
  draftUploaded: boolean
}

export interface AdminKycItem {
  userId: string
  address: string
  status: 'pending' | 'approved' | 'rejected'
  submittedAt: string | null
  reviewedAt: string | null
  reviewedBy: string | null
  rejectReason: string | null
  fullName: string | null
  birthDate: string | null
  age: number | null
  hasDocument: boolean
}

export const KYC_TX_MESSAGE =
  'Ví này chưa được xác minh KYC (đủ 18 tuổi) nên chưa đúc, niêm yết hay mua NFT được trên website.'
export const KYC_ACTION_NOTE =
  'Ví của bạn chưa được xác minh KYC (đủ 18 tuổi) nên chưa thực hiện được thao tác này trên website.'
export const KYC_CHECK_FAILED_MESSAGE =
  'Chưa kiểm tra được trạng thái KYC của ví. Hãy thử lại sau ít phút.'
export const UNVERIFIED_LABEL = 'Chờ xác minh'
export const UNVERIFIED_NOTE =
  'Người bán chưa hoàn tất xác minh KYC (đủ 18 tuổi) nên tác phẩm này chưa bán được trên website.'
export const UNVERIFIED_SELF_NOTE =
  'Bạn chưa được xác minh KYC nên tác phẩm này chưa bán được trên website. Xác minh xong thì tác phẩm tự mở bán lại.'

const VN_OFFSET_MS = 7 * 3600 * 1000
const BIRTH_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_KYC_AGE = 120

function vnTodayParts(nowMs = Date.now()): { y: number; m: number; d: number } {
  const dt = new Date(nowMs + VN_OFFSET_MS)
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
  }
}

export function vnTodayString(nowMs = Date.now()): string {
  const { y, m, d } = vnTodayParts(nowMs)
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function vnMinBirthDateString(nowMs = Date.now()): string {
  const { y, m, d } = vnTodayParts(nowMs)
  const targetYear = y - MAX_KYC_AGE - 1
  const candidate = new Date(Date.UTC(targetYear, m - 1, d))
  if (candidate.getUTCMonth() + 1 === m && candidate.getUTCDate() === d) {
    candidate.setUTCDate(candidate.getUTCDate() + 1)
  }
  const minY = String(candidate.getUTCFullYear()).padStart(4, '0')
  const minM = String(candidate.getUTCMonth() + 1).padStart(2, '0')
  const minD = String(candidate.getUTCDate()).padStart(2, '0')
  return `${minY}-${minM}-${minD}`
}

export function ageInVietnam(birthDate: string, nowMs = Date.now()): number | null {
  if (!BIRTH_DATE_RE.test(birthDate)) return null
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const check = new Date(Date.UTC(by, bm - 1, bd))
  if (
    check.getUTCFullYear() !== by ||
    check.getUTCMonth() + 1 !== bm ||
    check.getUTCDate() !== bd
  ) {
    return null
  }
  const { y, m, d } = vnTodayParts(nowMs)
  let age = y - by
  if (m < bm || (m === bm && d < bd)) {
    age -= 1
  }
  return age
}

export async function getMyKyc(): Promise<MyKyc> {
  const res = await apiGet<{ kyc: MyKyc }>('/api/me/kyc')
  return res.kyc
}

export async function uploadKycDocument(blob: Blob): Promise<{ uploaded: boolean; size: number }> {
  return apiPutBlob<{ uploaded: boolean; size: number }>('/api/me/kyc/document', blob, 'image/jpeg')
}

export async function submitKyc(input: { fullName: string; birthDate: string }): Promise<MyKyc> {
  const res = await apiSend<{ kyc: MyKyc }>('POST', '/api/me/kyc', {
    fullName: input.fullName,
    birthDate: input.birthDate,
    confirmAdult: true,
    consent: true,
  })
  return res.kyc
}

export async function withdrawKyc(): Promise<void> {
  await apiSend<void>('DELETE', '/api/me/kyc')
}

export interface AdminKycPage {
  items: AdminKycItem[]
  page: number
  limit: number
  total: number
  totalPages: number
}

export function listKycRequests(
  status: 'pending' | 'approved' | 'rejected',
  params?: { page?: number; limit?: number },
): Promise<AdminKycPage> {
  const qs = new URLSearchParams({ status })
  if (params?.page !== undefined) qs.set('page', String(params.page))
  if (params?.limit !== undefined) qs.set('limit', String(params.limit))
  return apiGet<AdminKycPage>(`/api/admin/kyc?${qs.toString()}`)
}

export async function approveKyc(userId: string): Promise<AdminKycItem> {
  const res = await apiSend<{ item: AdminKycItem }>(
    'POST',
    `/api/admin/kyc/${encodeURIComponent(userId)}/approve`,
  )
  return res.item
}

export async function rejectKyc(userId: string, reason: string): Promise<AdminKycItem> {
  const res = await apiSend<{ item: AdminKycItem }>(
    'POST',
    `/api/admin/kyc/${encodeURIComponent(userId)}/reject`,
    { reason },
  )
  return res.item
}

export function kycDocumentUrl(userId: string): string {
  return apiUrl(`/api/admin/kyc/${encodeURIComponent(userId)}/document`)
}
