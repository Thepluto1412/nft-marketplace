import { useEffect, useState, type FormEvent } from 'react'
import { useToast } from '../context/ToastContext'
import {
  REPORT_REASON_LABELS,
  TEXT_LIMITS,
  createReport,
  type ReportReason,
} from '../lib/supportApi'
import ModalDialog from './ModalDialog'

interface ReportNftModalProps {
  open: boolean
  tokenId: number
  lot: string
  onClose: () => void
  onSubmitted: () => void
}

const REPORT_REASONS = Object.keys(REPORT_REASON_LABELS) as ReportReason[]

export default function ReportNftModal({
  open,
  tokenId,
  lot,
  onClose,
  onSubmitted,
}: ReportNftModalProps) {
  const { showToast } = useToast()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setReason(null)
    setDetails('')
    setSubmitting(false)
    setErrorMsg(null)
  }, [open, tokenId])

  const trimmedDetails = details.trim()
  const detailsValid =
    trimmedDetails.length <= TEXT_LIMITS.details.max &&
    (reason !== 'other' || trimmedDetails.length >= TEXT_LIMITS.details.minForOther)
  const canSubmit = reason !== null && detailsValid && !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !reason) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await createReport({
        tokenId,
        reason,
        details: trimmedDetails ? trimmedDetails : undefined,
      })
      onSubmitted()
      showToast(
        'success',
        'Đã gửi báo cáo',
        'Quản trị viên sẽ xem xét. Theo dõi kết quả ở Trung tâm hỗ trợ.',
      )
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi báo cáo.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose()
      }}
      disableClose={submitting}
      title="Báo cáo vi phạm"
      subtitle={lot}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="font-medium text-[var(--text)] mb-1">Lý do</legend>
          <div className="space-y-1.5">
            {REPORT_REASONS.map((key) => (
              <label
                key={key}
                className="flex items-start gap-2.5 p-2 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] hover:border-[var(--edge)] cursor-pointer"
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={key}
                  checked={reason === key}
                  disabled={submitting}
                  onChange={() => setReason(key)}
                  className="mt-0.5 accent-[var(--accent)] cursor-pointer"
                />
                <span className="text-[var(--text)]">{REPORT_REASON_LABELS[key]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="report-details-input" className="font-medium text-[var(--text)]">
              {reason === 'other'
                ? 'Mô tả thêm (bắt buộc, ít nhất 10 ký tự)'
                : 'Mô tả thêm'}
            </label>
            <span className="tabular font-mono text-[var(--muted)]">
              {details.length}/{TEXT_LIMITS.details.max}
            </span>
          </div>
          <textarea
            id="report-details-input"
            rows={4}
            maxLength={TEXT_LIMITS.details.max}
            value={details}
            disabled={submitting}
            aria-describedby="report-details-hint"
            onChange={(e) => setDetails(e.target.value)}
            className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
          />
          <p id="report-details-hint" className="text-[var(--muted)] leading-relaxed">
            Nêu cụ thể điều vi phạm, ví dụ đường dẫn tới tác phẩm gốc nếu là vi phạm quyền tác giả. Không ghi thông tin cá nhân.
          </p>
        </div>

        <p className="text-[var(--muted)] leading-relaxed">
          Báo cáo gửi kèm tài khoản của bạn và chỉ quản trị viên xem được.
        </p>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary flex-1"
          >
            Hủy
          </button>
          <button type="submit" disabled={!canSubmit} className="btn-danger flex-1">
            {submitting ? 'Đang gửi…' : 'Gửi báo cáo'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
