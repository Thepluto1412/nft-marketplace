import { useState, type FormEvent } from 'react'
import {
  TEXT_LIMITS,
  formatDateTime,
  type TicketMessage,
  type TicketStatus,
} from '../lib/supportApi'

interface TicketThreadProps {
  messages: TicketMessage[]
  status: TicketStatus
  viewer: 'user' | 'admin'
  requesterLabel?: string
  onReply: (body: string) => Promise<void>
}

export default function TicketThread({
  messages,
  status,
  viewer,
  requesterLabel,
  onReply,
}: TicketThreadProps) {
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const trimmed = body.trim()
  const isValid =
    trimmed.length >= TEXT_LIMITS.body.min && trimmed.length <= TEXT_LIMITS.body.max
  const canSubmit = isValid && !submitting

  const senderLabel = (from: 'user' | 'staff') => {
    if (viewer === 'user') {
      return from === 'user' ? 'Bạn' : 'Hỗ trợ Atelier'
    }
    return from === 'user' ? (requesterLabel || 'Người dùng') : 'Quản trị viên'
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await onReply(trimmed)
      setBody('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi trả lời.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <ol className="space-y-3">
        {messages.map((msg, idx) => {
          const isStaff = msg.from === 'staff'
          return (
            <li
              key={`${msg.at}-${idx}`}
              className={`rounded-[6px] border border-[var(--line)] p-3.5 space-y-1.5 ${
                isStaff
                  ? 'bg-[var(--accent-soft)] border-l-2 border-l-[var(--accent)]'
                  : 'bg-[var(--raised)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-xs text-[var(--text)]">
                  {senderLabel(msg.from)}
                </span>
                <span className="text-xs text-[var(--muted)] tabular font-mono">
                  {formatDateTime(msg.at)}
                </span>
              </div>
              <p className="text-sm text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                {msg.body}
              </p>
            </li>
          )
        })}
      </ol>

      {status === 'closed' ? (
        <p className="text-xs text-[var(--muted)] bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3">
          Yêu cầu đã đóng.
        </p>
      ) : messages.length >= 50 ? (
        <p className="text-xs text-[var(--muted)] bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3">
          Yêu cầu đã đủ 50 tin nhắn. Hãy tạo yêu cầu mới.
        </p>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          {errorMsg && (
            <div
              id="ticket-reply-error"
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ticket-reply-input" className="font-medium text-[var(--text)]">
                {viewer === 'admin' ? 'Trả lời người dùng' : 'Trả lời'}
              </label>
              <span className="tabular font-mono text-[var(--muted)]">
                {body.length}/{TEXT_LIMITS.body.max}
              </span>
            </div>
            <textarea
              id="ticket-reply-input"
              rows={4}
              maxLength={TEXT_LIMITS.body.max}
              value={body}
              disabled={submitting}
              aria-describedby={errorMsg ? 'ticket-reply-error' : undefined}
              onChange={(e) => setBody(e.target.value)}
              className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={!canSubmit} className="btn-primary">
              {submitting ? 'Đang gửi…' : 'Gửi'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
