import { useEffect, useState, useCallback } from 'react'
import { RefreshCw, Search, Sparkles, ArrowUpRight, Award, Compass, Layers } from 'lucide-react'
import NftCard from '../components/NftCard'
import { fetchAllListings, type NftListing } from '../services/contracts'
import { MYNFT_ADDRESS, MARKET_ADDRESS, addrLink, shortAddr } from '../config'

interface ExploreProps {
  onSelectToken: (t: NftListing) => void
  onNavigateMine?: () => void
}

type Filter = 'all' | 'listed' | 'unlisted'

export default function Explore({ onSelectToken, onNavigateMine }: ExploreProps) {
  const [tokens,  setTokens]  = useState<NftListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState<string | null>(null)
  const [filter,  setFilter]  = useState<Filter>('all')
  const [query,   setQuery]   = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchAllListings(undefined, 100)
      setTokens(data)
    } catch (e) {
      setError('Không thể kết nối đến node RPC Sepolia để tải danh sách tác phẩm.')
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const visible = tokens
    .filter(t => {
      if (filter === 'listed')   return t.isListed
      if (filter === 'unlisted') return !t.isListed
      return true
    })
    .filter(t => {
      if (!query.trim()) return true
      const q = query.toLowerCase()
      return (
        t.metadata?.name?.toLowerCase().includes(q) ||
        String(t.tokenId).includes(q) ||
        t.owner.toLowerCase().includes(q)
      )
    })

  const listedTokens = tokens.filter(t => t.isListed)
  const featuredToken = listedTokens[0] || tokens[0]

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-16">
      {/* =========================================================
          HERO SECTION: LUXURY EXHIBITION BANNER
          ========================================================= */}
      <section className="relative border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden p-8 sm:p-12 lg:p-16">
        <div className="absolute top-0 right-0 -mt-16 -mr-16 w-96 h-96 bg-[var(--accent)]/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-20 w-80 h-80 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-full text-xs font-mono uppercase tracking-widest text-[var(--fg-muted)]">
            <Sparkles size={13} className="text-amber-500" />
            <span>Phòng Đấu Giá Nghệ Thuật Kỹ Thuật Số</span>
            <span className="text-[var(--border-strong)]">·</span>
            <span className="text-emerald-500 font-semibold">Sepolia On-Chain</span>
          </div>

          <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl text-[var(--fg)] tracking-tight leading-[1.08]">
            Tuyển Tập Tác Phẩm <br />
            <span className="italic font-light text-[var(--accent)]">Kỹ Thuật Số & Độc Bản</span>
          </h1>

          <p className="text-base sm:text-lg text-[var(--fg-muted)] leading-relaxed font-sans max-w-2xl font-light">
            Không gian lưu trữ, chứng thực quyền sở hữu vĩnh viễn và giao dịch phi tập trung 
            dành cho các tác phẩm NFT trên blockchain Ethereum Sepolia. Cơ chế Non-Escrow bảo toàn tối đa quyền kiểm soát của nghệ sĩ.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            {onNavigateMine && (
              <button onClick={onNavigateMine} className="btn-primary text-xs uppercase tracking-wider font-mono">
                <Compass size={15} />
                Đúc NFT mới tại Xưởng
              </button>
            )}
            <a
              href={addrLink(MARKET_ADDRESS)}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs uppercase tracking-wider font-mono"
            >
              Hợp đồng Sàn
              <ArrowUpRight size={14} />
            </a>
          </div>
        </div>

        {/* Real-time On-Chain Metrics Bar */}
        <div className="mt-12 pt-8 border-t border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div>
            <p className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-wider">Tổng tác phẩm</p>
            <p className="font-serif text-2xl sm:text-3xl font-medium text-[var(--fg)] mt-1">
              {loading ? '…' : `${tokens.length} Lot`}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-wider">Đang chào bán</p>
            <p className="font-serif text-2xl sm:text-3xl font-medium text-[var(--accent)] mt-1">
              {loading ? '…' : `${listedTokens.length} Niêm yết`}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-wider">Phí sàn giao dịch</p>
            <p className="font-serif text-2xl sm:text-3xl font-medium text-[var(--fg)] mt-1">
              2.5% <span className="text-xs font-mono font-normal text-[var(--fg-muted)]">(250 bps)</span>
            </p>
          </div>
          <div>
            <p className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-wider">Kiến trúc an toàn</p>
            <p className="font-serif text-2xl sm:text-3xl font-medium text-emerald-600 dark:text-emerald-400 mt-1">
              CEI + Pull
            </p>
          </div>
        </div>
      </section>

      {/* =========================================================
          FEATURED SPOTLIGHT (If tokens exist)
          ========================================================= */}
      {featuredToken && (
        <section className="border border-[var(--border)] bg-[var(--bg-card)] p-6 sm:p-8">
          <div className="flex items-center justify-between pb-6 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Award size={18} className="text-amber-500" />
              <h2 className="font-serif text-xl sm:text-2xl text-[var(--fg)]">Tác Phẩm Tâm Điểm</h2>
            </div>
            <span className="font-mono text-xs text-[var(--fg-muted)] uppercase tracking-widest">
              LOT #{String(featuredToken.tokenId).padStart(3, '0')}
            </span>
          </div>

          <div className="grid md:grid-cols-12 gap-8 items-center mt-6">
            <div
              className="md:col-span-5 aspect-square border border-[var(--border)] overflow-hidden cursor-pointer group"
              onClick={() => onSelectToken(featuredToken)}
            >
              <NftCard token={featuredToken} lotNum={1} onClick={() => onSelectToken(featuredToken)} />
            </div>

            <div className="md:col-span-7 space-y-5 text-left">
              <div>
                <span className="status-badge status-badge-listed mb-2">
                  {featuredToken.isListed ? 'Đang Mở Bán On-Chain' : 'Tác Phẩm Đã Mint'}
                </span>
                <h3
                  onClick={() => onSelectToken(featuredToken)}
                  className="font-serif text-3xl font-medium text-[var(--fg)] cursor-pointer hover:text-[var(--accent)] transition-colors mt-2"
                >
                  {featuredToken.metadata?.name || `Tuyệt tác Kỹ thuật số #${featuredToken.tokenId}`}
                </h3>
                <p className="text-sm text-[var(--fg-muted)] mt-2 leading-relaxed font-light">
                  {featuredToken.metadata?.description || 
                   'Tác phẩm đại diện cho bộ sưu tập NFT đã được đúc thành công trên mạng Ethereum Sepolia testnet. Lưu vết giao dịch và chứng chỉ minh bạch trên sổ cái.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 py-4 border-y border-[var(--border)] text-sm font-mono">
                <div>
                  <p className="text-[10px] text-[var(--fg-muted)] uppercase tracking-widest">Giá niêm yết</p>
                  <p className="text-xl font-bold text-[var(--fg)] mt-0.5">
                    {featuredToken.isListed ? `${featuredToken.priceEth} ETH` : 'Chưa niêm yết'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[var(--fg-muted)] uppercase tracking-widest">Chủ sở hữu hiện tại</p>
                  <p className="text-xs text-[var(--fg)] mt-1.5 truncate">
                    {shortAddr(featuredToken.owner)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  onClick={() => onSelectToken(featuredToken)}
                  className="btn-primary text-xs uppercase tracking-wider font-mono py-3 px-6"
                >
                  Xem chi tiết tác phẩm & Mua
                </button>
                <a
                  href={`${addrLink(MYNFT_ADDRESS)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary text-xs font-mono py-3 px-4"
                >
                  Xem trên Etherscan
                </a>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
          CATALOGUE FILTER & CONTROLS
          ========================================================= */}
      <section className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-4 border-b border-[var(--border)]">
          <div>
            <div className="flex items-center gap-2">
              <Layers size={18} className="text-[var(--accent)]" />
              <h2 className="font-serif text-2xl sm:text-3xl text-[var(--fg)]">Danh Mục Toàn Bộ Tác Phẩm</h2>
            </div>
            <p className="text-sm text-[var(--fg-muted)] mt-1 font-sans">
              Tìm kiếm theo tên tác phẩm, mã định danh Token ID hoặc địa chỉ ví chủ sở hữu.
            </p>
          </div>

          <button
            onClick={load}
            disabled={loading}
            className="btn-secondary text-xs uppercase font-mono tracking-wider self-start md:self-auto gap-2"
            title="Đồng bộ lại từ blockchain"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Đồng bộ dữ liệu
          </button>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center">
          {/* Search Field */}
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--fg-muted)]" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Tìm theo tên, ID (#0), địa chỉ ví…"
              className="field pl-10 text-sm font-sans"
              aria-label="Tìm kiếm NFT"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex border border-[var(--border)] rounded-sm bg-[var(--bg-card)] overflow-hidden" role="group">
            {(['all', 'listed', 'unlisted'] as Filter[]).map((f) => {
              const count = f === 'all' 
                ? tokens.length 
                : f === 'listed' 
                  ? listedTokens.length 
                  : tokens.length - listedTokens.length
              return (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-4 py-2.5 text-xs font-mono uppercase tracking-wider transition-all min-h-[44px] flex items-center gap-2 ${
                    filter === f
                      ? 'bg-[var(--fg)] text-[var(--bg)] font-semibold'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-subtle)]'
                  } ${f !== 'all' ? 'border-l border-[var(--border)]' : ''}`}
                  aria-pressed={filter === f}
                >
                  <span>{{ all: 'Tất cả', listed: 'Đang bán', unlisted: 'Chưa niêm yết' }[f]}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded ${filter === f ? 'bg-white/20 text-white' : 'bg-[var(--bg-subtle)] text-[var(--fg-muted)]'}`}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Grid of Artworks */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((_, i) => (
              <div key={i} className="border border-[var(--border)] bg-[var(--bg-card)] p-4 space-y-4 animate-pulse">
                <div className="aspect-square bg-[var(--bg-subtle)] rounded-sm" />
                <div className="h-4 w-1/3 bg-[var(--bg-subtle)]" />
                <div className="h-6 w-3/4 bg-[var(--bg-subtle)]" />
                <div className="h-4 w-1/2 bg-[var(--bg-subtle)]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-20 border border-dashed border-[var(--accent)] p-8 bg-red-500/5">
            <p className="text-[var(--accent)] font-medium mb-3">{error}</p>
            <button onClick={load} className="btn-secondary text-xs uppercase font-mono">
              Thử kết nối lại
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="text-center py-24 border border-dashed border-[var(--border)] bg-[var(--bg-card)] p-12">
            <p className="font-serif text-2xl text-[var(--fg-muted)] mb-2">Chưa có tác phẩm nào phù hợp</p>
            <p className="text-sm text-[var(--fg-muted)] max-w-md mx-auto leading-relaxed">
              {query || filter !== 'all'
                ? 'Không tìm thấy tác phẩm với từ khóa hoặc bộ lọc đã chọn.'
                : 'Hiện tại chưa có NFT nào được đúc. Bạn có thể là người tiên phong đúc tác phẩm đầu tiên!'}
            </p>
            {onNavigateMine && (
              <button onClick={onNavigateMine} className="btn-primary text-xs uppercase font-mono mt-6">
                Đúc NFT mới ngay
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {visible.map((t, i) => (
              <NftCard
                key={t.tokenId}
                token={t}
                lotNum={i + 1}
                onClick={() => onSelectToken(t)}
              />
            ))}
          </div>
        )}
      </section>

      {/* =========================================================
          TECHNICAL & SECURITY PROVENANCE SECTION
          ========================================================= */}
      <section className="border border-[var(--border)] bg-[var(--bg-card)] p-8 sm:p-12">
        <div className="max-w-2xl">
          <p className="text-xs font-mono uppercase tracking-widest text-[var(--accent)] font-semibold">
            Bảo Chứng & Kiểm Thử An Toàn
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl text-[var(--fg)] mt-1">
            Kiến Trúc Sàn Giao Dịch Đấu Giá
          </h2>
          <p className="text-sm text-[var(--fg-muted)] mt-2 leading-relaxed">
            Hợp đồng thông minh được phát triển theo chuẩn bảo mật hàng đầu của OpenZeppelin v5, 
            đáp ứng 38/38 kiểm thử tự động với 100% độ bao phủ mã nguồn.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-6 mt-8 pt-8 border-t border-[var(--border)]">
          <div className="space-y-2">
            <div className="w-8 h-8 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center font-mono text-xs font-bold">
              01
            </div>
            <h3 className="font-serif text-base font-medium">Non-Escrow Listing</h3>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Người bán không cần gửi khóa NFT vào hợp đồng. NFT chỉ chuyển quyền khi người mua thanh toán đủ giá.
            </p>
          </div>

          <div className="space-y-2">
            <div className="w-8 h-8 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center font-mono text-xs font-bold">
              02
            </div>
            <h3 className="font-serif text-base font-medium">Pull-Payment Pattern</h3>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Tiền bán lưu vào số dư an toàn, người bán chủ động rút tiền. Ngăn chặn triệt để tấn công DoS và Reentrancy.
            </p>
          </div>

          <div className="space-y-2">
            <div className="w-8 h-8 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center font-mono text-xs font-bold">
              03
            </div>
            <h3 className="font-serif text-base font-medium">Trực Tiếp On-Chain</h3>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Mọi dữ liệu giá, quyền sở hữu và sự kiện đều được xác thực minh bạch trên Ethereum Sepolia testnet.
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}
