import { useEffect, useState } from 'react'
import { Check, Clock, Copy, Landmark, QrCode, RefreshCw } from 'lucide-react'
import { copyText } from '../lib/clipboard'
import { formatVnd, type BankTransferDetails } from '../lib/fiatApi'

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
 * Thẻ chuyển khoản ngân hàng VietQR động kèm đồng hồ đếm ngược và nút sao chép nhanh.
 */
export default function RealBankQrCard({
  amountVnd,
  bankTransfer,
  expiresAt,
  checking = false,
  onRefresh,
}: Props) {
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
    <div className="space-y-3 text-xs">
      <div className="p-3.5 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center justify-center shrink-0">
              <Landmark size={16} className="text-[var(--warn)]" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--muted)]">Thanh toán đơn hàng</div>
              <div className="font-mono font-bold text-lg text-[var(--text)] tabular leading-tight">
                {formatVnd(amountVnd)}
              </div>
            </div>
          </div>
          <span className="badge badge-accent">QR động</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[176px_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-2 text-center">
            <div className="p-2.5 bg-white rounded-[8px] border border-[var(--edge)] inline-block">
              <img
                src={bankTransfer.qrDataUri}
                alt={`Mã VietQR động cho đơn ${bankTransfer.transferCode}`}
                className="w-[152px] h-[152px] block"
              />
            </div>
            <p className="text-[11px] text-[var(--muted)] inline-flex items-center justify-center gap-1">
              <QrCode size={12} aria-hidden="true" />
              <span>Mở ứng dụng ngân hàng để quét mã</span>
            </p>
          </div>

          <div className="space-y-2.5 min-w-0">
            <div className="text-[11px] font-semibold text-[var(--text)] uppercase tracking-wider">
              Thông tin chuyển khoản
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-[var(--muted)]">Ngân hàng</div>
              <div className="font-medium text-[var(--text)]">{bankTransfer.bankName}</div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-[var(--muted)]">Số tài khoản</div>
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono font-semibold text-[var(--text)] break-all">
                  {bankTransfer.accountNumber}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy('account', bankTransfer.accountNumber)}
                  aria-label="Sao chép số tài khoản"
                  className="p-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
                >
                  {copiedField === 'account' ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] text-[var(--muted)]">Chủ tài khoản</div>
              <div className="font-medium text-[var(--text)]">{bankTransfer.accountName}</div>
            </div>

            <div className="p-2.5 rounded-[6px] bg-[var(--panel)] border border-[var(--edge)] space-y-1">
              <div className="text-[11px] text-[var(--muted)]">Mã hóa đơn (nội dung chuyển khoản)</div>
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono font-semibold text-[var(--accent)] break-all">
                  {bankTransfer.transferCode}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy('code', bankTransfer.transferCode)}
                  aria-label="Sao chép mã hóa đơn"
                  className="p-1.5 rounded bg-[var(--raised)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
                >
                  {copiedField === 'code' ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-[var(--muted)] leading-relaxed">
              Quét mã QR động của giao dịch này và kiểm tra đúng số tiền trong ứng dụng ngân hàng.
              Hệ thống tự đối soát theo mã hóa đơn.
            </p>
          </div>
        </div>
      </div>

      <div className="p-2.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-[var(--muted)]">
          <Clock size={14} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span>{remaining === '00:00' ? 'Đơn đã quá thời gian chờ' : 'Đang chờ thanh toán'}</span>
        </div>
        <div className="inline-flex items-center gap-2.5">
          {onRefresh && (
            <button
              type="button"
              disabled={checking}
              onClick={onRefresh}
              className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
            >
              <RefreshCw size={12} className={checking ? 'animate-spin' : ''} aria-hidden="true" />
              <span>Kiểm tra</span>
            </button>
          )}
          <span className="font-mono font-semibold text-[var(--text)] tabular">{remaining}</span>
        </div>
      </div>

      <p className="text-[11px] text-[var(--muted)] text-center leading-relaxed">
        Tự động kiểm tra thanh toán mỗi 5 giây. Giao dịch sai số tiền hoặc quá hạn cần được hỗ trợ
        kiểm tra.
      </p>
    </div>
  )
}
