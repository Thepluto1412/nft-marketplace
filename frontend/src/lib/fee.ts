export interface FeeSplit {
  feeWei: bigint
  sellerWei: bigint
}

/**
 * Tính tách phí sàn bằng BigInt theo đúng công thức hợp đồng Marketplace:
 * fee = (price * feeBps) / 10_000 (làm tròn xuống), seller = price - fee.
 */
export function splitFee(priceWei: bigint, feeBps: number | bigint): FeeSplit {
  const bps = typeof feeBps === 'bigint' ? feeBps : BigInt(feeBps)
  if (priceWei < 0n || bps < 0n) {
    throw new RangeError('Giá và tỷ lệ phí phải không âm.')
  }
  const feeWei = (priceWei * bps) / 10_000n
  const sellerWei = priceWei - feeWei
  return { feeWei, sellerWei }
}

/**
 * Hiển thị tỷ lệ phí từ basis points (ví dụ 250 -> "2.5%").
 */
export function formatFeePercent(feeBps: number | bigint): string {
  const bps = Number(feeBps)
  const pct = bps / 100
  return Number.isInteger(pct) ? `${pct}%` : `${Number(pct.toFixed(2))}%`
}
