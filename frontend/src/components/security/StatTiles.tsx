import { alertTypeInfo } from '../../lib/alertLabels'
import type { SecuritySummary } from '../../lib/securityApi'

interface StatTilesProps {
  summary: SecuritySummary | null
  loading: boolean
}

function sumGroup(byType: Record<string, number>, group: 'attack' | 'auth'): number {
  let total = 0
  for (const [type, count] of Object.entries(byType)) {
    if (alertTypeInfo(type).group === group) {
      total += count
    }
  }
  return total
}

export default function StatTiles({ summary, loading }: StatTilesProps) {
  const tiles = summary
    ? [
        { label: 'Cảnh báo 24 giờ', value: summary.total, tone: 'text-[var(--text)]' },
        {
          label: 'Đã chặn',
          value: summary.blocked,
          tone: summary.blocked > 0 ? 'text-[var(--down)]' : 'text-[var(--text)]',
        },
        {
          label: 'Tấn công ứng dụng',
          value: sumGroup(summary.byType, 'attack'),
          tone:
            sumGroup(summary.byType, 'attack') > 0
              ? 'text-[var(--warn)]'
              : 'text-[var(--text)]',
        },
        {
          label: 'Đăng nhập đáng ngờ',
          value: sumGroup(summary.byType, 'auth'),
          tone: 'text-[var(--text)]',
        },
        {
          label: 'IP đang bị chặn',
          value: summary.blockedIps,
          tone: summary.blockedIps > 0 ? 'text-[var(--down)]' : 'text-[var(--text)]',
        },
      ]
    : [
        { label: 'Cảnh báo 24 giờ', value: null, tone: 'text-[var(--text)]' },
        { label: 'Đã chặn', value: null, tone: 'text-[var(--text)]' },
        { label: 'Tấn công ứng dụng', value: null, tone: 'text-[var(--text)]' },
        { label: 'Đăng nhập đáng ngờ', value: null, tone: 'text-[var(--text)]' },
        { label: 'IP đang bị chặn', value: null, tone: 'text-[var(--text)]' },
      ]

  return (
    <section
      aria-label="Thống kê 24 giờ"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
    >
      {tiles.map((tile) => (
        <div key={tile.label} className="panel-surface p-4 flex flex-col justify-between gap-2">
          <div className="text-xs text-[var(--muted)]">{tile.label}</div>
          {loading && tile.value === null ? (
            <div className="h-9 w-16 skeleton-shimmer rounded-[6px]" aria-busy="true" />
          ) : (
            <div className={`tabular font-mono text-2xl sm:text-3xl font-bold ${tile.tone}`}>
              {tile.value !== null ? tile.value.toLocaleString('vi-VN') : '—'}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
