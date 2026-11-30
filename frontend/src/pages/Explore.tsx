import { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, ExternalLink, ArrowUpDown, Loader2, Wallet, AlertTriangle } from 'lucide-react'
import GenerativeArt from '../components/GenerativeArt'
import {
  fetchAllListings,
  fetchMarketRecentEvents,
  estimateBuyGas,
  mktContract,
  type NftListing,
  type OnChainEvent,
} from '../services/contracts'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useTx } from '../hooks/useTx'
import { formatLot, shortAddr, ipfsUrl, txLink, addrLink, CHAIN_ID, MYNFT_ADDRESS } from '../config'

type Filter = 'all' | 'listed' | 'unlisted' | 'mine'
type SortColumn = 'tokenId' | 'price' | 'lastSold' | 'priceChange'
type SortOrder = 'asc' | 'desc'

export default function Explore() {
  const navigate = useNavigate()
  const { address, signer, chainId, connect, switchChain } = useWallet()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()
  const { setCelebrationLot } = useToast()
  const { run, isBusy } = useTx()

  const [tokens, setTokens] = useState<NftListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [events, setEvents] = useState<OnChainEvent[]>([])
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null)

  // Sắp xếp
  const [sortCol, setSortCol] = useState<SortColumn>('tokenId')
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc')

  // Ước tính gas cho bảng mua nhanh
  const [estimatedGasFee, setEstimatedGasFee] = useState<string>('~0.00018 ETH')

  const searchInputRef = useRef<HTMLInputElement>(null)

  // 1. Tải danh sách token và sự kiện on-chain
  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    setError(null)
    try {
      const [tokenData, recentEvents] = await Promise.all([
        fetchAllListings(60),
        fetchMarketRecentEvents(12),
      ])

      setTokens(tokenData)
      setEvents(recentEvents)

      // Mặc định chọn token đầu tiên đang niêm yết hoặc token 0 nếu chưa chọn
      setSelectedTokenId((prev) => {
        if (prev !== null && tokenData.some((t) => t.tokenId === prev)) return prev
        const firstListed = tokenData.find((t) => t.isListed)
        return firstListed ? firstListed.tokenId : tokenData[0]?.tokenId ?? null
      })
    } catch {
      if (!isSilent) {
        setError('Không thể tải dữ liệu từ RPC Sepolia. Vui lòng thử lại.')
      }
    } finally {
      if (!isSilent) setLoading(false)
    }
  }, [])

  // Tải lần đầu và thiết lập Polling mỗi 14 giây
  useEffect(() => {
    loadData(false)
    document.title = "Thị trường — Atelier d'Art"

    const interval = setInterval(() => {
      loadData(true)
    }, 14000)

    return () => clearInterval(interval)
  }, [loadData])

  // Lấy đối tượng token đang chọn
  const selectedToken = tokens.find((t) => t.tokenId === selectedTokenId) ?? null

  // 2. Ước tính gas khi chọn token khác
  useEffect(() => {
    if (selectedToken && selectedToken.isListed && selectedToken.price > 0n) {
      estimateBuyGas(selectedToken.tokenId, selectedToken.price, signer)
        .then((est) => {
          setEstimatedGasFee(`~${est.estimatedFeeEth.slice(0, 7)} ETH`)
        })
        .catch(() => setEstimatedGasFee('~0.00018 ETH'))
    }
  }, [selectedToken, signer])

  // 3. Phím tắt giao dịch chuyên nghiệp: /, J, K, Enter, Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Bỏ qua nếu đang gõ trong ô input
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
      if (filter === 'listed') return t.isListed
      if (filter === 'unlisted') return !t.isListed
      if (filter === 'mine') return address && t.owner.toLowerCase() === address.toLowerCase()
      return true
    })
    .filter((t) => {
      if (!query.trim()) return true
      const q = query.toLowerCase()
      const lot = formatLot(t.tokenId).toLowerCase()
      return (
        t.metadata?.name?.toLowerCase().includes(q) ||
        lot.includes(q) ||
        String(t.tokenId).includes(q) ||
        t.owner.toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      let comp = 0
      if (sortCol === 'tokenId') {
        comp = a.tokenId - b.tokenId
      } else if (sortCol === 'price') {
        comp = Number(a.price - b.price)
      } else if (sortCol === 'lastSold') {
        const pA = Number(a.lastSoldPrice || 0)
        const pB = Number(b.lastSoldPrice || 0)
        comp = pA - pB
      } else if (sortCol === 'priceChange') {
        const vA = a.priceChange?.value ?? -999999
        const vB = b.priceChange?.value ?? -999999
        comp = vA - vB
      }
      return sortOrder === 'asc' ? comp : -comp
    })

  // 5. Tính toán 4 chỉ số on-chain thời gian thực
  const listedTokens = tokens.filter((t) => t.isListed)
  const floorPriceEth =
    listedTokens.length > 0
      ? listedTokens.reduce((min, t) => (t.price < min ? t.price : min), listedTokens[0].price)
      : null

  const totalVolumeEth = events
    .filter((e) => e.name === 'ItemSold')
    .reduce((sum, e) => sum + Number((e.args.priceEth as string) || 0), 0)

  const uniqueOwners = new Set(tokens.map((t) => t.owner.toLowerCase())).size

  // 6. Xử lý Mua nhanh trực tiếp từ bảng
  const handleQuickBuy = async (targetToken: NftListing) => {
    if (!signer || !address) {
      connect()
      return
    }
    if (chainId !== CHAIN_ID) {
      switchChain()
      return
    }
    if (paused) return

    const mkt = mktContract(signer)
    await run(
      async () =>
        mkt.buyItem(MYNFT_ADDRESS, targetToken.tokenId, {
          value: targetToken.price,
        }),
      {
        signingTitle: `Mua ${formatLot(targetToken.tokenId)}`,
        successTitle: `Đã mua ${formatLot(targetToken.tokenId)}`,
        onSuccess: () => {
          setCelebrationLot(formatLot(targetToken.tokenId))
          loadData(true)
        },
      }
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

  const isWrongChain = Boolean(address && chainId !== CHAIN_ID)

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
              {events.concat(events).map((evt, idx) => (
                <div key={`${evt.txHash}-${idx}`} className="flex items-center gap-2 whitespace-nowrap">
                  <span
                    className={`badge text-[10px] ${
                      evt.name === 'ItemSold'
                        ? 'badge-up'
                        : evt.name === 'ItemListed'
                        ? 'badge-accent'
                        : 'badge-down'
                    }`}
                  >
                    {evt.name === 'ItemSold' ? 'KHỚP LỆNH' : evt.name === 'ItemListed' ? 'NIÊM YẾT' : 'HỦY LỆNH'}
                  </span>
                  <span className="text-[var(--text)]">{evt.summary}</span>
                  <a
                    href={txLink(evt.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--muted)] hover:text-[var(--accent)]"
                    title="Xem trên Etherscan"
                  >
                    <ExternalLink size={11} />
                  </a>
                  <span className="text-[var(--line)] mx-1">·</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-4 text-xs font-mono text-[var(--muted)]">
              Đang quét nhật ký giao dịch on-chain từ Sepolia...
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
              <span className="tabular font-mono text-lg font-semibold text-[var(--text)]">
                {floorPriceEth !== null ? (Number(floorPriceEth) / 1e18).toFixed(4) : '—'}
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
              <span className="tabular font-mono text-lg font-semibold text-[var(--text)]">
                {totalVolumeEth > 0 ? totalVolumeEth.toFixed(4) : '0.0000'}
              </span>
              <span className="text-xs text-[var(--muted)]">ETH</span>
            </div>
          </div>

          {/* Ô 3: Đang bán / Tổng */}
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">Đang bán / Tổng</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="tabular font-mono text-lg font-semibold text-[var(--text)]">
                {listedTokens.length}
              </span>
              <span className="text-xs text-[var(--muted)]">/ {tokens.length} tác phẩm</span>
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
                Đang bán ({listedTokens.length})
              </button>
              <button
                onClick={() => setFilter('unlisted')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  filter === 'unlisted'
                    ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Chưa bán ({tokens.length - listedTokens.length})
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
                                {token.metadata?.image ? (
                                  <img
                                    src={ipfsUrl(token.metadata.image)}
                                    alt={token.metadata.name || formatLot(token.tokenId)}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                      // Render generative art khi ảnh lỗi
                                      e.currentTarget.style.display = 'none'
                                    }}
                                  />
                                ) : (
                                  <GenerativeArt tokenId={token.tokenId} />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="tabular font-mono text-[11px] text-[var(--muted)]">
                                  {formatLot(token.tokenId)}
                                </div>
                                <div className="font-medium text-[var(--text)] truncate max-w-[180px] sm:max-w-[220px]">
                                  {token.metadata?.name || `Tác phẩm #${token.tokenId}`}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Cột 2: Giá (Căn phải, JetBrains Mono) */}
                          <td className="py-2.5 px-3 text-right">
                            {token.isListed ? (
                              <div className="flex flex-col items-end">
                                <span className="tabular font-mono font-semibold text-[var(--text)]">
                                  {token.priceEth} ETH
                                </span>
                              </div>
                            ) : (
                              <span className="text-[var(--muted)] text-[11px]">Chưa niêm yết</span>
                            )}
                          </td>

                          {/* Cột 3: Bán gần nhất (Ẩn trên mobile) */}
                          <td className="py-2.5 px-3 text-right tabular font-mono text-[var(--muted)] hidden sm:table-cell">
                            {token.lastSoldPrice ? `${token.lastSoldPrice} ETH` : '—'}
                          </td>

                          {/* Cột 4: Thay đổi % (Ẩn trên tablet nhỏ) */}
                          <td className="py-2.5 px-3 text-right tabular font-mono hidden md:table-cell">
                            {token.priceChange ? (
                              <span className={token.priceChange.isPositive ? 'text-[var(--up)]' : 'text-[var(--down)]'}>
                                {token.priceChange.isPositive ? '▲ ' : '▼ '}
                                {token.priceChange.formatted}
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">—</span>
                            )}
                          </td>

                          {/* Cột 5: Chủ sở hữu */}
                          <td className="py-2.5 px-3 hidden lg:table-cell">
                            {isSelf ? (
                              <span className="text-[var(--accent)] font-medium">Bạn</span>
                            ) : (
                              <a
                                href={addrLink(token.owner)}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="tabular font-mono text-[var(--muted)] hover:text-[var(--text)] hover:underline inline-flex items-center gap-1"
                              >
                                {shortAddr(token.owner)}
                                <ExternalLink size={10} />
                              </a>
                            )}
                          </td>

                          {/* Cột 6: Nút hành động */}
                          <td className="py-2.5 px-3 pr-4 text-right">
                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                              {token.isListed && !isSelf ? (
                                <button
                                  onClick={() => handleQuickBuy(token)}
                                  disabled={isBusy}
                                  className="btn-primary text-xs py-1 px-3 min-h-[32px]"
                                >
                                  Mua
                                </button>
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
              {selectedToken?.isListed && (
                <span className="badge badge-accent">Đang niêm yết</span>
              )}
            </div>

            {selectedToken ? (
              <div className="flex flex-col gap-4">
                {/* Ảnh preview tác phẩm */}
                <div className="aspect-[4/3] w-full bg-[var(--raised)] border border-[var(--line)] rounded overflow-hidden relative">
                  {selectedToken.metadata?.image ? (
                    <img
                      src={ipfsUrl(selectedToken.metadata.image)}
                      alt={selectedToken.metadata.name || formatLot(selectedToken.tokenId)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <GenerativeArt tokenId={selectedToken.tokenId} />
                  )}
                  <div className="absolute top-2 left-2 px-2 py-0.5 bg-[rgba(13,15,18,0.85)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] rounded">
                    {formatLot(selectedToken.tokenId)}
                  </div>
                </div>

                {/* Tiêu đề & Thông tin cơ bản */}
                <div>
                  <h3 className="font-serif text-lg font-medium text-[var(--text)] truncate">
                    {selectedToken.metadata?.name || `Tác phẩm #${selectedToken.tokenId}`}
                  </h3>
                  <p className="text-xs text-[var(--muted)] line-clamp-2 mt-0.5">
                    {selectedToken.metadata?.description || 'Không có mô tả chi tiết từ tác giả.'}
                  </p>
                </div>

                {/* Bảng chi tiết thanh toán */}
                <div className="bg-[var(--raised)] border border-[var(--line)] rounded p-3 space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Giá tác phẩm</span>
                    <span className="tabular font-mono font-semibold text-[var(--text)]">
                      {selectedToken.isListed ? `${selectedToken.priceEth} ETH` : 'Chưa bán'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Phí sàn ({feePercent})</span>
                    <span className="tabular font-mono text-[var(--muted)]">
                      {selectedToken.isListed
                        ? `${((Number(selectedToken.priceEth) * Number(feeBps)) / 10000).toFixed(6)} ETH`
                        : '—'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-[var(--muted)]">Ước tính gas</span>
                    <span className="tabular font-mono text-[var(--muted)]">{estimatedGasFee}</span>
                  </div>

                  <div className="pt-2 border-t border-[var(--line)] flex justify-between items-baseline">
                    <span className="font-medium text-[var(--text)]">Tổng thanh toán</span>
                    <span className="tabular font-mono text-base font-bold text-[var(--accent)]">
                      {selectedToken.isListed ? `${selectedToken.priceEth} ETH` : '—'}
                    </span>
                  </div>
                </div>

                {/* Nút thực hiện giao dịch duy nhất */}
                {!address ? (
                  <button onClick={connect} className="btn-primary w-full py-2.5">
                    <Wallet size={15} />
                    <span>Kết nối ví để mua</span>
                  </button>
                ) : isWrongChain ? (
                  <button onClick={switchChain} className="btn-primary w-full py-2.5 bg-[var(--warn)] text-black">
                    <span>Chuyển sang Sepolia</span>
                  </button>
                ) : paused ? (
                  <button disabled className="btn-primary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>Sàn đang tạm dừng bảo trì</span>
                  </button>
                ) : selectedToken.owner.toLowerCase() === address.toLowerCase() ? (
                  <Link
                    to="/mine"
                    className="btn-secondary w-full py-2.5 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>Tác phẩm của bạn (Quản lý)</span>
                  </Link>
                ) : !selectedToken.isListed ? (
                  <button disabled className="btn-secondary w-full py-2.5 opacity-50 cursor-not-allowed">
                    <span>Tác phẩm chưa niêm yết</span>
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
                        <span>Đang xử lý giao dịch...</span>
                      </>
                    ) : (
                      <span>Mua ngay · {selectedToken.priceEth} ETH</span>
                    )}
                  </button>
                )}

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
