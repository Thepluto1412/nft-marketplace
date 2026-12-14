import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, Loader2, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n'
import { errorText } from '../lib/errorText'
import { ApiRequestError } from '../lib/http'
import ConsentCheckboxes from '../components/ConsentCheckboxes'
import OAuthButtons from '../components/OAuthButtons'
import RecaptchaBox, { type RecaptchaBoxHandle } from '../components/RecaptchaBox'
import {
  OAUTH_PROVIDER_LABELS,
  completeOAuthSignup,
  fetchPendingOAuthSignup,
  fetchPendingOAuthTwoFactor,
  type PendingOAuthSignup,
} from '../lib/oauthApi'

type LoginTab = 'wallet' | 'password'
type TwoFactorMethod = LoginTab | 'oauth'

// Chỉ nhận đường dẫn nội bộ: chặn //host, /\host, /..//host, ký tự điều khiển
function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001F\u007F]/.test(raw)) {
    return '/account'
  }
  try {
    const url = new URL(raw, window.location.origin)
    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith('/') ||
      url.pathname.startsWith('//')
    ) {
      return '/account'
    }
    return url.pathname + url.search + url.hash
  } catch {
    return '/account'
  }
}

export default function Login() {
  const {
    status,
    methods,
    captcha,
    loginWithWallet,
    loginWithPassword,
    completeTwoFactorLogin,
    setAuthUser,
  } = useAuth()
  const { t } = useI18n()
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

  const [submitting, setSubmitting] = useState(false)
  const [stageText, setStageText] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [showRecaptcha, setShowRecaptcha] = useState(false)
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<RecaptchaBoxHandle>(null)
  const recaptchaWrapRef = useRef<HTMLDivElement>(null)

  const isRecaptcha = captcha.provider === 'recaptcha' && Boolean(captcha.siteKey)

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
    document.title = t('auth.loginPageTitle')
  }, [t])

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
      const oauthErrKey = `auth.oauthErr_${oauthErr}`
      setErrorMsg(t.hasKey(oauthErrKey) ? t(oauthErrKey) : t('auth.oauthErrorFallback'))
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
          setErrorMsg(errorText(err, t, 'auth.loginTwoFaExpired'))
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
          setErrorMsg(errorText(err, t, 'auth.loginOAuthSignupExpired'))
        })
    }
  }, [searchParams, setSearchParams, t])

  useEffect(() => {
    const enabledTabs: LoginTab[] = [
      ...(methods.wallet ? (['wallet'] as const) : []),
      ...(methods.password ? (['password'] as const) : []),
    ]
    if (enabledTabs.length > 0 && !enabledTabs.includes(tab)) {
      setTab(enabledTabs[0])
    }
  }, [tab, methods.wallet, methods.password])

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
            ? t('auth.loginTwoFaExpiredWallet')
            : twoFactorMethod === 'oauth'
              ? t('auth.loginTwoFaExpiredOAuth')
              : t('auth.loginTwoFaExpiredPassword'),
        )
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [twoFactorTicket, twoFactorExpiresAtMs, twoFactorMethod, t])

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
      setErrorMsg(errorText(err, t, 'auth.loginCompleteOAuthError'))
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
            setStageText(t('auth.loginWalletSigningBtn'))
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
        setErrorMsg(t('auth.loginWalletConsentRequired'))
      } else {
        setErrorMsg(errorText(err, t, 'auth.loginWalletError'))
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isRecaptcha && showRecaptcha && !recaptchaToken) return
    setErrorMsg(null)
    setStageText(null)
    setSubmitting(true)
    const sentWithRecaptcha = isRecaptcha && showRecaptcha
    try {
      const result = await loginWithPassword(
        username,
        password,
        (stage) => {
          if (stage === 'captcha') {
            setStageText(t('auth.loginSolvingCaptcha'))
          }
        },
        sentWithRecaptcha ? (recaptchaToken ?? undefined) : undefined,
      )
      if (result.status === 'twoFactor') {
        setPassword('')
        setShowRecaptcha(false)
        setRecaptchaToken(null)
        startTwoFactorStep('password', result.ticket, result.expiresInSec)
        return
      }
      navigate(safeNext, { replace: true })
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (
          isRecaptcha &&
          (err.code === 'CAPTCHA_REQUIRED' || err.code === 'CAPTCHA_INVALID')
        ) {
          setShowRecaptcha(true)
          setErrorMsg(
            err.code === 'CAPTCHA_INVALID'
              ? t('auth.loginRecaptchaInvalid')
              : t('auth.loginRecaptchaRequired'),
          )
          // Nút Đăng nhập vừa bị khóa (chưa có mã xác minh) nên focus sẽ rơi khỏi form: chuyển tới ô xác minh.
          window.requestAnimationFrame(() => recaptchaWrapRef.current?.focus())
        } else if (err.code === 'LOGIN_LOCKED' && typeof err.retryAfterSec === 'number') {
          const minutes = Math.ceil(err.retryAfterSec / 60)
          setErrorMsg(t('auth.loginLockedWithMinutes', { message: errorText(err, t), minutes }))
        } else {
          setErrorMsg(errorText(err, t, 'auth.loginGenericError'))
        }
      } else {
        setErrorMsg(errorText(err, t, 'auth.loginGenericError'))
      }
    } finally {
      if (sentWithRecaptcha) {
        recaptchaRef.current?.reset()
        setRecaptchaToken(null)
      }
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
            ? t('auth.loginTwoFaExpiredWallet')
            : twoFactorMethod === 'oauth'
              ? t('auth.loginTwoFaExpiredOAuth')
              : t('auth.loginTwoFaExpiredPassword')
        resetTwoFactorState()
        setPassword('')
        setErrorMsg(expiredMsg)
      } else {
        setTwoFactorError(errorText(err, t, 'auth.loginTwoFaVerifyError'))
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
          {t('auth.loginHeading')}
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          {t('auth.loginSubtitle')}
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
            {t('auth.loginUnavailableNotice')}
          </p>
        </section>
      ) : (
        <section className="panel-surface p-5 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {hasOAuth && !twoFactorTicket && !pendingOAuthSignup && (
            <OAuthButtons
              google={methods.google}
              github={methods.github}
              variant="login"
              next={safeNext}
              dividerText={methods.wallet || methods.password ? t('auth.oauthOrDivider') : undefined}
            />
          )}

          {!twoFactorTicket &&
            !pendingOAuthSignup &&
            methods.wallet &&
            methods.password && (
              <div
                role="tablist"
                aria-label={t('auth.loginMethodsAria')}
                className="grid grid-cols-2 gap-1.5 bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)]"
              >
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
                  {t('auth.loginTabWallet')}
                </button>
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
                  {t('auth.loginTabPassword')}
                </button>
              </div>
            )}

          {pendingOAuthSignup && !twoFactorTicket && (
            <form onSubmit={(e) => void handleCompleteOAuthSignup(e)} className="space-y-4 text-xs">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
                <p className="font-medium text-[var(--text)]">
                  {t('auth.loginCompleteOAuthProvider', {
                    provider: OAUTH_PROVIDER_LABELS[pendingOAuthSignup.provider],
                  })}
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
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={submitting} className="btn-primary flex-1">
                  {submitting ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{t('auth.loginCompleteOAuthBtn')}</span>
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
                {t('auth.loginWalletDesc')}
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
                    <span>{stageText ?? t('auth.loginWalletSigningBtn')}</span>
                  </>
                ) : (
                  <>
                    <Wallet size={15} aria-hidden="true" />
                    <span>{t('auth.loginWalletBtn')}</span>
                  </>
                )}
              </button>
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
                  {t('auth.loginTwoFaHeading')}
                </h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {twoFactorMethod === 'wallet'
                    ? t('auth.loginTwoFaDescWallet')
                    : t('auth.loginTwoFaDescApp')}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-2fa-code"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  {useRecoveryCode ? t('auth.loginTwoFaRecoveryLabel') : t('auth.loginTwoFaAppCodeLabel')}
                </label>
                <input
                  ref={twoFactorInputRef}
                  id="login-2fa-code"
                  type="text"
                  inputMode={useRecoveryCode ? 'text' : 'numeric'}
                  autoComplete={useRecoveryCode ? 'off' : 'one-time-code'}
                  placeholder={useRecoveryCode ? t('auth.loginTwoFaCodePlaceholder') : undefined}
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
                  {useRecoveryCode ? t('auth.loginTwoFaUseAppBtn') : t('auth.loginTwoFaUseRecoveryBtn')}
                </button>
                <span className="tabular text-[var(--muted)]">
                  {t('auth.loginTwoFaCountdown', { time: countdownText })}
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
                  {t('auth.loginTwoFaBackBtn')}
                </button>
                <button
                  type="submit"
                  disabled={twoFactorSubmitDisabled}
                  className="btn-primary flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      <span>{t('auth.loginTwoFaSubmittingBtn')}</span>
                    </>
                  ) : (
                    <span>{t('auth.loginTwoFaSubmitBtn')}</span>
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
                  {t('auth.loginUsernameLabel')}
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
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  {t('auth.loginPasswordLabel')}
                </label>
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
                    aria-label={
                      showPassword ? t('auth.loginHidePasswordAria') : t('auth.loginShowPasswordAria')
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                </div>
                <div className="flex justify-end">
                  <Link
                    to="/forgot-password"
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    {t('auth.loginForgotLink')}
                  </Link>
                </div>
              </div>

              {isRecaptcha && showRecaptcha && captcha.siteKey && (
                <div ref={recaptchaWrapRef} tabIndex={-1}>
                  <RecaptchaBox
                    ref={recaptchaRef}
                    siteKey={captcha.siteKey}
                    onToken={setRecaptchaToken}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={
                  submitting ||
                  !username.trim() ||
                  !password ||
                  (isRecaptcha && showRecaptcha && !recaptchaToken)
                }
                className="btn-primary w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    <span>{stageText ?? t('auth.loginSubmittingBtn')}</span>
                  </>
                ) : (
                  <span>{t('auth.loginSubmitBtn')}</span>
                )}
              </button>
            </form>
          )}

          {!twoFactorTicket && !pendingOAuthSignup && methods.password && (
            <p className="text-xs text-[var(--muted)] text-center pt-1 border-t border-[var(--line)]">
              {t('auth.loginNoAccountPrefix')}
              <Link to="/register" className="text-[var(--accent)] hover:underline">
                {t('auth.loginRegisterLink')}
              </Link>
            </p>
          )}
        </section>
      )}
    </div>
  )
}
