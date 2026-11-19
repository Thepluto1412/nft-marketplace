import { useEffect, useState, useCallback } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import NftCard from '../components/NftCard'
import { fetchAllListings, type NftListing } from '../services/contracts'

interface ExploreProps {
  onSelectToken: (t: NftListing) => void
}

type Filter = 'all' | 'listed' | 'unlisted'

function SkeletonCard() {
  return (
    <div className="border border-[var(--border)]">
      <div className="aspect-square skeleton" />
      <div className="p-4 flex flex-col gap-3">
        <div className="h-3 w-16 skeleton" />
        <div className="h-5 w-3/4 skeleton" />
        <div className="hairline" />
        <div className="h-4 w-1/2 skeleton" />
      </div>
    </div>
  )
}

export default function Explore({ onSelectToken }: ExploreProps) {
  const [tokens,  setTokens]  = useState<NftListing[]>([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState<string | null>(null)
  const [filter,  setFilter]  = useState<Filter>('all')
  const [query,   setQuery]   = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchAllListings(undefined, 200)
      setTokens(data)
    } catch (e) {
      setError('Không thể tải dữ liệu từ blockchain.')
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

  const listedCount = tokens.filter(t => t.isListed).length

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="section-label mb-1">Danh mục tác phẩm</p>
          <h1 className="font-serif text-3xl sm:text-4xl">Khám phá NFT</h1>
          {!loading && (
            <p className="text-sm text-[var(--fg-muted)] mt-1 mono">
              {listedCount} đang niêm yết · {tokens.length} tổng cộng
            </p>
          )}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="btn-secondary text-xs self-start sm:self-auto gap-1.5"
          aria-label="Tải lại"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Tải lại
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-8">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--fg-muted)]" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Tên, ID, địa chỉ…"
            className="field pl-9 text-sm"
            aria-label="Tìm kiếm NFT"
          />
        </div>

        <div className="flex border border-[var(--border)] overflow-hidden" role="group" aria-label="Lọc">
          {(['all', 'listed', 'unlisted'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={[
                'px-4 py-2 text-xs font-medium transition-colors min-h-[44px]',
                filter === f
                  ? 'bg-[var(--fg)] text-[var(--bg)]'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--border)]',
                f !== 'all' ? 'border-l border-[var(--border)]' : '',
              ].join(' ')}
              aria-pressed={filter === f}
            >
              {{ all: 'Tất cả', listed: 'Đang bán', unlisted: 'Chưa bán' }[f]}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-px bg-[var(--border)]">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-[var(--bg)]"><SkeletonCard /></div>
          ))}
        </div>
      ) : error ? (
        <div className="text-center py-24">
          <p className="text-[var(--fg-muted)] mb-4">{error}</p>
          <button onClick={load} className="btn-secondary text-sm">Thử lại</button>
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-24 border border-dashed border-[var(--border)]">
          <p className="font-serif text-2xl text-[var(--fg-muted)] mb-2">Chưa có tác phẩm nào</p>
          <p className="text-sm text-[var(--fg-muted)]">
            {query || filter !== 'all'
              ? 'Không có kết quả phù hợp.'
              : 'Hãy mint NFT đầu tiên từ trang "Của tôi".'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-px bg-[var(--border)]">
          {visible.map((t, i) => (
            <div key={t.tokenId} className="bg-[var(--bg)]">
              <NftCard token={t} lotNum={i + 1} onClick={() => onSelectToken(t)} />
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
