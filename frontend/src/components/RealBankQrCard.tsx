import { useEffect, useState } from 'react'
import { Check, Clock, Copy, Landmark, QrCode, RefreshCw } from 'lucide-react'
import { useI18n } from '../i18n'
import { copyText } from '../lib/clipboard'
import type { BankTransferDetails } from '../lib/fiatApi'

interface Props {
  amountVnd: number
  bankTransfer: BankTransferDetails
  expiresAt: string | null
  checking?: boolean
  onRefresh?: () => void
}

function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return '--:--'
  const target = Date.parse(expiresAt)
  if (!Number.isFinite(target)) return '--:--'
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000))
  const m = Math.floor(diffSec / 60)
  const s = diffSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * Thẻ chuyển khoản ngân hàng VietQR động bố cục rộng rãi, kèm đồng hồ đếm ngược và nút sao chép nhanh.
 */
export default function RealBankQrCard({
  amountVnd,
  bankTransfer,
  expiresAt,
  checking = false,
  onRefresh,
}: Props) {
  const { t, formatVnd } = useI18n()
  const [copiedField, setCopiedField] = useState<'account' | 'code' | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const handleCopy = async (field: 'account' | 'code', value: string) => {
    await copyText(value)
    setCopiedField(field)
    window.setTimeout(() => {
      setCopiedField((curr) => (curr === field ? null : curr))
    }, 1800)
  }

  const remaining = formatCountdown(expiresAt, nowMs)

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[8px] bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center justify-center shrink-0">
            <Landmark size={18} className="text-[var(--warn)]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs text-[var(--muted)]">{t('shop.bankOrderPayment')}</div>
            <div className="font-mono font-bold text-2xl text-[var(--text)] tabular leading-tight">
              {formatVnd(amountVnd)}
            </div>
          </div>
        </div>
        <span className="badge badge-accent px-2.5 py-1">{t('shop.dynamicQrBadge')}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        <div className="space-y-2.5 text-center mx-auto sm:mx-0">
          <div className="p-3 bg-white rounded-[10px] border border-[var(--edge)] inline-block">
            <img
              src={bankTransfer.qrDataUri}
              alt={t('shop.bankQrAlt')}
              className="w-[224px] h-[224px] block"
            />
          </div>
          <p className="text-xs text-[var(--muted)] inline-flex items-center justify-center gap-1.5">
            <QrCode size={13} aria-hidden="true" />
            <span>{t('shop.bankScanHint')}</span>
          </p>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="text-xs font-semibold text-[var(--text)] tracking-wide">
            {t('shop.bankTransferInfo')}
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">{t('shop.bankNameLabel')}</div>
            <div className="text-sm font-semibold text-[var(--text)]">{bankTransfer.bankName}</div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">{t('shop.bankAccountNumber')}</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-sm font-mono font-semibold text-[var(--text)]">
                {bankTransfer.accountNumber}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('account', bankTransfer.accountNumber)}
                aria-label={t('shop.bankCopyAccountAria')}
                className="p-2 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
              >
                {copiedField === 'account' ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">{t('shop.bankAccountName')}</div>
            <div className="text-sm font-semibold text-[var(--text)]">
              {bankTransfer.accountName}
            </div>
          </div>

          <div className="p-3 rounded-[8px] bg-[var(--raised)] border border-[var(--edge)] space-y-1">
            <div className="text-xs text-[var(--muted)]">{t('shop.bankTransferContent')}</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs sm:text-sm font-mono font-semibold text-[var(--accent)] break-all">
                {bankTransfer.transferCode}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('code', bankTransfer.transferCode)}
                aria-label={t('shop.bankCopyCodeAria')}
                className="p-2 rounded-[6px] bg-[var(--panel)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
              >
                {copiedField === 'code' ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            {bankTransfer.transferCode.startsWith('SEVQR ') && (
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {t('shop.bankSevqrWarning')}
              </p>
            )}
          </div>

          <p className="text-xs text-[var(--muted)] leading-relaxed">{t('shop.bankQrGuide')}</p>
        </div>
      </div>

      <div className="p-3 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
          <Clock size={15} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span>
            {remaining === '00:00' ? t('shop.bankExpiredHint') : t('shop.bankWaitingPayment')}
          </span>
        </div>
        <div className="inline-flex items-center gap-3">
          {onRefresh && (
            <button
              type="button"
              disabled={checking}
              onClick={onRefresh}
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline cursor-pointer"
            >
              <RefreshCw size={13} className={checking ? 'animate-spin' : ''} aria-hidden="true" />
              <span>{t('shop.bankCheckBtn')}</span>
            </button>
          )}
          <span className="font-mono text-sm font-semibold text-[var(--text)] tabular">
            {remaining}
          </span>
        </div>
      </div>

      <p className="text-xs text-[var(--muted)] text-center leading-relaxed">
        {t('shop.bankAutoPollHint')}
      </p>
    </div>
  )
}
