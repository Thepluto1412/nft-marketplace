import { ExternalLink, Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react'
import type { TxState } from '../hooks/useTx'

interface TxBannerProps {
  tx: TxState
  onDismiss?: () => void
}

const STATUS_MAP = {
  signing: { icon: Loader2, label: 'Đang chờ ký trong wallet…', cls: 'badge-pending', spin: true },
  pending: { icon: Clock,   label: 'Đang xử lý trên blockchain…', cls: 'badge-pending', spin: false },
  success: { icon: CheckCircle2, label: 'Giao dịch thành công!', cls: 'badge-success', spin: false },
  error:   { icon: XCircle,  label: 'Giao dịch thất bại', cls: 'badge-error', spin: false },
}

export default function TxBanner({ tx, onDismiss }: TxBannerProps) {
  if (tx.status === 'idle') return null
  const cfg = STATUS_MAP[tx.status]
  const Icon = cfg.icon

  return (
    <div className="animate-slide-up border border-[var(--border)] bg-[var(--bg-card)] p-4 flex flex-col gap-2 mt-3 text-sm">
      <div className="flex items-center gap-2">
        <span className={`badge ${cfg.cls}`}>
          <Icon size={12} className={cfg.spin ? 'animate-spin' : ''} />
          {cfg.label}
        </span>
        {onDismiss && tx.status !== 'signing' && tx.status !== 'pending' && (
          <button onClick={onDismiss} className="ml-auto text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors text-xs">
            Đóng
          </button>
        )}
      </div>

      {tx.error && (
        <p className="text-xs text-[var(--accent)] font-mono leading-relaxed">{tx.error}</p>
      )}

      {tx.explorerUrl && (
        <a
          href={tx.explorerUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
        >
          <ExternalLink size={11} />
          Xem trên Etherscan
        </a>
      )}
    </div>
  )
}
