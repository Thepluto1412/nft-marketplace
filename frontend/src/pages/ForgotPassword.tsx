import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import {
  confirmPasswordReset,
  requestPasswordReset,
  type ForgotPasswordResponse,
} from '../lib/emailApi'
import { ApiRequestError } from '../lib/http'

function countPasswordClasses(pw: string): number {
  let count = 0
  if (/[a-z]/.test(pw)) count += 1
  if (/[A-Z]/.test(pw)) count += 1
  if (/[0-9]/.test(pw)) count += 1
  if (/[^A-Za-z0-9]/.test(pw)) count += 1
  return count
}

export default function ForgotPassword() {
  const { config, status: configStatus } = useRuntimeConfig()
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request')

  const [email, setEmail] = useState('')
  const [requestResult, setRequestResult] = useState<ForgotPasswordResponse | null>(null)
  const [stageText, setStageText] = useState<string | null>(null)

  const [token, setToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [doneMessage, setDoneMessage] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Quên mật khẩu — Atelier'
  }, [])

  const enabled =
    configStatus !== 'ok' ||
    (config?.features.passwordLogin !== false && config?.features.email !== false)

  const normalizedPw = newPassword.normalize('NFC')
  const pwLongEnough = normalizedPw.length >= 10 && normalizedPw.length <= 128
  const pwEnoughClasses = countPasswordClasses(normalizedPw) >= 3
  const pwMatches = confirmPassword.length > 0 && newPassword === confirmPassword
  const canReset = token.trim().length >= 32 && pwLongEnough && pwEnoughClasses && pwMatches && !busy

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || busy) return
    setError(null)
    setBusy(true)
    setStageText(null)
    try {
      const res = await requestPasswordReset(email.trim(), () => {
        setStageText('Đang xác minh chống máy tự động…')
      })
      setRequestResult(res)
      if (res.previewToken) {
        setToken(res.previewToken)
      }
      setStep('reset')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt lại mật khẩu.')
    } finally {
      setBusy(false)
      setStageText(null)
    }
  }

  const handleReset = async (e: FormEvent) => {
    e.preventDefault()
    if (!canReset) return
    setError(null)
    setBusy(true)
    try {
      const res = await confirmPasswordReset(token.trim(), newPassword)
      setDoneMessage(res.message)
      setToken('')
      setNewPassword('')
      setConfirmPassword('')
      setStep('done')
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
        setError(err.details.map((d) => d.message).join('; '))
      } else {
        setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-md mx-auto w-full px-3 sm:px-5 py-10 space-y-5 text-left">
      <Link
        to="/login"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>Quay lại đăng nhập</span>
      </Link>

      <section className="panel-surface p-6 space-y-5">
        <header className="space-y-1.5">
          <div className="flex items-center gap-2">
            <KeyRound size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h1 className="font-sans font-semibold text-xl text-[var(--text)]">Quên mật khẩu</h1>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Chỉ áp dụng cho tài khoản mật khẩu đã xác minh email (KYC mức 1). Mã đặt lại dùng một
            lần và hết hạn sau 15 phút.
          </p>
        </header>

        {!enabled ? (
          <p className="text-xs text-[var(--muted)]">
            Tính năng đặt lại mật khẩu qua email hiện đang tắt trên máy chủ.
          </p>
        ) : step === 'done' ? (
          <div className="space-y-4 text-xs">
            <div
              role="status"
              className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-[var(--up)] leading-relaxed"
            >
              {doneMessage}
            </div>
            <Link to="/login" className="btn-primary w-full justify-center">
              Đăng nhập bằng mật khẩu mới
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
              >
                {error}
              </div>
            )}

            {step === 'request' ? (
              <form onSubmit={(e) => void handleRequest(e)} className="space-y-4 text-xs">
                {config?.email?.simulated !== false && (
                  <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
                    Máy chủ đang ở chế độ gửi email <strong>mô phỏng</strong> (không gửi mail thật).
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="forgot-email" className="block font-medium text-[var(--text)]">
                    Email đã xác minh
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    maxLength={120}
                    autoComplete="email"
                    placeholder="ban@example.com"
                    value={email}
                    disabled={busy}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
                  />
                </div>

                {stageText && <p className="text-[var(--muted)]">{stageText}</p>}

                <button type="submit" disabled={busy || !email.trim()} className="btn-primary w-full">
                  {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                  <span>Gửi mã đặt lại mật khẩu</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setStep('reset')
                  }}
                  className="btn-secondary w-full"
                >
                  Tôi đã có mã đặt lại
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleReset(e)} className="space-y-4 text-xs">
                {requestResult && (
                  <div
                    role="status"
                    className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] text-[var(--text)] leading-relaxed space-y-2"
                  >
                    <p>{requestResult.message}</p>
                    {requestResult.simulated && requestResult.previewToken && (
                      <div className="p-2.5 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] space-y-1 break-all">
                        <p>{requestResult.notice}</p>
                        <p className="font-mono">{requestResult.previewToken}</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="reset-token" className="block font-medium text-[var(--text)]">
                    Mã đặt lại mật khẩu
                  </label>
                  <input
                    id="reset-token"
                    type="text"
                    required
                    value={token}
                    disabled={busy}
                    onChange={(e) => setToken(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] font-mono text-xs text-[var(--text)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="reset-new-pw" className="block font-medium text-[var(--text)]">
                      Mật khẩu mới
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{showPassword ? 'Ẩn' : 'Hiện'}</span>
                    </button>
                  </div>
                  <input
                    id="reset-new-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    autoComplete="new-password"
                    value={newPassword}
                    disabled={busy}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
                  />
                  <ul className="space-y-0.5 text-[var(--muted)] pl-4 list-disc">
                    <li className={pwLongEnough ? 'text-[var(--up)]' : ''}>Dài 10 đến 128 ký tự</li>
                    <li className={pwEnoughClasses ? 'text-[var(--up)]' : ''}>
                      Gồm ít nhất 3 loại: chữ thường, chữ hoa, số, ký tự đặc biệt
                    </li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-pw"
                    className="block font-medium text-[var(--text)]"
                  >
                    Nhập lại mật khẩu mới
                  </label>
                  <input
                    id="reset-confirm-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    disabled={busy}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
                  />
                  {confirmPassword && !pwMatches && (
                    <p role="alert" className="text-[var(--down)]">
                      Mật khẩu nhập lại chưa khớp.
                    </p>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError(null)
                      setStep('request')
                    }}
                    className="btn-secondary"
                  >
                    Gửi mã mới
                  </button>
                  <button type="submit" disabled={!canReset} className="btn-primary flex-1">
                    {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                    <span>Đổi mật khẩu</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  )
}
