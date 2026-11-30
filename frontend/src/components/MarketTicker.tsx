import { useEffect, useRef, useState } from 'react'
import { dataSource, type MarketStats } from '../data'
import { formatEth, formatLot } from '../lib/format'

export default function MarketTicker() {
  const [stats, setStats] = useState<MarketStats | null>(null)
  const [livePhrase, setLivePhrase] = useState('')
  const lastEventKeyRef = useRef<string | null>(null)

  useEffect(() => {
    let mounted = true

    const loadStats = async () => {
      try {
        const [nextStats, recent] = await Promise.all([
          dataSource.getStats(),
          dataSource.getActivity({ limit: 1 }).catch(() => []),
        ])
        if (!mounted) return

        // Thông báo live có ngữ cảnh khi có event mới sau lần tải đầu (§8b)
        const latest = recent[0]
        if (latest) {
          const evtKey = `${latest.txHash}:${latest.logIndex}`
          if (lastEventKeyRef.current !== null && lastEventKeyRef.current !== evtKey) {
            const lot = formatLot(latest.tokenId)
            if (latest.type === 'sale' && latest.priceWei !== undefined) {
              setLivePhrase(`${lot} vừa được bán với giá ${formatEth(latest.priceWei)} ETH.`)
            } else if (latest.type === 'list' && latest.priceWei !== undefined) {
              setLivePhrase(`${lot} vừa được niêm yết với giá ${formatEth(latest.priceWei)} ETH.`)
            } else if (latest.type === 'cancel') {
              setLivePhrase(`${lot} vừa được hủy niêm yết.`)
            } else if (latest.type === 'mint') {
              setLivePhrase(`${lot} vừa được đúc mới trên chuỗi.`)
            }
          }
          lastEventKeyRef.current = evtKey
        }

        setStats(nextStats)
      } catch {
        // Nếu lỗi đọc RPC, giữ nguyên giá trị hiện có hoặc '—'
      }
    }

    void loadStats()
    const unsub = dataSource.subscribe(() => {
      void loadStats()
    })

    return () => {
      mounted = false
      unsub()
    }
  }, [])

  return (
    <section
      aria-label="Chỉ số thị trường"
      className="w-full min-h-[32px] bg-[var(--panel)] border-b border-[var(--hairline)] text-xs overflow-hidden"
    >
      {/* Một vùng aria-live ngữ cảnh duy nhất cho cập nhật on-chain (§8b) */}
      <div role="status" aria-atomic="true" className="sr-only">
        {livePhrase}
      </div>

      <div
        tabIndex={0}
        aria-label="Thanh chỉ số thị trường"
        className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 flex flex-nowrap items-center divide-x divide-[var(--hairline)] overflow-x-auto no-scrollbar"
      >
        <div
          title="Số tác phẩm đang được niêm yết hợp lệ trên chuỗi"
          className="flex items-center gap-1.5 pr-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">Đang bán</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? stats.activeListings : '—'}
          </span>
        </div>

        <div
          title={
            stats?.floorWei != null
              ? `Giá thấp nhất trong các tác phẩm đang bán (${stats.floorWei.toString()} wei)`
              : 'Chưa có tác phẩm nào đang bán'
          }
          className="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">Giá sàn</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats?.floorWei != null ? `${formatEth(stats.floorWei)} ETH` : '—'}
          </span>
        </div>

        <div
          title={
            stats
              ? `Tổng giá trị giao dịch từ khối triển khai: ${stats.salesCount} lượt mua (${stats.volumeWei.toString()} wei)`
              : 'Tổng giá các lượt mua đã hoàn tất'
          }
          className="flex items-center gap-1.5 pl-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">Khối lượng</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? `${formatEth(stats.volumeWei)} ETH` : '—'}
          </span>
        </div>
      </div>
    </section>
  )
}
