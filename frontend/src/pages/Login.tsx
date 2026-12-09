import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Loader2, Mail, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ApiRequestError } from '../lib/http'
import ConsentCheckboxes from '../components/ConsentCheckboxes'
import {
  OAUTH_ERROR_MESSAGES,
  OAUTH_PROVIDER_LABELS,
  completeOAuthSignup,
  fetchPendingOAuthSignup,
  fetchPendingOAuthTwoFactor,
  oauthStartUrl,
  type PendingOAuthSignup,
} from '../lib/oauthApi'

type LoginTab = 'wallet' | 'password' | 'email'
type TwoFactorMethod = LoginTab | 'oauth'

// Chỉ nhận đường dẫn nội bộ: chặn //host, /\host, ký tự điều khiển (trình duyệt hiểu \ như /)
function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001F\u007F]/.test(raw)) {
    return '/account'
  }
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return '/account'
    return url.pathname + url.search + url.hash
  } catch {
    return '/account'
  }
}

export default function Login() {
  const {
    status,
    methods,
    loginWithWallet,
    loginWithPassword,
    requestEmailLoginOtp,
    verifyEmailLoginOtp,
    completeTwoFactorLogin,
    setAuthUser,
  } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const safeNext = getSafeNext(searchParams.get('next'))

  const [tab, setTab] = useState<LoginTab>('wallet')
  const [termsChecked, setTermsChecked] = useState(false)
  const [privacyChecked, setPrivacyChecked] = useState(false)
  const [consentInvalid, setConsentInvalid] = useState(false)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [emailInput, setEmailInput] = useState('')
  const [emailOtpSent, setEmailOtpSent] = useState(false)
  const [emailOtpCode, setEmailOtpCode] = useState('')
  const [emailOtpInfo, setEmailOtpInfo] = useState<{
    message: string
    previewCode?: string
    notice?: string
  } | null>(null)
  const [emailResendLeft, setEmailResendLeft] = useState(0)

  const [submitting, setSubmitting] = useState(false)
  const [stageText, setStageText] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [twoFactorTicket, setTwoFactorTicket] = useState<string | null>(null)
  const [twoFactorMethod, setTwoFactorMethod] = useState<TwoFactorMethod>('password')
  const [pendingOAuthSignup, setPendingOAuthSignup] = useState<PendingOAuthSignup | null>(null)
  const [oauthTerms, setOauthTerms] = useState(false)
  const [oauthPrivacy, setOauthPrivacy] = useState(false)
  const [oauthConsentInvalid, setOauthConsentInvalid] = useState(false)
  const [twoFactorExpiresAtMs, setTwoFactorExpiresAtMs] = useState<number>(0)
  const [twoFactorSecondsLeft, setTwoFactorSecondsLeft] = useState<number>(0)
  const [twoFactorCode, setTwoFactorCode] = useState('')
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null)
  const twoFactorInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.title = 'Đăng nhập — Atalier'
  }, [])

  useEffect(() => {
    const oauthErr = searchParams.get('oauth_error')
    const oauth2fa = searchParams.get('oauth_2fa')
    const oauthConsent = searchParams.get('oauth_consent')
    if (!oauthErr && !oauth2fa && !oauthConsent) return

    const clearOAuthParams = () => {
      const next = new URLSearchParams(searchParams)
      next.delete('oauth_error')
      next.delete('oauth_2fa')
      next.delete('oauth_consent')
      next.delete('provider')
      setSearchParams(next, { replace: true })
    }

    if (oauthErr) {
      setErrorMsg(OAUTH_ERROR_MESSAGES[oauthErr] ?? 'Đăng nhập liên kết thất bại. Hãy thử lại.')
      clearOAuthParams()
      return
    }

    if (oauth2fa === '1') {
      clearOAuthParams()
      void fetchPendingOAuthTwoFactor()
        .then(({ ticket, expiresInSec }) => {
          setTwoFactorMethod('oauth')
          setTwoFactorTicket(ticket)
          setTwoFactorExpiresAtMs(Date.now() + expiresInSec * 1000)
          setTwoFactorSecondsLeft(expiresInSec)
          setTwoFactorCode('')
          setUseRecoveryCode(false)
          setTwoFactorError(null)
        })
        .catch((err) => {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Phiên xác thực hai lớp đã hết hạn. Hãy đăng nhập lại.',
          )
        })
      return
    }

    if (oauthConsent === '1') {
      clearOAuthParams()
      void fetchPendingOAuthSignup()
        .then((pending) => {
          setPendingOAuthSignup(pending)
          setOauthTerms(false)
          setOauthPrivacy(false)
          setOauthConsentInvalid(false)
        })
        .catch((err) => {
          setErrorMsg(
            err instanceof Error ? err.message : 'Phiên đăng ký đã hết hạn. Hãy thử lại.',
          )
        })
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const enabledTabs: LoginTab[] = [
      ...(methods.wallet ? (['wallet'] as const) : []),
      ...(methods.password ? (['password'] as const) : []),
      ...(methods.email ? (['email'] as const) : []),
    ]
    if (enabledTabs.length > 0 && !enabledTabs.includes(tab)) {
      setTab(enabledTabs[0])
    }
  }, [tab, methods.wallet, methods.password, methods.email])

  useEffect(() => {
    if (emailResendLeft <= 0) return
    const timer = window.setTimeout(() => {
      setEmailResendLeft((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [emailResendLeft])

  useEffect(() => {
    if (!twoFactorTicket) return
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((twoFactorExpiresAtMs - Date.now()) / 1000))
      setTwoFactorSecondsLeft(remaining)
      if (remaining <= 0) {
        setTwoFactorTicket(null)
        setTwoFactorCode('')
        setUseRecoveryCode(false)
        setTwoFactorError(null)
        setPassword('')
        setErrorMsg(
          twoFactorMethod === 'wallet'
            ? 'Phiên đăng nhập đã hết hạn. Hãy ký lại bằng ví.'
            : twoFactorMethod === 'oauth'
              ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại bằng Google hoặc GitHub.'
              : twoFactorMethod === 'email'
                ? 'Phiên đăng nhập đã hết hạn. Hãy yêu cầu lại mã OTP qua email.'
                : 'Phiên đăng nhập đã hết hạn. Hãy nhập lại mật khẩu.',
        )
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [twoFactorTicket, twoFactorExpiresAtMs, twoFactorMethod])

  useEffect(() => {
    if (twoFactorTicket) {
      twoFactorInputRef.current?.focus()
    }
  }, [twoFactorTicket, useRecoveryCode])

  if (status === 'authenticated') {
    return <Navigate to={safeNext} replace />
  }

  const startTwoFactorStep = (method: TwoFactorMethod, ticket: string, expiresInSec: number) => {
    setTwoFactorMethod(method)
    setTwoFactorTicket(ticket)
    setTwoFactorExpiresAtMs(Date.now() + expiresInSec * 1000)
    setTwoFactorSecondsLeft(expiresInSec)
    setTwoFactorCode('')
    setUseRecoveryCode(false)
    setTwoFactorError(null)
  }

  const resetTwoFactorState = () => {
    setTwoFactorTicket(null)
    setTwoFactorExpiresAtMs(0)
    setTwoFactorSecondsLeft(0)
    setTwoFactorCode('')
    setUseRecoveryCode(false)
    setTwoFactorError(null)
  }

  const handleTabChange = (nextTab: LoginTab) => {
    if (submitting) return
    setTab(nextTab)
    setErrorMsg(null)
    setConsentInvalid(false)
    setStageText(null)
    resetTwoFactorState()
  }

  const handleCompleteOAuthSignup = async (e: FormEvent) => {
    e.preventDefault()
    if (!oauthTerms || !oauthPrivacy) {
      setOauthConsentInvalid(true)
      return
    }
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res = await completeOAuthSignup({ consentTerms: true, consentPrivacy: true })
      setAuthUser(res.user)
      setPendingOAuthSignup(null)
      navigate(getSafeNext(res.next), { replace: true })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể hoàn tất tạo tài khoản.')
    } finally {
      setSubmitting(false)
    }
  }

  const hasOAuth = methods.google || methods.github

  const handleWalletLogin = async () => {
    setErrorMsg(null)
    setConsentInvalid(false)
    setStageText(null)
    setSubmitting(true)
    try {
      const result = await loginWithWallet(
        {
          consentTerms: termsChecked ? true : undefined,
          consentPrivacy: privacyChecked ? true : undefined,
        },
        (stage) => {
          if (stage === 'signing') {
            setStageText('Đang chờ ví ký…')
          }
        },
      )
      if (result.status === 'twoFactor') {
        startTwoFactorStep('wallet', result.ticket, result.expiresInSec)
        return
      }
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'CONSENT_REQUIRED') {
        setConsentInvalid(true)
        setErrorMsg('Lần đầu đăng nhập bằng ví này: hãy đồng ý hai mục trên rồi ký lại.')
      } else if (err instanceof Error) {
        setErrorMsg(err.message)
      } else {
        setErrorMsg('Không thể đăng nhập bằng ví.')
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setStageText(null)
    setSubmitting(true)
    try {
      const result = await loginWithPassword(username, password, (stage) => {
        if (stage === 'captcha') {
          setStageText('Đang xác minh chống máy tự động…')
        }
      })
      if (result.status === 'twoFactor') {
        setPassword('')
        startTwoFactorStep('password', result.ticket, result.expiresInSec)
        return
      }
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'LOGIN_LOCKED' && typeof err.retryAfterSec === 'number') {
          const minutes = Math.ceil(err.retryAfterSec / 60)
          setErrorMsg(`${err.message} (còn khoảng ${minutes} phút)`)
        } else {
          setErrorMsg(err.message)
        }
      } else if (err instanceof Error) {
        setErrorMsg(err.message)
      } else {
        setErrorMsg('Không thể đăng nhập.')
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handleRequestEmailOtp = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!emailInput.trim() || submitting) return
    setErrorMsg(null)
    setStageText(null)
    setSubmitting(true)
    try {
      const res = await requestEmailLoginOtp(emailInput.trim(), (stage) => {
        if (stage === 'captcha') {
          setStageText('Đang xác minh chống máy tự động…')
        }
      })
      setEmailOtpSent(true)
      setEmailOtpCode('')
      setEmailResendLeft(30)
      setEmailOtpInfo({
        message: res.message,
        ...(res.simulated && res.previewCode ? { previewCode: res.previewCode, notice: res.notice } : {}),
      })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi mã đăng nhập qua email.')
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handleVerifyEmailOtp = async (e: FormEvent) => {
    e.preventDefault()
    if (!emailInput.trim() || emailOtpCode.length < 6 || submitting) return
    setErrorMsg(null)
    setStageText(null)
    setSubmitting(true)
    try {
      const result = await verifyEmailLoginOtp(emailInput.trim(), emailOtpCode)
      if (result.status === 'twoFactor') {
        setEmailOtpCode('')
        startTwoFactorStep('email', result.ticket, result.expiresInSec)
        return
      }
      navigate(safeNext, { replace: true })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mã đăng nhập không đúng hoặc đã hết hạn.')
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handleTwoFactorSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!twoFactorTicket || submitting) return
    setTwoFactorError(null)
    setSubmitting(true)
    try {
      await completeTwoFactorLogin(twoFactorTicket, twoFactorCode)
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'TWOFA_TICKET_EXPIRED') {
        const expiredMsg =
          twoFactorMethod === 'wallet'
            ? 'Phiên đăng nhập đã hết hạn. Hãy ký lại bằng ví.'
            : twoFactorMethod === 'email'
              ? 'Phiên đăng nhập đã hết hạn. Hãy yêu cầu lại mã OTP qua email.'
              : 'Phiên đăng nhập đã hết hạn. Hãy nhập lại mật khẩu.'
        resetTwoFactorState()
        setPassword('')
        setErrorMsg(expiredMsg)
      } else if (err instanceof Error) {
        setTwoFactorError(err.message)
      } else {
        setTwoFactorError('Không thể xác thực.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const countdownText = `${Math.floor(twoFactorSecondsLeft / 60)}:${String(twoFactorSecondsLeft % 60).padStart(2, '0')}`
  const twoFactorSubmitDisabled =
    submitting || (useRecoveryCode ? twoFactorCode.trim().length === 0 : twoFactorCode.length < 6)

  return (
    <div className="max-w-lg mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Đăng nhập
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Mua bán NFT không cần đăng nhập: chỉ cần kết nối ví. Tài khoản dùng cho trung tâm hỗ trợ, báo cáo NFT vi phạm và trang kiểm duyệt.
        </p>
      </header>

      {status === 'loading' ? (
        <section className="panel-surface p-5 space-y-4" aria-busy="true">
          <div className="h-9 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : status === 'unavailable' ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">
            Máy chủ chưa bật tính năng đăng nhập.
          </p>
        </section>
      ) : (
        <section className="panel-surface p-5 space-y-5">
          {!twoFactorTicket &&
            !pendingOAuthSignup &&
            [methods.wallet, methods.password, methods.email].filter(Boolean).length >= 2 && (
              <div
                role="tablist"
                aria-label="Phương thức đăng nhập"
                className={`grid gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)] ${
                  [methods.wallet, methods.password, methods.email].filter(Boolean).length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2'
                }`}
              >
                {methods.wallet && (
                  <button
                    type="button"
                    role="tab"
                    id="tab-wallet"
                    aria-selected={tab === 'wallet'}
                    aria-controls="panel-wallet"
                    onClick={() => handleTabChange('wallet')}
                    className={`h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                      tab === 'wallet'
                        ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                    }`}
                  >
                    Bằng ví
                  </button>
                )}
                {methods.password && (
                  <button
                    type="button"
                    role="tab"
                    id="tab-password"
                    aria-selected={tab === 'password'}
                    aria-controls="panel-password"
                    onClick={() => handleTabChange('password')}
                    className={`h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                      tab === 'password'
                        ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                    }`}
                  >
                    Mật khẩu
                  </button>
                )}
                {methods.email && (
                  <button
                    type="button"
                    role="tab"
                    id="tab-email"
                    aria-selected={tab === 'email'}
                    aria-controls="panel-email"
                    onClick={() => handleTabChange('email')}
                    className={`h-9 rounded-[6px] text-xs font-medium transition-colors duration-180 cursor-pointer ${
                      tab === 'email'
                        ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                    }`}
                  >
                    Email OTP
                  </button>
                )}
              </div>
            )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {pendingOAuthSignup && !twoFactorTicket && (
            <form onSubmit={(e) => void handleCompleteOAuthSignup(e)} className="space-y-4 text-xs">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
                <p className="font-medium text-[var(--text)]">
                  Hoàn tất tạo tài khoản bằng {OAUTH_PROVIDER_LABELS[pendingOAuthSignup.provider]}
                </p>
                {(pendingOAuthSignup.displayName || pendingOAuthSignup.emailMasked) && (
                  <p className="text-[var(--muted)]">
                    {[pendingOAuthSignup.displayName, pendingOAuthSignup.emailMasked]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>

              <ConsentCheckboxes
                termsChecked={oauthTerms}
                privacyChecked={oauthPrivacy}
                invalid={oauthConsentInvalid}
                disabled={submitting}
                onChange={({ terms, privacy }) => {
                  setOauthTerms(terms)
                  setOauthPrivacy(privacy)
                  if (terms && privacy) setOauthConsentInvalid(false)
                }}
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setPendingOAuthSignup(null)}
                  className="btn-secondary flex-1"
                >
                  Hủy
                </button>
                <button type="submit" disabled={submitting} className="btn-primary flex-1">
                  {submitting ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>Tạo tài khoản</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'wallet' && methods.wallet && !twoFactorTicket && !pendingOAuthSignup && (
            <div
              role="tabpanel"
              id="panel-wallet"
              aria-labelledby="tab-wallet"
              className="space-y-4"
            >
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Ví sẽ ký một tin nhắn để chứng minh bạn sở hữu địa chỉ. Việc ký không tốn phí gas và không gửi giao dịch nào.
              </p>

              <ConsentCheckboxes
                termsChecked={termsChecked}
                privacyChecked={privacyChecked}
                invalid={consentInvalid}
                disabled={submitting}
                onChange={({ terms, privacy }) => {
                  setTermsChecked(terms)
                  setPrivacyChecked(privacy)
                  if (terms && privacy) {
                    setConsentInvalid(false)
                  }
                }}
              />

              <button
                type="button"
                onClick={() => void handleWalletLogin()}
                disabled={submitting}
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>{stageText ?? 'Đang chờ ví ký…'}</span>
                  </>
                ) : (
                  <>
                    <Wallet size={15} aria-hidden="true" />
                    <span>Ký để đăng nhập</span>
                  </>
                )}
              </button>

              {methods.password && (
                <p className="text-xs text-[var(--muted)] text-center">
                  Dùng tài khoản mật khẩu?{' '}
                  <Link to="/forgot-password" className="text-[var(--accent)] hover:underline">
                    Quên mật khẩu?
                  </Link>
                </p>
              )}
            </div>
          )}

          {twoFactorTicket && (
            <form
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
              onSubmit={(e) => void handleTwoFactorSubmit(e)}
              className="space-y-4"
            >
              <div className="space-y-1">
                <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                  Xác thực hai lớp
                </h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {twoFactorMethod === 'wallet'
                    ? 'Ví đã ký xong. Mở ứng dụng xác thực trên điện thoại và nhập mã 6 số của Atalier.'
                    : 'Mở ứng dụng xác thực trên điện thoại và nhập mã 6 số của Atalier.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-2fa-code"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  {useRecoveryCode ? 'Mã khôi phục' : 'Mã xác thực'}
                </label>
                <input
                  ref={twoFactorInputRef}
                  id="login-2fa-code"
                  type="text"
                  inputMode={useRecoveryCode ? 'text' : 'numeric'}
                  autoComplete={useRecoveryCode ? 'off' : 'one-time-code'}
                  placeholder={useRecoveryCode ? 'xxxx-xxxx' : undefined}
                  maxLength={useRecoveryCode ? 9 : 6}
                  autoFocus
                  value={twoFactorCode}
                  disabled={submitting}
                  onChange={(e) => {
                    const val = e.target.value
                    setTwoFactorCode(
                      useRecoveryCode ? val.slice(0, 9) : val.replace(/\D/g, '').slice(0, 6),
                    )
                  }}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-wider text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                />
                {twoFactorError && (
                  <p role="alert" className="text-xs text-[var(--down)] leading-relaxed pt-0.5">
                    {twoFactorError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setUseRecoveryCode((v) => !v)
                    setTwoFactorCode('')
                    setTwoFactorError(null)
                  }}
                  className="text-[var(--accent)] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {useRecoveryCode ? 'Dùng mã từ ứng dụng' : 'Dùng mã khôi phục'}
                </button>
                <span className="tabular text-[var(--muted)]">
                  Phiên đăng nhập hết hạn sau {countdownText}
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    resetTwoFactorState()
                    setPassword('')
                    setErrorMsg(null)
                  }}
                  className="btn-secondary flex-1"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={twoFactorSubmitDisabled}
                  className="btn-primary flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      <span>Đang xác nhận…</span>
                    </>
                  ) : (
                    <span>Xác nhận</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {tab === 'password' && methods.password && !twoFactorTicket && !pendingOAuthSignup && (
            <form
              role="tabpanel"
              id="panel-password"
              aria-labelledby="tab-password"
              onSubmit={(e) => void handlePasswordSubmit(e)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Tên đăng nhập hoặc Email đã xác minh
                </label>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  disabled={submitting}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Mật khẩu
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Quên mật khẩu?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    disabled={submitting}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-10 pl-3 pr-10 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !username.trim() || !password}
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>{stageText ?? 'Đang đăng nhập…'}</span>
                  </>
                ) : (
                  <span>Đăng nhập</span>
                )}
              </button>

              <p className="text-xs text-[var(--muted)] text-center">
                Chưa có tài khoản?{' '}
                <Link to="/register" className="text-[var(--accent)] hover:underline">
                  Tạo tài khoản
                </Link>
              </p>
            </form>
          )}

          {tab === 'email' && methods.email && !twoFactorTicket && !pendingOAuthSignup && (
            <form
              role="tabpanel"
              id="panel-email"
              aria-labelledby="tab-email"
              onSubmit={(e) => void (emailOtpSent ? handleVerifyEmailOtp(e) : handleRequestEmailOtp(e))}
              className="space-y-4"
            >
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Đăng nhập nhanh bằng mã OTP 6 chữ số gửi tới email đã xác minh (tài khoản mật khẩu đã xác minh email, tài khoản ví đã liên kết email, hoặc Google).
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-email-otp"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Địa chỉ email đã xác minh
                </label>
                <input
                  id="login-email-otp"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="ten@example.com"
                  value={emailInput}
                  disabled={submitting || emailOtpSent}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180 disabled:opacity-70"
                />
              </div>

              {emailOtpSent && emailOtpInfo && (
                <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5 text-xs">
                  <p className="text-[var(--text)] leading-relaxed">{emailOtpInfo.message}</p>
                  {emailOtpInfo.previewCode && (
                    <div className="pt-1 space-y-1">
                      {emailOtpInfo.notice && (
                        <p className="text-[var(--muted)]">{emailOtpInfo.notice}</p>
                      )}
                      <p className="font-mono text-sm font-bold text-[var(--accent)]">
                        Mã thử: {emailOtpInfo.previewCode}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {emailOtpSent && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-email-code"
                      className="block text-xs font-medium text-[var(--text)]"
                    >
                      Mã đăng nhập 6 chữ số
                    </label>
                    <button
                      type="button"
                      disabled={submitting || emailResendLeft > 0}
                      onClick={() => void handleRequestEmailOtp()}
                      className="text-xs text-[var(--accent)] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      {emailResendLeft > 0 ? `Gửi lại (${emailResendLeft}s)` : 'Gửi lại mã'}
                    </button>
                  </div>
                  <input
                    id="login-email-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    placeholder="000000"
                    value={emailOtpCode}
                    disabled={submitting}
                    onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-widest text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>
              )}

              <div className="flex gap-2">
                {emailOtpSent && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setEmailOtpSent(false)
                      setEmailOtpCode('')
                      setEmailOtpInfo(null)
                      setErrorMsg(null)
                    }}
                    className="btn-secondary flex-1"
                  >
                    Đổi email
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !emailInput.trim() ||
                    (emailOtpSent && emailOtpCode.length < 6)
                  }
                  className="btn-primary flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      <span>{stageText ?? (emailOtpSent ? 'Đang xác nhận…' : 'Đang gửi mã…')}</span>
                    </>
                  ) : (
                    <>
                      <Mail size={15} aria-hidden="true" />
                      <span>{emailOtpSent ? 'Đăng nhập' : 'Nhận mã đăng nhập'}</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-xs text-[var(--muted)] text-center">
                Chưa có tài khoản?{' '}
                <Link to="/register" className="text-[var(--accent)] hover:underline">
                  Tạo tài khoản
                </Link>
              </p>
            </form>
          )}

          {hasOAuth && !twoFactorTicket && !pendingOAuthSignup && (
            <div className="pt-4 border-t border-[var(--line)] space-y-2.5">
              <p className="text-xs text-[var(--muted)] text-center">
                Hoặc tiếp tục với tài khoản liên kết
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                {methods.google && (
                  <a
                    href={oauthStartUrl('google', { mode: 'login', next: safeNext })}
                    className="btn-secondary flex-1 justify-center"
                  >
                    Google
                  </a>
                )}
                {methods.github && (
                  <a
                    href={oauthStartUrl('github', { mode: 'login', next: safeNext })}
                    className="btn-secondary flex-1 justify-center"
                  >
                    GitHub
                  </a>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
