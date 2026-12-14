import { apiGet, apiSend } from './http'
import type { BankTransferDetails } from './fiatApi'
import type { UserRef } from './supportApi'
import type { EventTicketInput, GameItemInput, MusicCoverInput } from './templateArt'
import type { MotifId } from '../art/diaHinh'

export type VndItemArt =
  | { kind: 'motif'; motifId: MotifId; seed: number }
  | ({ kind: 'game' } & GameItemInput)
  | ({ kind: 'ticket' } & EventTicketInput)
  | ({ kind: 'music' } & MusicCoverInput)

export interface VndShopItem {
  id: string
  name: string
  subtitle: string
  category: string
  description: string
  priceVnd: number
  priceUsd?: string | null
  priceWei: string
  stock: number
  sold: number
  offChain: true
  art: VndItemArt
}

export type VndShopProvider = 'bank_transfer' | 'vnpay' | 'momo' | 'paypal' | 'sepolia_eth'

export type VndShopOrderStatus =
  | 'pending'
  | 'paid_processing'
  | 'completed'
  | 'refund_required'
  | 'refunded'
  | 'failed'
  | 'cancelled'

export interface VndShopOrder {
  id: string
  itemId: string
  itemName: string
  art: VndItemArt
  provider: VndShopProvider
  simulated?: boolean
  offChain: true
  amountVnd: number
  currency?: 'VND' | 'USD'
  amountUsd?: string | null
  testMode?: boolean
  payToAddress: string | null
  expectedWei: string | null
  txHash: string | null
  bankTransfer?: BankTransferDetails | null
  status: VndShopOrderStatus
  claimCode: string | null
  statusNote: string | null
  refundReason: string | null
  refundNote?: string | null
  createdAt: string | null
  paidAt: string | null
  refundedAt?: string | null
  expiresAt: string | null
}

export interface AdminShopOrder extends VndShopOrder {
  providerTxId: string | null
  providerCode: string | null
  paypalCaptureId?: string | null
  user: UserRef | null
}

export interface SepayStatusSummary {
  lastSeenAt: string | null
  lastOutcome: string | null
  unmatched30d: number
}

export interface AdminShopOrdersResponse {
  items: AdminShopOrder[]
  page: number
  limit: number
  total: number
  totalPages: number
  sepay: SepayStatusSummary
}

export interface VndShopPaypalInfo {
  env: 'sandbox' | 'live'
  vndPerUsd: number
}

export interface VndShopMethods {
  bankTransfer?: boolean
  vnpay: boolean
  momo: boolean
  paypal?: boolean
  sepoliaEth: boolean
}

export const SHOP_PROVIDER_LABELS: Record<VndShopProvider, string> = {
  bank_transfer: 'Chuyển khoản ngân hàng (VietQR)',
  vnpay: 'VNPay (cổng sandbox)',
  momo: 'MoMo (cổng sandbox)',
  paypal: 'PayPal',
  sepolia_eth: 'Ví ETH Sepolia (MetaMask)',
}

export const SHOP_ORDER_BADGE: Record<VndShopOrderStatus, { label: string; className: string }> = {
  pending: { label: 'Chờ thanh toán', className: 'badge badge-warn' },
  paid_processing: { label: 'Đang xử lý', className: 'badge badge-accent' },
  completed: { label: 'Đã sở hữu', className: 'badge badge-up' },
  refund_required: { label: 'Cần hoàn tiền', className: 'badge badge-down' },
  refunded: { label: 'Đã hoàn tiền', className: 'badge' },
  failed: { label: 'Thất bại', className: 'badge badge-down' },
  cancelled: { label: 'Đã hủy', className: 'badge' },
}

export function fetchVndShopItems(category?: string): Promise<{
  items: VndShopItem[]
  vndPerEth?: number
  paypal?: VndShopPaypalInfo | null
  methods: VndShopMethods
}> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return apiGet(`/api/shop/items${qs}`)
}

export interface MyVndOrdersPage {
  items: VndShopOrder[]
  page: number
  limit: number
  total: number
  totalPages: number
  counts?: {
    all: number
    completed: number
    pending: number
  }
}

export function fetchMyVndOrders(params?: {
  page?: number
  limit?: number
  status?: VndShopOrderStatus | ''
}): Promise<MyVndOrdersPage> {
  const qs = new URLSearchParams()
  if (params?.page !== undefined) qs.set('page', String(params.page))
  if (params?.limit !== undefined) qs.set('limit', String(params.limit))
  if (params?.status) qs.set('status', params.status)
  const s = qs.toString()
  return apiGet<MyVndOrdersPage>(`/api/shop/orders${s ? `?${s}` : ''}`)
}

export async function getVndShopOrder(orderId: string): Promise<VndShopOrder> {
  const res = await apiGet<{ order: VndShopOrder }>(
    `/api/shop/orders/${encodeURIComponent(orderId)}`,
  )
  return res.order
}

export function createVndShopOrder(
  itemId: string,
  provider: VndShopProvider,
): Promise<{ order: VndShopOrder; payUrl?: string }> {
  return apiSend('POST', '/api/shop/orders', { itemId, provider })
}

export async function verifyVndShopEthOrder(
  orderId: string,
  txHash: string,
): Promise<VndShopOrder> {
  const res = await apiSend<{ order: VndShopOrder }>(
    'POST',
    `/api/shop/orders/${encodeURIComponent(orderId)}/verify-eth`,
    { txHash },
  )
  return res.order
}

export function retryPaypalCapture(
  orderId: string,
): Promise<{ order: VndShopOrder; paypalResult?: string }> {
  return apiSend('POST', `/api/shop/orders/${encodeURIComponent(orderId)}/paypal-capture`)
}

export async function cancelVndShopOrder(orderId: string): Promise<VndShopOrder> {
  const res = await apiSend<{ order: VndShopOrder }>(
    'POST',
    `/api/shop/orders/${encodeURIComponent(orderId)}/cancel`,
  )
  return res.order
}

export function adminListShopOrders(params: {
  status?: string
  provider?: string
  page?: number
  limit?: number
}): Promise<AdminShopOrdersResponse> {
  const qs = new URLSearchParams()
  if (params.status) qs.set('status', params.status)
  if (params.provider) qs.set('provider', params.provider)
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  const s = qs.toString()
  return apiGet<AdminShopOrdersResponse>(`/api/admin/shop-orders${s ? `?${s}` : ''}`)
}

export async function adminConfirmShopOrderPaid(
  orderId: string,
  note: string,
): Promise<AdminShopOrder> {
  const res = await apiSend<{ order: AdminShopOrder }>(
    'POST',
    `/api/admin/shop-orders/${encodeURIComponent(orderId)}/confirm-paid`,
    { note },
  )
  return res.order
}

export async function adminMarkShopOrderRefunded(
  orderId: string,
  note: string,
): Promise<AdminShopOrder> {
  const res = await apiSend<{ order: AdminShopOrder }>(
    'POST',
    `/api/admin/shop-orders/${encodeURIComponent(orderId)}/mark-refunded`,
    { note },
  )
  return res.order
}
