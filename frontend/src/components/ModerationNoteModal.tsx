import { useEffect, useState, type FormEvent } from 'react'
import { TEXT_LIMITS } from '../lib/supportApi'
import ModalDialog from './ModalDialog'

interface ModerationNoteModalProps {
  open: boolean
  mode: 'hide' | 'dismiss'
  lot: string
  onClose: () => void
  onConfirm: (note: string) => Promise<void>
}

export default function ModerationNoteModal({
  open,
  mode,
  lot,
  onClose,
  onConfirm,
}: ModerationNoteModalProps) {
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setNote('')
    setSubmitting(false)
    setErrorMsg(null)
  }, [open, mode, lot])

  const trimmed = note.trim()
  const isValid =
    trimmed.length >= TEXT_LIMITS.note.min && trimmed.length <= TEXT_LIMITS.note.max
  const canSubmit = isValid && !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await onConfirm(trimmed)
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể thực hiện thao tác.')
    } finally {
      setSubmitting(false)
    }
  }

  const isHide = mode === 'hide'

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose()
      }}
      disableClose={submitting}
      title={isHide ? `Ẩn ${lot}` : 'Bỏ qua báo cáo'}
      subtitle={isHide ? undefined : lot}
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

        {isHide && (
          <p className="text-[var(--muted)] leading-relaxed">
            Atalier sẽ ngừng hiển thị nội dung NFT này, gỡ khỏi Phòng tranh và tìm kiếm, tắt nút mua và niêm yết. Mọi báo cáo đang chờ của NFT này được đánh dấu đã xử lý. Dữ liệu trên blockchain không đổi, và bạn bỏ ẩn được bất cứ lúc nào.
          </p>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="moderation-note-input" className="font-medium text-[var(--text)]">
              {isHide ? 'Lý do công khai' : 'Ghi chú cho người báo cáo'}
            </label>
            <span className="tabular font-mono text-[var(--muted)]">
              {note.length}/{TEXT_LIMITS.note.max}
            </span>
          </div>
          <input
            id="moderation-note-input"
            type="text"
            maxLength={TEXT_LIMITS.note.max}
            value={note}
            disabled={submitting}
            aria-describedby="moderation-note-hint"
            onChange={(e) => setNote(e.target.value)}
            className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
          />
          <p id="moderation-note-hint" className="text-[var(--muted)] leading-relaxed">
            {isHide
              ? 'Hiện trên trang NFT cho mọi người. 5–200 ký tự, không ghi thông tin cá nhân.'
              : 'Người báo cáo đọc được ghi chú này. 5–200 ký tự.'}
          </p>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary flex-1"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={isHide ? 'btn-danger flex-1' : 'btn-secondary flex-1'}
          >
            {submitting ? 'Đang gửi…' : isHide ? 'Ẩn NFT' : 'Bỏ qua báo cáo'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
