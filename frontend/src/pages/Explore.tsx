import { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, ExternalLink, ArrowUpDown, Loader2, Wallet, AlertTriangle } from 'lucide-react'
import GenerativeArt from '../components/GenerativeArt'
import {
  dataSource,
  type ActivityEvent,
  type MarketStats,
  type NftItem,
  type SyncProgress,
} from '../data'
import {
  getMyNftAddress,
  getReadMarketContract,
  getWriteMarketContract,
} from '../chain/contracts'
import { decodeErrorText } from '../chain/errors'
import { ACTIVE_NETWORK, addrLink, txLink } from '../chain/networks'
import { getReadProvider } from '../chain/provider'
import { splitFee } from '../lib/fee'
import { formatEth, formatEthExact, formatLot, ipfsUrl, shortAddr } from '../lib/format'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useTx } from '../hooks/useTx'
import TxStatusBanner from '../components/TxStatusBanner'

type Filter = 'all' | 'listed' | 'unlisted' | 'mine'
type SortColumn = 'tokenId' | 'price' | 'lastSold' | 'priceChange'
type SortOrder = 'asc' | 'desc'

function computePriceChange(item: NftItem): {
  value: number
  formatted: string
  isPositive: boolean
} | null {
  if (!item.listing || !item.lastSale || item.lastSale.priceWei <= 0n) return null
  const diffBps = Number(
    ((item.listing.priceWei - item.lastSale.priceWei) * 1000n) / item.lastSale.priceWei,
  )
  const pct = diffBps / 10
  return {
    value: pct,
    formatted: pct >= 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`,
    isPositive: pct >= 0,
  }
}

function formatActivitySummary(evt: ActivityEvent): string {
  const lot = formatLot(evt.tokenId)
  if (evt.type === 'sale' && evt.priceWei !== undefined) {
    return `Khớp lệnh ${lot} giá ${formatEthExact(evt.priceWei)} ETH`
  }
  if (evt.type === 'list' && evt.priceWei !== undefined) {
    return `Niêm yết ${lot} giá ${formatEthExact(evt.priceWei)} ETH`
  }
  if (evt.type === 'cancel') {
    return `Hủy niêm yết ${lot}`
  }
  if (evt.type === 'mint') {
    return `Đúc ${lot}`
  }
  return `Chuyển quyền ${lot}`
}

export default function Explore() {
  const navigate = useNavigate()
  const { address, signer, balanceWei, isWrongNetwork, connect, switchNetwork } = useWallet()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()
  const { setCelebrationLot } = useToast()
  const { run, state: txState, isBusy } = useTx()

  const [tokens, setTokens] = useState<NftItem[]>([])
  const [stats, setStats] = useState<MarketStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null)

  // Sắp xếp
  const [sortCol, setSortCol] = useState<SortColumn>('tokenId')
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc')

  // Ước tính gas cho bảng mua nhanh (không có giá trị giả mặc định)
  const [estimatedGasFee, setEstimatedGasFee] = useState<string>('—')

  const searchInputRef = useRef<HTMLInputElement>(null)

  // 1. Tải danh sách token, thống kê và sự kiện qua DataSource
  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    setError(null)
    try {
      const [listingPage, recentEvents, marketStats] = await Promise.all([
        dataSource.getListings({ status: 'all' }),
        dataSource.getActivity({ limit: 12 }),
        dataSource.getStats(),
      ])

      const tokenData = listingPage.items
      setTokens(tokenData)
      setEvents(recentEvents)
      setStats(marketStats)

      // Mặc định chọn token đầu tiên đang niêm yết hợp lệ hoặc token đầu tiên
      setSelectedTokenId((prev) => {
        if (prev !== null && tokenData.some((t) => t.tokenId === prev)) return prev
        const firstListed = tokenData.find((t) => t.listing?.status === 'active')
        return firstListed ? firstListed.tokenId : tokenData[0]?.tokenId ?? null
      })
    } catch (err) {
      if (!isSilent) {
        setError(decodeErrorText(err))
      }
    } finally {
      if (!isSilent) setLoading(false)
    }
  }, [])

  // Tải lần đầu và lắng nghe cập nhật block (gom tối đa 12s trong ChainDataSource)
  useEffect(() => {
    document.title = "Thị trường — Atelier d'Art"
    const unsubProgress = dataSource.onSyncProgress((p) => setSyncProgress(p))
    loadData(false)
    const unsubData = dataSource.subscribe(() => {
      loadData(true)
    })

    return () => {
      unsubProgress()
      unsubData()
    }
  }, [loadData])

  // Lấy đối tượng token đang chọn
  const selectedToken = tokens.find((t) => t.tokenId === selectedTokenId) ?? null

  // 2. Ước tính gas thực tế khi chọn token khác (lỗi -> '—', không bịa số)
  useEffect(() => {
    if (!selectedToken || selectedToken.listing?.status !== 'active') {
      setEstimatedGasFee('—')
      return
    }
    let cancelled = false
    const listing = selectedToken.listing
    const mkt = signer ? getWriteMarketContract(signer) : getReadMarketContract()
    const provider = getReadProvider()

    Promise.all([
      mkt.buyItem.estimateGas(getMyNftAddress(), selectedToken.tokenId, {
        value: listing.priceWei,
      }),
      provider.getFeeData(),
    ])
      .then(([gasEst, feeData]) => {
        if (cancelled) return
        if (!feeData.gasPrice) {
          setEstimatedGasFee('—')
          return
        }
        setEstimatedGasFee(`~${formatEth(gasEst * feeData.gasPrice, 5)} ETH`)
      })
      .catch(() => {
        if (!cancelled) setEstimatedGasFee('—')
      })

    return () => {
      cancelled = true
    }
  }, [selectedToken, signer])

  // 3. Phím tắt giao dịch chuyên nghiệp: /, J, K, Enter, Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'

      if (e.key === '/' && !isInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      if (e.key === 'Escape') {
        if (isInput) searchInputRef.current?.blur()
        return
      }

      if (!isInput && tokens.length > 0) {
        if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedTokenId((prev) => {
            if (prev === null) return tokens[0].tokenId
            const idx = tokens.findIndex((t) => t.tokenId === prev)
            const nextIdx = Math.min(tokens.length - 1, idx + 1)
            return tokens[nextIdx].tokenId
          })
        } else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedTokenId((prev) => {
            if (prev === null) return tokens[0].tokenId
            const idx = tokens.findIndex((t) => t.tokenId === prev)
            const prevIdx = Math.max(0, idx - 1)
            return tokens[prevIdx].tokenId
          })
        } else if (e.key === 'Enter' && selectedTokenId !== null) {
          navigate(`/nft/${selectedTokenId}`)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [tokens, selectedTokenId, navigate])

  // 4. Lọc và sắp xếp tác phẩm
  const filteredTokens = tokens
    .filter((t) => {
      if (filter === 'listed') return t.listing?.status === 'active'
      if (filter === 'unlisted') return !t.listing
      if (filter === 'mine') return address && t.owner.toLowerCase() === address.toLowerCase()
      return true
    })
    .filter((t) => {
      if (!query.trim()) return true
      const q = query.toLowerCase()
      return (
        t.meta?.name?.toLowerCase().includes(q) ||
        t.lot.toLowerCase().includes(q) ||
        String(t.tokenId).includes(q) ||
        t.owner.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      let comp = 0
      if (sortCol === 'tokenId') {
        comp = a.tokenId - b.tokenId
      } else if (sortCol === 'price') {
        const pA = a.listing?.priceWei ?? 0n
        const pB = b.listing?.priceWei ?? 0n
        comp = pA < pB ? -1 : pA > pB ? 1 : 0
      } else if (sortCol === 'lastSold') {
        const pA = a.lastSale?.priceWei ?? 0n
        const pB = b.lastSale?.priceWei ?? 0n
        comp = pA < pB ? -1 : pA > pB ? 1 : 0
      } else if (sortCol === 'priceChange') {
        const vA = computePriceChange(a)?.value ?? -999999
        const vB = computePriceChange(b)?.value ?? -999999
        comp = vA - vB
      }
      return sortOrder === 'asc' ? comp : -comp
    })

  // 5. Chỉ số on-chain thật từ MarketStats
  const activeListedTokens = tokens.filter((t) => t.listing?.status === 'active')
  const uniqueOwners = new Set(tokens.map((t) => t.owner.toLowerCase())).size

  // 6. Xử lý Mua nhanh trực tiếp từ bảng
  const handleQuickBuy = async (targetToken: NftItem) => {
    if (!signer || !address) {
      await connect()
      return
    }
    if (isWrongNetwork) {
      await switchNetwork()
      return
    }
    if (paused || !targetToken.listing || targetToken.listing.status !== 'active') return
    if (balanceWei !== null && balanceWei < targetToken.listing.priceWei) return

    const mkt = getWriteMarketContract(signer)
    await run(
      {
        contract: mkt,
        method: 'buyItem',
        args: [getMyNftAddress(), targetToken.tokenId],
        overrides: { value: targetToken.listing.priceWei },
      },
      {
        signingTitle: `Mua ${targetToken.lot}`,
        pendingTitle: `Đang mua ${targetToken.lot}…`,
        successTitle: `Đã mua ${targetToken.lot}`,
        invalidateTokenId: targetToken.tokenId,
        onConfirmed: () => {
          setCelebrationLot(targetToken.lot)
          void loadData(true)
        },
      },
    )
  }

  const toggleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortCol(col)
      setSortOrder('asc')
    }
  }

  const selectedFeeSplit =
    selectedToken?.listing && feeBps !== null
      ? splitFee(selectedToken.listing.priceWei, feeBps)
      : null

  return (
    <div className="w-full min-h-[calc(100vh-56px)] flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* =========================================================
          1. DẢI TICKER: Sự kiện on-chain mới nhất chạy ngang
          ========================================================= */}
      <section className="w-full h-9 bg-[var(--panel)] border-b border-[var(--line)] overflow-hidden flex items-center select-none">
        <div className="px-3 shrink-0 h-full flex items-center bg-[var(--raised)] border-r border-[var(--line)] text-[11px] font-mono text-[var(--muted)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--up)] mr-2 animate-pulse" />
          <span>SỰ KIỆN LIVE</span>
        </div>

        <div className="flex-1 overflow-hidden relative h-full flex items-center">
          {events.length > 0 ? (
            <div className="ticker-track flex items-center gap-6 px-4 text-xs font-mono">
              {events.concat(events).map((evt, idx) => {
                const href = txLink(evt.txHash)
                return (
                  <div key={`${evt.txHash}-${evt.logIndex}-${idx}`} className="flex items-center gap-2 whitespace-nowrap">
                    <span
                      className={`badge text-[10px] ${
                        evt.type === 'sale'
                          ? 'badge-up'
                          : evt.type === 'list'
                          ? 'badge-accent'
                          : 'badge-down'
                      }`}
                    >
                      {evt.type === 'sale'
                        ? 'KHỚP LỆNH'
                        : evt.type === 'list'
                        ? 'NIÊM YẾT'
                        : evt.type === 'cancel'
                        ? 'HỦY LỆNH'
                        : evt.type === 'mint'
                        ? 'ĐÚC MỚI'
                        : 'CHUYỂN'}
                    </span>
                    <span className="text-[var(--text)]">{formatActivitySummary(evt)}</span>
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--muted)] hover:text-[var(--accent)]"
                        title="Xem trên Explorer"
                      >
                        <ExternalLink size={11} />
                      </a>
                    )}
                    <span className="text-[var(--line)] mx-1">·</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="px-4 text-xs font-mono text-[var(--muted)]">
              Đang đồng bộ nhật ký sự kiện on-chain từ {ACTIVE_NETWORK.name}...
            </div>
          )}
        </div>
      </section>

      {/* =========================================================
          2. THANH CHỈ SỐ 4 Ô (Tất cả tính từ on-chain thật)
          ========================================================= */}
      <section className="w-full border-b border-[var(--line)] bg-[var(--panel)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Ô 1: Giá sàn */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">Giá sàn</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span
                className="tabular font-mono text-lg font-semibold text-[var(--text)]"
                title={stats?.floorWei != null ? `${stats.floorWei.toString()} wei` : undefined}
              >
                {stats?.floorWei != null ? formatEth(stats.floorWei) : '—'}
              </span>
              <span className="text-xs text-[var(--muted)]">ETH</span>
            </div>
          </div>

          {/* Ô 2: Khối lượng tích lũy */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">
              Khối lượng tích lũy
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span
                className="tabular font-mono text-lg font-semibold text-[var(--text)]"
                title={stats ? `${stats.volumeWei.toString()} wei` : undefined}
              >
                {stats ? formatEth(stats.volumeWei) : '—'}
              </span>
              <span className="text-xs text-[var(--muted)]">ETH</span>
            </div>
          </div>

          {/* Ô 3: Đang bán / Tổng */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">Đang bán / Tổng</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="tabular font-mono text-lg font-semibold text-[var(--text)]">
                {stats ? stats.activeListings : activeListedTokens.length}
              </span>
              <span className="text-xs text-[var(--muted)]">/ {stats ? stats.totalMinted : tokens.length} tác phẩm</span>
            </div>
          </div>

          {/* Ô 4: Số chủ sở hữu */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">Số chủ sở hữu</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="tabular font-mono text-lg font-semibold text-[var(--text)]">
                {uniqueOwners}
              </span>
              <span className="text-xs text-[var(--muted)]">ví độc lập</span>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          3. BỐ CỤC CHÍNH: Bảng trung tâm + Bảng mua nhanh cố định bên phải
          ========================================================= */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 flex-1 flex flex-col lg:flex-row gap-6">
        {/* KHU VỰC BẢNG TRUNG TÂM */}
        <div className="flex-1 min-w-0 flex flex-col gap-4">
          {/* Thanh lọc, tìm kiếm và gợi ý phím tắt */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--panel)] p-2.5 rounded border border-[var(--line)]">
            {/* Bộ lọc tab */}
            <div className="flex items-center gap-1 overflow-x-auto">
              <button
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  filter === 'all'
                    ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Tất cả ({tokens.length})
              </button>
              <button
                onClick={() => setFilter('listed')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  filter === 'listed'
                    ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Đang bán ({activeListedTokens.length})
              </button>
              <button
                onClick={() => setFilter('unlisted')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  filter === 'unlisted'
                    ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Chưa bán ({tokens.filter((t) => !t.listing).length})
              </button>
              {address && (
                <button
                  onClick={() => setFilter('mine')}
                  className={`px-3 py-1.5 text-xs rounded transition-colors ${
                    filter === 'mine'
                      ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Của tôi ({tokens.filter((t) => t.owner.toLowerCase() === address.toLowerCase()).length})
                </button>
              )}
            </div>

            {/* Ô tìm kiếm kèm phím tắt / */}
            <div className="relative min-w-[220px]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Tìm tên, Lot, ID..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full pl-8 pr-8 py-1.5 bg-[var(--raised)] border border-[var(--line)] rounded text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[var(--muted)] bg-[var(--panel)] px-1 py-0.2 rounded border border-[var(--line)] pointer-events-none">
                /
              </kbd>
            </div>
          </div>

          {/* Hướng dẫn phím tắt nhỏ gọn */}
          <div className="hidden sm:flex items-center gap-4 text-[11px] text-[var(--muted)] px-1">
            <span>Phím tắt:</span>
            <span><kbd className="font-mono bg-[var(--panel)] px-1 border border-[var(--line)] rounded">J</kbd> / <kbd className="font-mono bg-[var(--panel)] px-1 border border-[var(--line)] rounded">K</kbd> Chọn dòng</span>
            <span><kbd className="font-mono bg-[var(--panel)] px-1 border border-[var(--line)] rounded">Enter</kbd> Xem chi tiết</span>
            <span><kbd className="font-mono bg-[var(--panel)] px-1 border border-[var(--line)] rounded">/</kbd> Tìm kiếm</span>
          </div>

          {/* BẢNG DỮ LIỆU DÀY PHONG CÁCH BLUR */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded overflow-hidden">
            {loading ? (
              <div className="p-4 space-y-3">
                {syncProgress && (
                  <p className="text-[11px] font-mono text-[var(--muted)]">
                    Đang đọc event từ khối {syncProgress.fromBlock} → {syncProgress.toBlock} ({syncProgress.percent}%)
                  </p>
                )}
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="h-12 w-full skeleton-shimmer rounded" />
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center text-xs text-[var(--down)] space-y-2">
                <AlertTriangle className="w-6 h-6 mx-auto opacity-75" />
                <p>{error}</p>
                <button onClick={() => loadData(false)} className="btn-secondary text-xs mt-2">
                  Thử lại
                </button>
              </div>
            ) : filteredTokens.length === 0 ? (
              <div className="p-12 text-center text-xs text-[var(--muted)]">
                Không tìm thấy tác phẩm nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase select-none">
                      <th
                        onClick={() => toggleSort('tokenId')}
                        className="py-2.5 px-3 pl-4 cursor-pointer hover:text-[var(--text)]"
                      >
                        <div className="flex items-center gap-1">
                          <span>Tác phẩm</span>
                          <ArrowUpDown size={11} />
                        </div>
                      </th>
                      <th
                        onClick={() => toggleSort('price')}
                        className="py-2.5 px-3 text-right cursor-pointer hover:text-[var(--text)]"
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Giá</span>
                          <ArrowUpDown size={11} />
                        </div>
                      </th>
                      <th
                        onClick={() => toggleSort('lastSold')}
                        className="py-2.5 px-3 text-right cursor-pointer hover:text-[var(--text)] hidden sm:table-cell"
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Bán gần nhất</span>
                          <ArrowUpDown size={11} />
                        </div>
                      </th>
                      <th
                        onClick={() => toggleSort('priceChange')}
                        className="py-2.5 px-3 text-right cursor-pointer hover:text-[var(--text)] hidden md:table-cell"
                      >
                        <div className="flex items-center justify-end gap-1">
                          <span>Thay đổi</span>
                          <ArrowUpDown size={11} />
                        </div>
                      </th>
                      <th className="py-2.5 px-3 hidden lg:table-cell">Chủ sở hữu</th>
                      <th className="py-2.5 px-3 pr-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] text-xs">
                    {filteredTokens.map((token) => {
                      const isSelected = selectedTokenId === token.tokenId
                      const isSelf = Boolean(address && token.owner.toLowerCase() === address.toLowerCase())
                      const priceChange = computePriceChange(token)
                      const ownerHref = addrLink(token.owner)
                      const isActive = token.listing?.status === 'active'
                      const isInvalidListing =
                        token.listing?.status === 'stale' || token.listing?.status === 'unapproved'

                      return (
                        <tr
                          key={token.tokenId}
                          onClick={() => setSelectedTokenId(token.tokenId)}
                          className={`cursor-pointer transition-colors duration-150 ${
                            isSelected
                              ? 'bg-[var(--raised)] border-l-[3px] border-[var(--accent)]'
                              : 'border-l-[3px] border-transparent hover:bg-[var(--raised)]'
                          }`}
                        >
                          {/* Cột 1: Thumbnail + Lô + Tên */}
                          <td className="py-2.5 px-3 pl-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 shrink-0 bg-[var(--raised)] border border-[var(--line)] rounded overflow-hidden">
                                {token.meta?.image ? (
                                  <img
                                    src={ipfsUrl(token.meta.image)}
                                    alt={token.meta.name || token.lot}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none'
                                    }}
                                  />
                                ) : (
                                  <GenerativeArt tokenId={token.tokenId} />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="tabular font-mono text-[11px] text-[var(--muted)] flex items-center gap-1.5">
                                  <span>{token.lot}</span>
                                  {isInvalidListing && (
                                    <span className="text-[10px] text-[var(--warn)]">Không hợp lệ</span>
                                  )}
                                </div>
                                <div className="font-medium text-[var(--text)] truncate max-w-[180px] sm:max-w-[220px]">
                                  {token.meta?.name || `Tác phẩm #${token.tokenId}`}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Cột 2: Giá (Căn phải, JetBrains Mono) */}
                          <td className="py-2.5 px-3 text-right">
                            {token.listing ? (
                              <div className="flex flex-col items-end">
                                <span
                                  className="tabular font-mono font-semibold text-[var(--text)]"
                                  title={`${token.listing.priceWei.toString()} wei`}
                                >
                                  {formatEth(token.listing.priceWei)} ETH
                                </span>
                              </div>
                            ) : (
                              <span className="text-[var(--muted)] text-[11px]">Chưa niêm yết</span>
                            )}
                          </td>

                          {/* Cột 3: Bán gần nhất (Ẩn trên mobile) */}
                          <td className="py-2.5 px-3 text-right tabular font-mono text-[var(--muted)] hidden sm:table-cell">
                            {token.lastSale ? `${formatEth(token.lastSale.priceWei)} ETH` : '—'}
                          </td>

                          {/* Cột 4: Thay đổi % (Ẩn trên tablet nhỏ) */}
                          <td className="py-2.5 px-3 text-right tabular font-mono hidden md:table-cell">
                            {priceChange ? (
                              <span className={priceChange.isPositive ? 'text-[var(--up)]' : 'text-[var(--down)]'}>
                                {priceChange.isPositive ? '▲ ' : '▼ '}
                                {priceChange.formatted}
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">—</span>
                            )}
                          </td>

                          {/* Cột 5: Chủ sở hữu */}
                          <td className="py-2.5 px-3 hidden lg:table-cell">
                            {isSelf ? (
                              <span className="text-[var(--accent)] font-medium">Bạn</span>
                            ) : ownerHref ? (
                              <a
                                href={ownerHref}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="tabular font-mono text-[var(--muted)] hover:text-[var(--text)] hover:underline inline-flex items-center gap-1"
                              >
                                {shortAddr(token.owner)}
                                <ExternalLink size={10} />
                              </a>
                            ) : (
                              <span className="tabular font-mono text-[var(--muted)]">
                                {shortAddr(token.owner)}
                              </span>
                            )}
                          </td>

                          {/* Cột 6: Nút hành động */}
                          <td className="py-2.5 px-3 pr-4 text-right">
                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                              {isActive && !isSelf ? (
                                isWrongNetwork ? (
                                  <button
                                    onClick={() => switchNetwork()}
                                    className="btn-secondary text-xs py-1 px-2.5 min-h-[32px] text-[var(--warn)] border-[rgba(245,194,107,0.35)]"
                                  >
                                    Chuyển mạng
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleQuickBuy(token)}
                                    disabled={
                                      isBusy ||
                                      Boolean(paused) ||
                                      Boolean(balanceWei !== null && token.listing && balanceWei < token.listing.priceWei)
                                    }
                                    title={
                                      paused
                                        ? 'Sàn đang tạm dừng — không thể mua'
                                        : balanceWei !== null && token.listing && balanceWei < token.listing.priceWei
                                        ? 'Số dư không đủ'
                                        : undefined
                                    }
                                    className="btn-primary text-xs py-1 px-3 min-h-[32px]"
                                  >
                                    Mua
                                  </button>
                                )
                              ) : (
                                <Link
                                  to={`/nft/${token.tokenId}`}
                                  className="btn-secondary text-xs py-1 px-2.5 min-h-[32px]"
                                >
                                  Xem
                                </Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* =========================================================
            4. BẢNG MUA NHANH BÊN PHẢI (340px Sticky)
            ========================================================= */}
        <div className="w-full lg:w-[340px] shrink-0">
          <div className="sticky top-20 bg-[var(--panel)] border border-[var(--line)] rounded p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <span className="text-xs font-semibold text-[var(--text)] uppercase tracking-wider">
                Bảng mua nhanh
              </span>
              {selectedToken?.listing?.status === 'active' ? (
                <span className="badge badge-accent">Đang niêm yết</span>
              ) : selectedToken?.listing ? (
                <span className="badge badge-warn">Không hợp lệ</span>
              ) : null}
            </div>

            {selectedToken ? (
              <div className="flex flex-col gap-4">
                {/* Ảnh preview tác phẩm */}
                <div className="aspect-[4/3] w-full bg-[var(--raised)] border border-[var(--line)] rounded overflow-hidden relative">
                  {selectedToken.meta?.image ? (
                    <img
                      src={ipfsUrl(selectedToken.meta.image)}
                      alt={selectedToken.meta.name || selectedToken.lot}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <GenerativeArt tokenId={selectedToken.tokenId} />
                  )}
                  <div className="absolute top-2 left-2 px-2 py-0.5 bg-[rgba(13,15,18,0.85)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] rounded">
                    {selectedToken.lot}
                  </div>
                </div>

                {/* Tiêu đề & Thông tin cơ bản */}
                <div>
                  <h3 className="font-serif text-lg font-medium text-[var(--text)] truncate">
                    {selectedToken.meta?.name || `Tác phẩm #${selectedToken.tokenId}`}
                  </h3>
                  <p className="text-xs text-[var(--muted)] line-clamp-2 mt-0.5">
                    {selectedToken.meta?.description || 'Không có mô tả chi tiết từ tác giả.'}
                  </p>
                </div>

                {/* Bảng chi tiết thanh toán */}
                <div className="bg-[var(--raised)] border border-[var(--line)] rounded p-3 space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Giá tác phẩm</span>
                    <span className="tabular font-mono font-semibold text-[var(--text)]">
                      {selectedToken.listing ? `${formatEth(selectedToken.listing.priceWei)} ETH` : 'Chưa bán'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Phí sàn ({feePercent})</span>
                    <span className="tabular font-mono text-[var(--muted)]">
                      {selectedFeeSplit ? `${formatEthExact(selectedFeeSplit.feeWei)} ETH` : '—'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Người bán nhận</span>
                    <span className="tabular font-mono text-[var(--muted)]">
                      {selectedFeeSplit ? `${formatEthExact(selectedFeeSplit.sellerWei)} ETH` : '—'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Ước tính gas</span>
                    <span className="tabular font-mono text-[var(--muted)]">{estimatedGasFee}</span>
                  </div>

                  <div className="pt-2 border-t border-[var(--line)] flex justify-between items-baseline">
                    <span className="font-medium text-[var(--text)]">Tổng thanh toán</span>
                    <span className="tabular font-mono text-base font-bold text-[var(--accent)]">
                      {selectedToken.listing ? `${formatEth(selectedToken.listing.priceWei)} ETH` : '—'}
                    </span>
                  </div>
                </div>

                {/* Nút thực hiện giao dịch duy nhất */}
                {!address ? (
                  <button onClick={connect} className="btn-primary w-full py-2.5">
                    <Wallet size={15} />
                    <span>Kết nối ví để mua</span>
                  </button>
                ) : isWrongNetwork ? (
                  <button onClick={() => switchNetwork()} className="btn-primary w-full py-2.5 bg-[var(--warn)] text-black">
                    <span>Chuyển mạng ({ACTIVE_NETWORK.name})</span>
                  </button>
                ) : paused ? (
                  <button disabled className="btn-primary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>Sàn đang tạm dừng — không thể mua</span>
                  </button>
                ) : selectedToken.owner.toLowerCase() === address.toLowerCase() ? (
                  <Link
                    to="/mine"
                    className="btn-secondary w-full py-2.5 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>Tác phẩm của bạn (Quản lý)</span>
                  </Link>
                ) : !selectedToken.listing ? (
                  <button disabled className="btn-secondary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>Tác phẩm chưa niêm yết</span>
                  </button>
                ) : selectedToken.listing.status !== 'active' ? (
                  <button disabled className="btn-secondary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>
                      {selectedToken.listing.status === 'stale'
                        ? 'Niêm yết không hợp lệ (NFT đã chuyển ví)'
                        : 'Người bán đã thu hồi quyền duyệt'}
                    </span>
                  </button>
                ) : balanceWei !== null && balanceWei < selectedToken.listing.priceWei ? (
                  <button disabled className="btn-primary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>Số dư không đủ</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleQuickBuy(selectedToken)}
                    disabled={isBusy}
                    className="btn-primary w-full py-2.5"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>
                          {txState.status === 'preflight'
                            ? 'Đang kiểm tra…'
                            : txState.status === 'awaiting_signature'
                            ? 'Chờ ký trong ví…'
                            : 'Đang xác nhận…'}
                        </span>
                      </>
                    ) : (
                      <span>Mua ngay · {formatEth(selectedToken.listing.priceWei)} ETH</span>
                    )}
                  </button>
                )}

                <TxStatusBanner state={txState} />

                {/* Liên kết xem chi tiết đầy đủ */}
                <Link
                  to={`/nft/${selectedToken.tokenId}`}
                  className="text-center text-xs text-[var(--muted)] hover:text-[var(--accent)] transition-colors py-1 inline-flex items-center justify-center gap-1"
                >
                  <span>Xem hồ sơ chi tiết và lịch sử giá</span>
                  <ExternalLink size={11} />
                </Link>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-[var(--muted)]">
                Chọn một dòng trong bảng để xem thông tin và mua nhanh.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
