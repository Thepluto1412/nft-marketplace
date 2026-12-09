import { apiGet, apiSend } from './http'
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
  stock: number
  sold: number
  offChain: true
  art: VndItemArt
}

export type VndShopProvider = 'demo' | 'vnpay' | 'momo'

export type VndShopOrderStatus =
  | 'pending'
  | 'paid_processing'
  | 'completed'
  | 'refund_required'
  | 'failed'
  | 'cancelled'

export interface VndShopOrder {
  id: string
  itemId: string
  itemName: string
  art: VndItemArt
  provider: VndShopProvider
  simulated: boolean
  offChain: true
  amountVnd: number
  status: VndShopOrderStatus
  claimCode: string | null
  statusNote: string | null
  refundReason: string | null
  createdAt: string | null
  paidAt: string | null
  expiresAt: string | null
}

export interface VndShopMethods {
  demo: boolean
  vnpay: boolean
  momo: boolean
}

export const SHOP_PROVIDER_LABELS: Record<VndShopProvider, string> = {
  demo: 'Thanh toán thử (mô phỏng)',
  vnpay: 'VNPay (thử nghiệm)',
  momo: 'MoMo (thử nghiệm)',
}

export const SHOP_ORDER_BADGE: Record<VndShopOrderStatus, { label: string; className: string }> = {
  pending: { label: 'Chờ thanh toán', className: 'badge badge-warn' },
  paid_processing: { label: 'Đang xử lý', className: 'badge badge-accent' },
  completed: { label: 'Đã sở hữu', className: 'badge badge-up' },
  refund_required: { label: 'Cần hoàn tiền', className: 'badge badge-down' },
  failed: { label: 'Thất bại', className: 'badge badge-down' },
  cancelled: { label: 'Đã hủy', className: 'badge' },
}

export function fetchVndShopItems(
  category?: string,
): Promise<{ items: VndShopItem[]; methods: VndShopMethods }> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return apiGet(`/api/shop/items${qs}`)
}

export async function fetchMyVndOrders(): Promise<VndShopOrder[]> {
  const res = await apiGet<{ items: VndShopOrder[] }>('/api/shop/orders')
  return res.items
}

export function createVndShopOrder(
  itemId: string,
  provider: VndShopProvider,
): Promise<{ order: VndShopOrder; payUrl?: string }> {
  return apiSend('POST', '/api/shop/orders', { itemId, provider })
}

export async function simulateVndShopOrder(
  orderId: string,
  outcome: 'paid' | 'failed',
): Promise<VndShopOrder> {
  const res = await apiSend<{ order: VndShopOrder }>(
    'POST',
    `/api/shop/orders/${encodeURIComponent(orderId)}/simulate`,
    { outcome },
  )
  return res.order
}

export async function cancelVndShopOrder(orderId: string): Promise<VndShopOrder> {
  const res = await apiSend<{ order: VndShopOrder }>(
    'POST',
    `/api/shop/orders/${encodeURIComponent(orderId)}/cancel`,
  )
  return res.order
}
