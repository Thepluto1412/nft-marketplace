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
 * Thẻ chuyển khoản ngân hàng VietQR động bố cục rộng rãi, kèm đồng hồ đếm ngược và nút sao chép nhanh.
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
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[8px] bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center justify-center shrink-0">
            <Landmark size={18} className="text-[var(--warn)]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs text-[var(--muted)]">Thanh toán đơn hàng</div>
            <div className="font-mono font-bold text-2xl text-[var(--text)] tabular leading-tight">
              {formatVnd(amountVnd)}
            </div>
          </div>
        </div>
        <span className="badge badge-accent px-2.5 py-1">QR động</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        <div className="space-y-2.5 text-center mx-auto sm:mx-0">
          <div className="p-3 bg-white rounded-[10px] border border-[var(--edge)] inline-block">
            <img
              src={bankTransfer.qrDataUri}
              alt="Mã VietQR động của đơn này"
              className="w-[224px] h-[224px] block"
            />
          </div>
          <p className="text-xs text-[var(--muted)] inline-flex items-center justify-center gap-1.5">
            <QrCode size={13} aria-hidden="true" />
            <span>Mở ứng dụng ngân hàng để quét mã</span>
          </p>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="text-xs font-semibold text-[var(--text)] tracking-wide">
            Thông tin chuyển khoản
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">Ngân hàng</div>
            <div className="text-sm font-semibold text-[var(--text)]">{bankTransfer.bankName}</div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">Số tài khoản</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-sm font-mono font-semibold text-[var(--text)]">
                {bankTransfer.accountNumber}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('account', bankTransfer.accountNumber)}
                aria-label="Sao chép số tài khoản"
                className="p-2 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
              >
                {copiedField === 'account' ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--muted)]">Chủ tài khoản</div>
            <div className="text-sm font-semibold text-[var(--text)]">
              {bankTransfer.accountName}
            </div>
          </div>

          <div className="p-3 rounded-[8px] bg-[var(--raised)] border border-[var(--edge)] space-y-1">
            <div className="text-xs text-[var(--muted)]">Nội dung chuyển khoản</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs sm:text-sm font-mono font-semibold text-[var(--accent)] break-all">
                {bankTransfer.transferCode}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('code', bankTransfer.transferCode)}
                aria-label="Sao chép nội dung chuyển khoản"
                className="p-2 rounded-[6px] bg-[var(--panel)] border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
              >
                {copiedField === 'code' ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            {bankTransfer.transferCode.startsWith('SEVQR ') && (
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Nếu nhập tay, giữ nguyên cả dòng, kể cả chữ SEVQR ở đầu. Thiếu chữ này, ngân hàng
                không báo giao dịch về và đơn không tự hoàn tất.
              </p>
            )}
          </div>

          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Quét mã QR động của giao dịch này và kiểm tra số tiền trong ứng dụng ngân hàng. Hệ
            thống tự đối soát theo nội dung chuyển khoản.
          </p>
        </div>
      </div>

      <div className="p-3 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
          <Clock size={15} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <span>
            {remaining === '00:00'
              ? 'Nếu bạn đã chuyển khoản, đơn vẫn được ghi nhận khi ngân hàng báo về. Quá 30 phút chưa thấy, hãy gửi yêu cầu hỗ trợ kèm mã đơn.'
              : 'Đang chờ thanh toán'}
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
              <span>Kiểm tra</span>
            </button>
          )}
          <span className="font-mono text-sm font-semibold text-[var(--text)] tabular">
            {remaining}
          </span>
        </div>
      </div>

      <p className="text-xs text-[var(--muted)] text-center leading-relaxed">
        Tự động kiểm tra thanh toán mỗi 5 giây. Giao dịch sai số tiền hoặc quá hạn cần được hỗ trợ
        kiểm tra.
      </p>
    </div>
  )
}
