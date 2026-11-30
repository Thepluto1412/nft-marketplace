import { useEffect, useRef, useState } from 'react'
import { dataSource, type MarketStats } from '../data'
import { formatFeePercent } from '../lib/fee'
import { formatEth, formatLot } from '../lib/format'

type StatKey = 'activeListings' | 'floorWei' | 'volumeWei' | 'feeBps' | 'totalMinted' | 'syncedToBlock'

export default function MarketTicker() {
  const [stats, setStats] = useState<MarketStats | null>(null)
  const [flashed, setFlashed] = useState<Partial<Record<StatKey, boolean>>>({})
  const [blockPulsing, setBlockPulsing] = useState(false)
  const [livePhrase, setLivePhrase] = useState('')

  const prevStatsRef = useRef<MarketStats | null>(null)
  const lastEventKeyRef = useRef<string | null>(null)

  useEffect(() => {
    let mounted = true

    const loadStats = async (isInitial: boolean) => {
      try {
        const [nextStats, recent] = await Promise.all([
          dataSource.getStats(),
          dataSource.getActivity({ limit: 1 }).catch(() => []),
        ])
        if (!mounted) return

        const prev = prevStatsRef.current
        if (!isInitial && prev) {
          const changed: Partial<Record<StatKey, boolean>> = {}
          if (prev.activeListings !== nextStats.activeListings) changed.activeListings = true
          if (prev.floorWei !== nextStats.floorWei) changed.floorWei = true
          if (prev.volumeWei !== nextStats.volumeWei) changed.volumeWei = true
          if (prev.feeBps !== nextStats.feeBps) changed.feeBps = true
          if (prev.totalMinted !== nextStats.totalMinted) changed.totalMinted = true
          if (prev.syncedToBlock !== nextStats.syncedToBlock) {
            changed.syncedToBlock = true
            setBlockPulsing(true)
            setTimeout(() => {
              if (mounted) setBlockPulsing(false)
            }, 650)
          }

          if (Object.keys(changed).length > 0) {
            setFlashed(changed)
            setTimeout(() => {
              if (mounted) setFlashed({})
            }, 950)
          }
        }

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

        prevStatsRef.current = nextStats
        setStats(nextStats)
      } catch {
        // Nếu lỗi đọc RPC, giữ nguyên giá trị hiện có hoặc '—'
      }
    }

    void loadStats(true)
    const unsub = dataSource.subscribe(() => {
      void loadStats(false)
    })

    return () => {
      mounted = false
      unsub()
    }
  }, [])

  const blockFormatted = stats ? stats.syncedToBlock.toLocaleString('fr-FR') : '—'

  return (
    <section
      aria-label="Chỉ số thị trường thời gian thực"
      className="w-full min-h-[32px] bg-[var(--panel)] border-b border-[var(--line)] text-xs overflow-hidden"
    >
      {/* Một vùng aria-live ngữ cảnh duy nhất cho cập nhật on-chain (§8b) */}
      <div role="status" aria-atomic="true" className="sr-only">
        {livePhrase}
      </div>

      <div
        tabIndex={0}
        aria-label="Thanh chỉ số thị trường, cuộn ngang để xem đầy đủ"
        className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 flex flex-nowrap items-center divide-x divide-[var(--line)] overflow-x-auto no-scrollbar"
      >
        <div
          title="Số listing đang ở trạng thái active (đã xác minh listings, ownerOf và quyền approve trên chuỗi)"
          className={`flex items-center gap-1.5 pr-3 py-1.5 whitespace-nowrap shrink-0 ${
            flashed.activeListings ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Đang bán</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? stats.activeListings : '—'}
          </span>
        </div>

        <div
          title={
            stats?.floorWei != null
              ? `Giá thấp nhất trong các listing đang bán (${stats.floorWei.toString()} wei)`
              : 'Chưa có tác phẩm nào đang bán'
          }
          className={`flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            flashed.floorWei ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Giá sàn</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats?.floorWei != null ? `${formatEth(stats.floorWei)} ETH` : '—'}
          </span>
        </div>

        <div
          title={
            stats
              ? `Tổng giá các event ItemSold từ khối triển khai (${stats.volumeWei.toString()} wei)`
              : 'Tổng giá các event ItemSold'
          }
          className={`flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            flashed.volumeWei ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Khối lượng</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? `${formatEth(stats.volumeWei)} ETH` : '—'}
          </span>
          {stats && (
            <span className="tabular font-mono text-[var(--muted)]">
              ({stats.salesCount} lượt)
            </span>
          )}
        </div>

        <div
          title="Tỷ lệ phí sàn đọc trực tiếp từ hàm feeBps() của hợp đồng Marketplace"
          className={`flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            flashed.feeBps ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Phí sàn</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? formatFeePercent(stats.feeBps) : '—'}
          </span>
        </div>

        <div
          title="Tổng số NFT đã phát hành theo event Transfer từ địa chỉ 0x0"
          className={`flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            flashed.totalMinted ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Đã mint</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? stats.totalMinted : '—'}
          </span>
        </div>

        <div
          title="Số khối mới nhất đã đồng bộ sự kiện từ RPC"
          className={`flex items-center gap-1.5 pl-3 pr-3 md:pr-0 py-1.5 whitespace-nowrap shrink-0 md:ml-auto ${
            flashed.syncedToBlock ? 'anim-flash-stat' : ''
          }`}
        >
          <span className="text-[var(--muted)]">Khối</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            #{blockFormatted}
          </span>
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full bg-[var(--up)] shrink-0 ${
              blockPulsing ? 'anim-pulse-once' : ''
            }`}
          />
        </div>
      </div>
    </section>
  )
}
