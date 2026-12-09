import { Loader2, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { SecurityMode } from '../../lib/securityApi'

interface ModeSwitchProps {
  mode: SecurityMode | null
  busy: boolean
  pendingMode: SecurityMode | null
  error: string | null
  onChangeMode: (next: SecurityMode) => void
}

export default function ModeSwitch({
  mode,
  busy,
  pendingMode,
  error,
  onChangeMode,
}: ModeSwitchProps) {
  const isIds = mode === 'IDS'
  const isIps = mode === 'IPS'

  return (
    <section className="panel-surface p-4 sm:p-5 space-y-3">
      <div
        role="radiogroup"
        aria-label="Chế độ tường lửa ứng dụng"
        className="grid grid-cols-1 md:grid-cols-2 gap-3"
      >
        <button
          type="button"
          role="radio"
          aria-checked={isIds}
          disabled={busy || mode === null}
          onClick={() => {
            if (!isIds && !busy) onChangeMode('IDS')
          }}
          className={`text-left rounded-[8px] border p-4 transition-colors duration-180 cursor-pointer disabled:cursor-not-allowed ${
            isIds
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--line)] bg-[var(--raised)] hover:border-[var(--edge)]'
          } ${busy && pendingMode === 'IDS' ? 'opacity-80' : ''}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-2 font-semibold text-base ${
                isIds ? 'text-[var(--accent)]' : 'text-[var(--text)]'
              }`}
            >
              <ShieldCheck size={18} aria-hidden="true" />
              <span>IDS · Chỉ phát hiện</span>
            </span>
            {busy && pendingMode === 'IDS' ? (
              <span className="badge badge-accent">
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                <span>Đang chuyển…</span>
              </span>
            ) : isIds ? (
              <span className="badge badge-accent">Đang bật</span>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-[var(--muted)] leading-relaxed">
            Ghi lại yêu cầu tấn công nhưng vẫn cho đi qua. Dùng để theo dõi, tránh chặn nhầm.
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={isIps}
          disabled={busy || mode === null}
          onClick={() => {
            if (!isIps && !busy) onChangeMode('IPS')
          }}
          className={`text-left rounded-[8px] border p-4 transition-colors duration-180 cursor-pointer disabled:cursor-not-allowed ${
            isIps
              ? 'border-[var(--down-border)] bg-[var(--down-soft)]'
              : 'border-[var(--line)] bg-[var(--raised)] hover:border-[var(--edge)]'
          } ${busy && pendingMode === 'IPS' ? 'opacity-80' : ''}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-2 font-semibold text-base ${
                isIps ? 'text-[var(--down)]' : 'text-[var(--text)]'
              }`}
            >
              <ShieldAlert size={18} aria-hidden="true" />
              <span>IPS · Phát hiện và chặn</span>
            </span>
            {busy && pendingMode === 'IPS' ? (
              <span className="badge badge-down">
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                <span>Đang chuyển…</span>
              </span>
            ) : isIps ? (
              <span className="badge badge-down">Đang bật</span>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-[var(--muted)] leading-relaxed">
            Chặn ngay yêu cầu tấn công (mã 403). IP gửi 5 yêu cầu tấn công trong 10 phút bị chặn 10 phút.
          </p>
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--down)]">
          {error}
        </p>
      )}

      <p className="text-xs text-[var(--muted)] leading-relaxed">
        Giới hạn tần suất, captcha, khóa đăng nhập, xác thực hai lớp, chống CSRF và CSP luôn bật ở cả hai chế độ.
      </p>
    </section>
  )
}
