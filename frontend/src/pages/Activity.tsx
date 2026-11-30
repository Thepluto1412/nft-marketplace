import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  Sparkles,
  Tag,
  X as XIcon,
  TrendingUp,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react'
import { dataSource, type ActivityEvent, type ActivityType } from '../data'
import { txLink } from '../chain/networks'
import { decodeErrorText } from '../chain/errors'
import { formatEth, formatLot, shortAddr, timeAgo } from '../lib/format'

const TYPE_OPTIONS: { value: ActivityType | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'sale', label: 'Bán' },
  { value: 'list', label: 'Niêm yết' },
  { value: 'cancel', label: 'Hủy' },
  { value: 'mint', label: 'Mint' },
  { value: 'transfer', label: 'Chuyển' },
]

function EventBadge({ type }: { type: ActivityType }) {
  if (type === 'sale') {
    return (
      <span className="badge badge-up">
        <TrendingUp size={12} aria-hidden="true" />
        <span>Bán</span>
      </span>
    )
  }
  if (type === 'list') {
    return (
      <span className="badge badge-accent">
        <Tag size={12} aria-hidden="true" />
        <span>Niêm yết</span>
      </span>
    )
  }
  if (type === 'cancel') {
    return (
      <span className="badge badge-down">
        <XIcon size={12} aria-hidden="true" />
        <span>Hủy</span>
      </span>
    )
  }
  if (type === 'mint') {
    return (
      <span className="badge">
        <Sparkles size={12} aria-hidden="true" />
        <span>Mint</span>
      </span>
    )
  }
  return (
    <span className="badge">
      <ArrowRight size={12} aria-hidden="true" />
      <span>Chuyển</span>
    </span>
  )
}

export default function Activity() {
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [typeFilter, setTypeFilter] = useState<ActivityType | 'all'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await dataSource.getActivity({
        type: typeFilter === 'all' ? undefined : typeFilter,
        limit: 50,
      })
      setEvents(list)
    } catch (err) {
      setError(decodeErrorText(err))
    } finally {
      setLoading(false)
    }
  }, [typeFilter])

  useEffect(() => {
    document.title = 'Hoạt động — Atelier'
    void load()
    const unsub = dataSource.subscribe(() => {
      void load()
    })
    return unsub
  }, [load])

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-sans font-semibold text-xl text-[var(--text)]">
            Hoạt động toàn sàn
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Nhật ký các sự kiện đọc từ hợp đồng MyNFT và Marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTypeFilter(opt.value)}
              className={`px-3 py-1.5 text-xs rounded-[6px] border transition-colors duration-180 cursor-pointer ${
                typeFilter === opt.value
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                  : 'bg-[var(--panel)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {opt.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="btn-secondary text-xs h-8 px-2.5 ml-1"
            aria-label="Làm mới nhật ký"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="panel-surface overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-2 text-xs text-[var(--down)]">
            <AlertTriangle size={22} className="mx-auto" aria-hidden="true" />
            <p>{error}</p>
            <button type="button" onClick={() => void load()} className="btn-secondary text-xs mt-2">
              Thử lại
            </button>
          </div>
        ) : events.length === 0 ? (
          <div className="p-12 text-center text-xs text-[var(--muted)]">
            Chưa ghi nhận sự kiện nào phù hợp với bộ lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase">
                  <th className="py-2.5 px-4">Loại</th>
                  <th className="py-2.5 px-3">Lot</th>
                  <th className="py-2.5 px-3 text-right">Giá</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Từ</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Đến</th>
                  <th className="py-2.5 px-3 text-right">Thời gian</th>
                  <th className="py-2.5 px-4 text-right">Tx</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] text-[13px]">
                {events.map((evt) => {
                  const href = txLink(evt.txHash)
                  return (
                    <tr
                      key={`${evt.txHash}-${evt.logIndex}`}
                      className="h-[52px] hover:bg-[var(--raised)] transition-colors duration-180"
                    >
                      <td className="py-2.5 px-4">
                        <EventBadge type={evt.type} />
                      </td>
                      <td className="py-2.5 px-3">
                        <Link
                          to={`/item/${evt.tokenId}`}
                          className="tabular font-mono text-xs text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                        >
                          {formatLot(evt.tokenId)}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular font-mono">
                        {evt.priceWei !== undefined ? (
                          <span title={`${evt.priceWei.toString()} wei`}>
                            {formatEth(evt.priceWei)} ETH
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 tabular font-mono text-xs text-[var(--muted)] hidden sm:table-cell">
                        {evt.from ? shortAddr(evt.from) : '—'}
                      </td>
                      <td className="py-2.5 px-3 tabular font-mono text-xs text-[var(--muted)] hidden sm:table-cell">
                        {evt.to ? shortAddr(evt.to) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-xs text-[var(--muted)]">
                        {evt.timestamp ? timeAgo(evt.timestamp) : `Khối #${evt.block}`}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular font-mono text-xs">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                          >
                            <span>{shortAddr(evt.txHash)}</span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : (
                          <span title={evt.txHash} className="text-[var(--muted)]">
                            {shortAddr(evt.txHash)}
                          </span>
                        )}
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
  )
}
