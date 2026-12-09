import { apiGet, apiSend } from './http'
import type { UserRef } from './supportApi'

export type FiatProvider = 'vnpay' | 'momo' | 'bank_transfer' | 'demo' | 'demo_vietqr'

export interface BankTransferDetails {
  bankBin: string
  bankName: string
  accountNumber: string
  accountName: string
  transferCode: string
  qrPayload?: string
  qrDataUri: string
}

export type FiatOrderStatus =
  | 'pending'
  | 'paid_processing'
  | 'awaiting_settlement'
  | 'refund_required'
  | 'refunded'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface FiatOrder {
  id: string
  provider: FiatProvider
  sandbox: true
  simulated?: boolean
  fulfillmentMode: string
  tokenId: number
  lot: string
  priceWei: string
  amountVnd: number
  vndPerEth: number
  seller: string
  recipientAddress: string
  status: FiatOrderStatus
  providerTxId: string | null
  statusNote: string | null
  refundReason: string | null
  refundNote: string | null
  settlementTxHash: string | null
  bankTransfer?: BankTransferDetails | null
  createdAt: string | null
  expiresAt: string | null
  paidAt: string | null
  refundedAt: string | null
}

export interface AdminFiatOrder extends FiatOrder {
  user: UserRef | null
}

export const FIAT_PROVIDER_LABELS: Record<FiatProvider, string> = {
  vnpay: 'VNPay (sandbox)',
  momo: 'MoMo (sandbox)',
  bank_transfer: 'Chuyển khoản ngân hàng (VietQR)',
  demo: 'Thanh toán thử VND (mô phỏng)',
  demo_vietqr: 'Chuyển khoản VietQR (mô phỏng)',
}

export const FIAT_STATUS_BADGE: Record<FiatOrderStatus, { label: string; className: string }> = {
  pending: { label: 'Chờ thanh toán', className: 'badge badge-warn' },
  paid_processing: { label: 'Đang kiểm tra', className: 'badge badge-accent' },
  awaiting_settlement: { label: 'Đã nhận tiền thử (chờ trên chuỗi)', className: 'badge badge-accent' },
  refund_required: { label: 'Cần hoàn tiền', className: 'badge badge-down' },
  refunded: { label: 'Đã hoàn tiền', className: 'badge' },
  completed: { label: 'Hoàn tất', className: 'badge badge-up' },
  failed: { label: 'Thất bại', className: 'badge badge-down' },
  cancelled: { label: 'Đã hủy', className: 'badge' },
}

const WEI_PER_ETH = 10n ** 18n

export function estimateVnd(priceWei: bigint, vndPerEth: number): number {
  const rate = BigInt(Math.max(1, Math.floor(vndPerEth)))
  const roundedUp = (priceWei * rate + WEI_PER_ETH - 1n) / WEI_PER_ETH
  const min = 10_000n
  return Number(roundedUp < min ? min : roundedUp)
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`
}

export function createFiatOrder(input: {
  tokenId: number
  provider: FiatProvider
  recipientAddress?: string
}): Promise<{ order: FiatOrder; payUrl?: string | null }> {
  return apiSend<{ order: FiatOrder; payUrl?: string | null }>('POST', '/api/payments/fiat/orders', {
    tokenId: input.tokenId,
    provider: input.provider,
    ...(input.recipientAddress ? { recipientAddress: input.recipientAddress } : {}),
  })
}

export async function simulateMyFiatOrder(
  orderId: string,
  outcome: 'paid' | 'failed',
): Promise<FiatOrder> {
  const res = await apiSend<{ order: FiatOrder }>(
    'POST',
    `/api/payments/fiat/orders/${encodeURIComponent(orderId)}/simulate`,
    { outcome },
  )
  return res.order
}

export async function listMyFiatOrders(): Promise<FiatOrder[]> {
  const res = await apiGet<{ items: FiatOrder[] }>('/api/payments/fiat/orders')
  return res.items
}

export async function getMyFiatOrder(orderId: string): Promise<FiatOrder> {
  const res = await apiGet<{ order: FiatOrder }>(
    `/api/payments/fiat/orders/${encodeURIComponent(orderId)}`,
  )
  return res.order
}

export async function cancelMyFiatOrder(orderId: string): Promise<FiatOrder> {
  const res = await apiSend<{ order: FiatOrder }>(
    'POST',
    `/api/payments/fiat/orders/${encodeURIComponent(orderId)}/cancel`,
  )
  return res.order
}

export function adminListFiatOrders(params: {
  status?: string
  page?: number
  limit?: number
}): Promise<{ items: AdminFiatOrder[]; total: number; page: number; limit: number }> {
  const qs = new URLSearchParams()
  if (params.status) qs.set('status', params.status)
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  const s = qs.toString()
  return apiGet(`/api/admin/fiat-orders${s ? `?${s}` : ''}`)
}

export async function adminMarkFiatRefunded(
  orderId: string,
  note: string,
): Promise<AdminFiatOrder> {
  const res = await apiSend<{ order: AdminFiatOrder }>(
    'POST',
    `/api/admin/fiat-orders/${encodeURIComponent(orderId)}/mark-refunded`,
    { note },
  )
  return res.order
}
