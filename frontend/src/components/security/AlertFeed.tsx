import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import {
  alertActionLabel,
  alertTypeInfo,
  type AlertGroup,
  type AlertSeverity,
} from '../../lib/alertLabels'
import { shortAddr } from '../../lib/format'
import type { SecurityAlert } from '../../lib/securityApi'

type FilterKey = 'all' | AlertGroup

interface AlertFeedProps {
  alerts: SecurityAlert[]
  newIds: Set<string>
  newBatchCount: number
  loading: boolean
  error: string | null
  authExpired: boolean
}

const FILTERS: { id: FilterKey; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'attack', label: 'Tấn công' },
  { id: 'auth', label: 'Đăng nhập' },
  { id: 'block', label: 'Giới hạn và chặn IP' },
  { id: 'admin', label: 'Quản trị' },
  { id: 'system', label: 'Hệ thống' },
]

const EVIDENCE_LABELS: Record<string, string> = {
  method: 'Phương thức',
  path: 'Đường dẫn',
  location: 'Vị trí',
  field: 'Trường',
  sample: 'Mẫu bị bắt',
  policy: 'Nhóm giới hạn',
  origin: 'Origin',
  username: 'Tài khoản',
  failures: 'Số lần sai',
  actor: 'Người thực hiện',
  op: 'Thao tác',
}

const MONO_EVIDENCE_KEYS = new Set(['path', 'sample', 'origin', 'actor', 'method'])

function formatTimeOnly(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

function formatFullDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('vi-VN')
}

function severityBadgeClass(severity: AlertSeverity): string {
  if (severity === 'high') return 'badge badge-down'
  if (severity === 'medium') return 'badge badge-warn'
  return 'badge'
}

function actionBadgeClass(action: string): string {
  if (action === 'blocked' || action === 'locked') {
    return 'badge badge-down font-semibold'
  }
  if (action === 'throttled' || action === 'captcha') {
    return 'badge badge-warn'
  }
  return 'badge'
}

function renderEvidenceValue(
  key: string,
  value: string | number | boolean | null,
): { text: string; title?: string; className: string } {
  if (value === null) {
    return { text: '—', className: 'text-[var(--muted)]' }
  }
  const str = String(value)
  if (key === 'actor' && /^0x[a-fA-F0-9]{40}$/.test(str)) {
    return {
      text: shortAddr(str),
      title: str,
      className: 'tabular font-mono text-[var(--text)]',
    }
  }
  if (typeof value === 'number') {
    return { text: str, className: 'tabular font-mono text-[var(--text)]' }
  }
  if (MONO_EVIDENCE_KEYS.has(key)) {
    return { text: str, className: 'font-mono break-all text-[var(--text)]' }
  }
  return { text: str, className: 'break-words text-[var(--text)]' }
}

export default function AlertFeed({
  alerts,
  newIds,
  newBatchCount,
  loading,
  error,
  authExpired,
}: AlertFeedProps) {
  const [filter, setFilter] = useState<FilterKey>('all')
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())

  const counts = useMemo(() => {
    const map: Record<FilterKey, number> = {
      all: alerts.length,
      attack: 0,
      auth: 0,
      block: 0,
      admin: 0,
      system: 0,
    }
    for (const item of alerts) {
      const group = alertTypeInfo(item.type).group
      map[group] += 1
    }
    return map
  }, [alerts])

  const filteredAlerts = useMemo(() => {
    if (filter === 'all') return alerts
    return alerts.filter((item) => alertTypeInfo(item.type).group === filter)
  }, [alerts, filter])

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <section className="panel-surface p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          Luồng cảnh báo trực tiếp
        </h2>
        <div aria-live="polite" className="text-xs font-medium text-[var(--accent)] min-h-[16px]">
          {newBatchCount > 0 ? `${newBatchCount} cảnh báo mới` : ''}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((item) => {
          const active = filter === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-medium border transition-colors duration-180 cursor-pointer ${
                active
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--raised)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--edge)]'
              }`}
            >
              <span>{item.label}</span>
              <span className="tabular font-mono">{counts[item.id]}</span>
            </button>
          )
        })}
      </div>

      {authExpired ? (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
        >
          Phiên đăng nhập quản trị đã hết. Hãy đăng nhập lại bằng ví chủ sàn.
        </div>
      ) : (
        error && (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
          >
            {error}
          </div>
        )
      )}

      {loading && alerts.length === 0 ? (
        <div className="space-y-2" aria-busy="true">
          <div className="h-12 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-12 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-12 w-full skeleton-shimmer rounded-[6px]" />
        </div>
      ) : alerts.length === 0 ? (
        <p className="text-xs text-[var(--muted)] py-6 text-center">
          Chưa có cảnh báo nào. Thử chạy công cụ demo tấn công để xem cảnh báo hiện ra tại đây.
        </p>
      ) : filteredAlerts.length === 0 ? (
        <p className="text-xs text-[var(--muted)] py-6 text-center">
          Không có cảnh báo nào trong nhóm này.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-[8px] overflow-hidden">
          {filteredAlerts.map((alert) => {
            const info = alertTypeInfo(alert.type)
            const isNew = newIds.has(alert.id)
            const isExpanded = expandedIds.has(alert.id)
            const evidenceEntries = alert.evidence ? Object.entries(alert.evidence) : []

            return (
              <li
                key={alert.id}
                data-severity={info.severity}
                className={`bg-[var(--raised)] ${isNew ? 'alert-row-new' : ''}`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpand(alert.id)}
                  className="w-full text-left px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 hover:bg-[var(--raised-hover)] transition-colors duration-180 cursor-pointer text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 shrink-0 text-[var(--muted)]">
                    {isExpanded ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={14} aria-hidden="true" />
                    )}
                    <span className="tabular font-mono" title={formatFullDateTime(alert.ts)}>
                      {formatTimeOnly(alert.ts)}
                    </span>
                  </span>

                  <span className={`${severityBadgeClass(info.severity)} shrink-0`}>
                    {info.label}
                  </span>

                  <span className="flex-1 min-w-[180px] text-[var(--text)] break-words">
                    {alert.message}
                  </span>

                  <span className="font-mono text-[var(--muted)] shrink-0">
                    {alert.ip ?? '—'}
                  </span>

                  <span className={`${actionBadgeClass(alert.action)} shrink-0`}>
                    {alertActionLabel(alert.action)}
                  </span>
                </button>

                {isExpanded && (
                  <div className="px-4 py-3 border-t border-[var(--line)] bg-[var(--panel)] text-xs">
                    <table className="w-full text-left border-collapse">
                      <tbody>
                        {evidenceEntries.map(([key, val]) => {
                          const label = EVIDENCE_LABELS[key] ?? key
                          const formatted = renderEvidenceValue(key, val)
                          return (
                            <tr key={key} className="border-b border-[var(--line)] last:border-b-0">
                              <th className="py-1 pr-3 font-medium text-[var(--muted)] whitespace-nowrap align-top w-36">
                                {label}
                              </th>
                              <td className={`py-1 ${formatted.className}`} title={formatted.title}>
                                {formatted.text}
                              </td>
                            </tr>
                          )
                        })}
                        <tr className="border-b border-[var(--line)]">
                          <th className="py-1 pr-3 font-medium text-[var(--muted)] whitespace-nowrap align-top w-36">
                            Mã luật
                          </th>
                          <td className="py-1 font-mono text-[var(--text)]">{alert.sid}</td>
                        </tr>
                        <tr>
                          <th className="py-1 pr-3 font-medium text-[var(--muted)] whitespace-nowrap align-top w-36">
                            Chế độ
                          </th>
                          <td className="py-1 text-[var(--text)]">{alert.mode ?? '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
