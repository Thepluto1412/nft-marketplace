import { AlertCircle, ExternalLink, Info, Loader2 } from 'lucide-react'
import { txLink } from '../chain/networks'
import type { TxState } from '../hooks/useTx'
import { useI18n } from '../i18n'

interface TxStatusBannerProps {
  state: TxState
  className?: string
}

function shortHash(hash: string): string {
  if (hash.length <= 18) return hash
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`
}

export default function TxStatusBanner({ state, className = '' }: TxStatusBannerProps) {
  const { t } = useI18n()
  if (state.status === 'idle') {
    return <div aria-live="polite" className="sr-only" />
  }

  if (state.status === 'preflight') {
    return (
      <div
        aria-live="polite"
        className={`relative overflow-hidden flex items-center gap-2 px-3 py-2 rounded-[6px] border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--muted)] ${className}`}
      >
        <Loader2 size={14} className="animate-spin text-[var(--accent)] shrink-0" aria-hidden="true" />
        <span>{t('common.txPreflight')}</span>
      </div>
    )
  }

  if (state.status === 'awaiting_signature') {
    return (
      <div
        aria-live="polite"
        className={`relative overflow-hidden flex items-center gap-2 px-3 py-2 rounded-[6px] border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--text)] ${className}`}
      >
        <Loader2 size={14} className="animate-spin text-[var(--accent)] shrink-0" aria-hidden="true" />
        <span>{t('common.txAwaitingSignature')}</span>
      </div>
    )
  }

  if (state.status === 'pending') {
    const href = txLink(state.hash)
    return (
      <div
        aria-live="polite"
        className={`relative overflow-hidden flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] text-xs text-[var(--text)] ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 size={14} className="animate-spin text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span className="truncate">{t('common.txPending')}</span>
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[11px] text-[var(--accent)] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>{shortHash(state.hash)}</span>
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        ) : (
          <span title={state.hash} className="font-mono text-[11px] text-[var(--muted)] shrink-0">
            {shortHash(state.hash)}
          </span>
        )}
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--accent-soft)] overflow-hidden" aria-hidden="true">
          <div className="h-full w-1/3 bg-[var(--accent)] anim-indeterminate" />
        </div>
      </div>
    )
  }

  if (state.status === 'confirmed') {
    const href = txLink(state.hash)
    return (
      <div
        aria-live="polite"
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] border border-[var(--up-border)] bg-[var(--up-soft)] text-xs text-[var(--up)] ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            className="shrink-0"
            aria-hidden="true"
          >
            <path
              d="M3.5 8.5L6.5 11.5L12.5 4.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="anim-check-draw"
            />
          </svg>
          <span className="truncate">
            {t('common.txConfirmedAtBlock', { block: state.blockNumber })}
          </span>
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-[11px] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>{shortHash(state.hash)}</span>
            <ExternalLink size={11} aria-hidden="true" />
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
        className={`flex items-center gap-2 px-3 py-2 rounded-[6px] border border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--muted)] ${className}`}
      >
        <Info size={14} className="shrink-0" aria-hidden="true" />
        <span>{state.reason}</span>
      </div>
    )
  }

  return (
    <div
      aria-live="polite"
      className={`flex items-start gap-2 px-3 py-2 rounded-[6px] border border-[var(--down-border)] bg-[var(--down-soft)] text-xs text-[var(--down)] ${className}`}
    >
      <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span className="break-words">{state.reason}</span>
    </div>
  )
}
