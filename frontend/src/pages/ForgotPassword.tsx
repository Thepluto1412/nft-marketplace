import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, MailCheck } from 'lucide-react'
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

function readTokenFromLocation(): string | null {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash) {
    const fromHash = new URLSearchParams(hash).get('token')?.trim()
    if (fromHash && fromHash.length >= 32) return fromHash
  }
  const fromQuery = new URLSearchParams(window.location.search).get('token')?.trim()
  if (fromQuery && fromQuery.length >= 32) return fromQuery
  return null
}

type Step = 'request' | 'sent' | 'reset' | 'done'

export default function ForgotPassword() {
  const { config, status: configStatus } = useRuntimeConfig()
  const [step, setStep] = useState<Step>('request')

  const [email, setEmail] = useState('')
  const [requestResult, setRequestResult] = useState<ForgotPasswordResponse | null>(null)
  const [stageText, setStageText] = useState<string | null>(null)

  const [token, setToken] = useState('')
  const [fromEmailLink, setFromEmailLink] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [doneMessage, setDoneMessage] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Quên mật khẩu — Atelier'
    const urlToken = readTokenFromLocation()
    if (urlToken) {
      setToken(urlToken)
      setFromEmailLink(true)
      setStep('reset')
      // Xóa token khỏi thanh địa chỉ trình duyệt ngay sau khi đọc.
      window.history.replaceState(null, '', '/forgot-password')
    }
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
      setStep('sent')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đặt lại mật khẩu.')
    } finally {
      setBusy(false)
      setStageText(null)
    }
  }

  const handleOpenPreviewLink = () => {
    if (!requestResult?.previewToken) return
    setToken(requestResult.previewToken)
    setFromEmailLink(true)
    setError(null)
    setStep('reset')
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
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
            Tài khoản Atelier
          </p>
          <div className="flex items-center gap-2">
            <KeyRound size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h1 className="font-sans font-semibold text-xl text-[var(--text)]">
              {step === 'reset' ? 'Thiết lập mật khẩu mới' : 'Quên mật khẩu?'}
            </h1>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            {step === 'reset'
              ? 'Nhập mật khẩu mới cho tài khoản của bạn. Sau khi đổi xong, mọi phiên đăng nhập cũ sẽ tự động đăng xuất.'
              : 'Nhập email đã xác minh (KYC mức 1) của tài khoản mật khẩu để nhận liên kết đặt lại mật khẩu dùng một lần.'}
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
        ) : step === 'sent' ? (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-2">
              <MailCheck size={22} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-semibold text-sm text-[var(--text)]">Hướng dẫn khôi phục</h2>
              <p className="text-[var(--muted)] leading-relaxed">
                {requestResult?.message ??
                  'Nếu email này đã được xác minh cho một tài khoản mật khẩu, liên kết đặt lại mật khẩu đã được gửi.'}{' '}
                Liên kết có hiệu lực trong 15 phút và chỉ dùng được một lần.
              </p>
            </div>

            {requestResult?.simulated && requestResult.previewToken && (
              <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] space-y-2.5 leading-relaxed">
                <p>{requestResult.notice}</p>
                <button
                  type="button"
                  onClick={handleOpenPreviewLink}
                  className="btn-primary w-full"
                >
                  Mở liên kết đặt lại mật khẩu (mô phỏng)
                </button>
              </div>
            )}

            <Link to="/login" className="btn-secondary w-full justify-center">
              Quay lại đăng nhập
            </Link>

            <button
              type="button"
              onClick={() => {
                setError(null)
                setFromEmailLink(false)
                setStep('reset')
              }}
              className="w-full text-center text-[var(--muted)] hover:text-[var(--text)] underline"
            >
              Hoặc nhập mã đặt lại thủ công
            </button>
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
                    Máy chủ đang ở chế độ gửi email <strong>mô phỏng</strong> (chưa bật Resend nên
                    chưa gửi thư tới hộp thư thật).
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
                  <span>Gửi hướng dẫn đặt lại</span>
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleReset(e)} className="space-y-4 text-xs">
                {!fromEmailLink && (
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
                )}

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
                      setFromEmailLink(false)
                      setStep('request')
                    }}
                    className="btn-secondary"
                  >
                    Gửi lại liên kết
                  </button>
                  <button type="submit" disabled={!canReset} className="btn-primary flex-1">
                    {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                    <span>Đặt lại mật khẩu</span>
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
