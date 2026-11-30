import { AlertCircle, CheckCircle2, ExternalLink, Info, Loader2 } from 'lucide-react'
import { txLink } from '../chain/networks'
import type { TxState } from '../hooks/useTx'

interface TxStatusBannerProps {
  state: TxState
  className?: string
}

function shortHash(hash: string): string {
  if (hash.length <= 18) return hash
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`
}

export default function TxStatusBanner({ state, className = '' }: TxStatusBannerProps) {
  if (state.status === 'idle') {
    return <div aria-live="polite" className="sr-only" />
  }

  if (state.status === 'preflight') {
    return (
      <div
        aria-live="polite"
        className={`flex items-center gap-2 px-3 py-2 rounded border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--muted)] ${className}`}
      >
        <Loader2 size={13} className="animate-spin text-[var(--accent)] shrink-0" />
        <span>Đang kiểm tra điều kiện giao dịch…</span>
      </div>
    )
  }

  if (state.status === 'awaiting_signature') {
    return (
      <div
        aria-live="polite"
        className={`flex items-center gap-2 px-3 py-2 rounded border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--text)] ${className}`}
      >
        <Loader2 size={13} className="animate-spin text-[var(--accent)] shrink-0" />
        <span>Chờ xác nhận ký trong ví MetaMask…</span>
      </div>
    )
  }

  if (state.status === 'pending') {
    const href = txLink(state.hash)
    return (
      <div
        aria-live="polite"
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded border border-[rgba(110,139,255,0.3)] bg-[rgba(110,139,255,0.1)] text-xs text-[var(--text)] ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 size={13} className="animate-spin text-[var(--accent)] shrink-0" />
          <span className="truncate">Đang chờ xác nhận khối…</span>
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[11px] text-[var(--accent)] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>{shortHash(state.hash)}</span>
            <ExternalLink size={10} />
          </a>
        ) : (
          <span title={state.hash} className="font-mono text-[11px] text-[var(--muted)] shrink-0">
            {shortHash(state.hash)}
          </span>
        )}
      </div>
    )
  }

  if (state.status === 'confirmed') {
    const href = txLink(state.hash)
    return (
      <div
        aria-live="polite"
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded border border-[rgba(82,214,160,0.28)] bg-[rgba(82,214,160,0.1)] text-xs text-[var(--up)] ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 size={13} className="shrink-0" />
          <span className="truncate tabular font-mono">Đã xác nhận ở khối #{state.blockNumber}</span>
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[11px] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>{shortHash(state.hash)}</span>
            <ExternalLink size={10} />
          </a>
        ) : (
          <span title={state.hash} className="font-mono text-[11px] shrink-0">
            {shortHash(state.hash)}
          </span>
        )}
      </div>
    )
  }

  if (state.status === 'rejected') {
    return (
      <div
        aria-live="polite"
        className={`flex items-center gap-2 px-3 py-2 rounded border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--muted)] ${className}`}
      >
        <Info size={13} className="shrink-0" />
        <span>{state.reason}</span>
      </div>
    )
  }

  return (
    <div
      aria-live="polite"
      className={`flex items-start gap-2 px-3 py-2 rounded border border-[rgba(255,123,123,0.3)] bg-[rgba(255,123,123,0.12)] text-xs text-[var(--down)] ${className}`}
    >
      <AlertCircle size={13} className="shrink-0 mt-0.5" />
      <span className="break-words">{state.reason}</span>
    </div>
  )
}
