import type { ActivityEvent } from '../data/types'

/**
 * Gộp dòng `transfer` có cùng `txHash` (và `tokenId`) với một dòng `sale`
 * vì giao dịch mua trên sàn sinh cả `ItemSold` lẫn `Transfer`.
 * Chuyển nhượng ngoài sàn (không có `sale` cùng tx) vẫn giữ nguyên.
 */
export function dedupeSaleTransfers<
  T extends Pick<ActivityEvent, 'type' | 'txHash' | 'tokenId'>,
>(events: readonly T[]): T[] {
  const saleKeys = new Set<string>()
  for (const evt of events) {
    if (evt.type === 'sale') {
      saleKeys.add(`${evt.txHash.toLowerCase()}:${evt.tokenId}`)
    }
  }
  if (saleKeys.size === 0) return events.slice()
  return events.filter(
    (evt) =>
      !(evt.type === 'transfer' && saleKeys.has(`${evt.txHash.toLowerCase()}:${evt.tokenId}`)),
  )
}
