import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { BlockedIp } from '../../lib/securityApi'

interface BlockedIpPanelProps {
  items: BlockedIp[]
  loading: boolean
  error: string | null
  onBlockIp: (ip: string, minutes: number, reason?: string) => Promise<void>
  onUnblockIp: (ip: string) => Promise<void>
}

const DURATION_OPTIONS = [
  { label: '10 phút', value: 10 },
  { label: '1 giờ', value: 60 },
  { label: '24 giờ', value: 1440 },
  { label: 'Vĩnh viễn', value: 0 },
]

function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.')
  if (parts.length !== 4) return false
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false
    if (part.length > 1 && part.startsWith('0')) return false
    const num = Number(part)
    return num >= 0 && num <= 255
  })
}

function isValidIpv6(ip: string): boolean {
  if (!ip.includes(':')) return false
  if (/[^0-9a-fA-F:.]/.test(ip)) return false
  const doubleColonParts = ip.split('::')
  if (doubleColonParts.length > 2) return false

  const checkGroup = (group: string) => /^[0-9a-fA-F]{1,4}$/.test(group)
  const segments = ip.split(':')

  const last = segments[segments.length - 1]
  let ipv4Tail = false
  if (last.includes('.')) {
    if (!isValidIpv4(last)) return false
    ipv4Tail = true
  }

  if (doubleColonParts.length === 1) {
    const expected = ipv4Tail ? 7 : 8
    if (segments.length !== expected) return false
    const hexSegments = ipv4Tail ? segments.slice(0, -1) : segments
    return hexSegments.every(checkGroup)
  }

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : []
  const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : []
  const rightHex = ipv4Tail ? right.slice(0, -1) : right
  const totalCount = left.length + rightHex.length + (ipv4Tail ? 2 : 0)
  if (totalCount >= 8) return false
  return left.every(checkGroup) && rightHex.every(checkGroup)
}

function isValidIp(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  return isValidIpv4(trimmed) || isValidIpv6(trimmed)
}

function formatRemaining(expiresAt: string | null, nowMs: number): string {
  if (expiresAt === null) return 'Vĩnh viễn'
  const target = Date.parse(expiresAt)
  if (Number.isNaN(target)) return 'Vĩnh viễn'
  const sec = Math.max(0, Math.ceil((target - nowMs) / 1000))
  const m = Math.floor(sec / 60)
  const s = String(sec % 60).padStart(2, '0')
  return `còn ${m}:${s}`
}

export default function BlockedIpPanel({
  items,
  loading,
  error,
  onBlockIp,
  onUnblockIp,
}: BlockedIpPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [unblockingIp, setUnblockingIp] = useState<string | null>(null)
  const [unblockError, setUnblockError] = useState<string | null>(null)

  const [ipInput, setIpInput] = useState('')
  const [minutes, setMinutes] = useState<number>(10)
  const [reasonInput, setReasonInput] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => {
      window.clearInterval(timer)
    }
  }, [])

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (item.expiresAt === null) return true
      const target = Date.parse(item.expiresAt)
      if (Number.isNaN(target)) return true
      return target > nowMs
    })
  }, [items, nowMs])

  const handleUnblock = async (ip: string) => {
    setUnblockError(null)
    setUnblockingIp(ip)
    try {
      await onUnblockIp(ip)
    } catch (err) {
      setUnblockError(err instanceof Error ? err.message : 'Không thể bỏ chặn IP.')
    } finally {
      setUnblockingIp(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const trimmedIp = ipInput.trim()
    if (!isValidIp(trimmedIp)) {
      setFormError('Địa chỉ IP không hợp lệ.')
      return
    }
    const trimmedReason = reasonInput.trim().slice(0, 200)
    setFormBusy(true)
    try {
      await onBlockIp(trimmedIp, minutes, trimmedReason || undefined)
      setIpInput('')
      setReasonInput('')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể chặn IP.')
    } finally {
      setFormBusy(false)
    }
  }

  return (
    <section className="panel-surface p-4 sm:p-5 space-y-5">
      <div className="space-y-3">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          IP đang bị chặn
        </h2>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
          >
            {error}
          </div>
        )}

        {unblockError && (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
          >
            {unblockError}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="space-y-2" aria-busy="true">
            <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
          </div>
        ) : visibleItems.length === 0 ? (
          <p className="text-xs text-[var(--muted)] py-2">Không có IP nào bị chặn.</p>
        ) : (
          <ul className="space-y-2">
            {visibleItems.map((item) => {
              const busy = unblockingIp === item.ip
              return (
                <li
                  key={item.ip}
                  className="rounded-[6px] border border-[var(--line)] bg-[var(--raised)] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono font-semibold text-sm text-[var(--text)] break-all">
                        {item.ip}
                      </div>
                      <p className="text-[var(--muted)] break-words">{item.reason}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Bỏ chặn IP ${item.ip}`}
                      onClick={() => void handleUnblock(item.ip)}
                      className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs shrink-0"
                    >
                      {busy ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <span>Bỏ chặn</span>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--line)] text-[var(--muted)]">
                    <span>{item.source === 'auto' ? 'Tự động (IPS)' : 'Quản trị viên'}</span>
                    <span className="tabular font-mono text-[var(--text)]">
                      {formatRemaining(item.expiresAt, nowMs)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="pt-4 border-t border-[var(--line)] space-y-3">
        <h3 className="font-sans font-semibold text-sm text-[var(--text)]">Chặn IP thủ công</h3>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label htmlFor="block-ip-input" className="block font-medium text-[var(--text)]">
              Địa chỉ IP
            </label>
            <input
              id="block-ip-input"
              type="text"
              value={ipInput}
              disabled={formBusy}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="Ví dụ: 203.0.113.10"
              className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] font-mono text-xs text-[var(--text)] focus:border-[var(--accent)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="block-ip-duration" className="block font-medium text-[var(--text)]">
              Thời gian
            </label>
            <select
              id="block-ip-duration"
              value={minutes}
              disabled={formBusy}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
            >
              {DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="block-ip-reason" className="block font-medium text-[var(--text)]">
              Lý do
            </label>
            <input
              id="block-ip-reason"
              type="text"
              maxLength={200}
              value={reasonInput}
              disabled={formBusy}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder="Không bắt buộc"
              className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
            />
          </div>

          <button type="submit" disabled={formBusy} className="btn-danger w-full">
            {formBusy ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                <span>Đang xử lý…</span>
              </>
            ) : (
              <span>Chặn IP</span>
            )}
          </button>

          {formError && (
            <p role="alert" className="text-xs text-[var(--down)]">
              {formError}
            </p>
          )}
        </form>

        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Phiên đăng nhập của chủ sàn không bị chặn, kể cả khi IP của chủ sàn nằm trong danh sách.
        </p>
      </div>
    </section>
  )
}
