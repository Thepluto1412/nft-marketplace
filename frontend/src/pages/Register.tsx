import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { CheckCircle2, Circle, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n'
import { errorText } from '../lib/errorText'
import { ApiRequestError } from '../lib/http'
import ConsentCheckboxes from '../components/ConsentCheckboxes'
import OAuthButtons from '../components/OAuthButtons'
import RecaptchaBox, { type RecaptchaBoxHandle } from '../components/RecaptchaBox'

export default function Register() {
  const { status, methods, captcha, register } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [termsChecked, setTermsChecked] = useState(false)
  const [privacyChecked, setPrivacyChecked] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [stageText, setStageText] = useState<string | null>(null)
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<RecaptchaBoxHandle>(null)

  const isRecaptcha = captcha.provider === 'recaptcha' && Boolean(captcha.siteKey)

  useEffect(() => {
    document.title = t('auth.registerPageTitle')
  }, [t])

  if (status === 'authenticated') {
    return <Navigate to="/account" replace />
  }

  const normalizedUser = username.trim().toLowerCase()
  const normalizedPass = password.normalize('NFC')
  const hasMinLen = normalizedPass.length >= 10
  const classCount =
    (/[a-z]/.test(normalizedPass) ? 1 : 0) +
    (/[A-Z]/.test(normalizedPass) ? 1 : 0) +
    (/[0-9]/.test(normalizedPass) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(normalizedPass) ? 1 : 0)
  const hasThreeClasses = classCount >= 3
  const noUsernameInPass =
    normalizedPass.length > 0 &&
    (normalizedUser.length === 0 || !normalizedPass.toLowerCase().includes(normalizedUser))

  const passwordsMatch = password.length > 0 && password === confirmPassword
  const showConfirmMismatch = confirmPassword.length > 0 && password !== confirmPassword

  const canSubmit =
    !submitting &&
    normalizedUser.length > 0 &&
    hasMinLen &&
    normalizedPass.length <= 128 &&
    hasThreeClasses &&
    noUsernameInPass &&
    passwordsMatch &&
    termsChecked &&
    privacyChecked &&
    (!isRecaptcha || Boolean(recaptchaToken))

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return

    setGeneralError(null)
    setFieldErrors({})
    setStageText(null)
    setSubmitting(true)

    try {
      await register(
        {
          username,
          password,
          ...(email.trim() ? { email: email.trim() } : {}),
          consentTerms: termsChecked,
          consentPrivacy: privacyChecked,
          ...(isRecaptcha && recaptchaToken ? { captchaToken: recaptchaToken } : {}),
        },
        (stage) => {
          if (stage === 'captcha') {
            setStageText(t('auth.loginSolvingCaptcha'))
          }
        },
      )
      navigate(email.trim() ? '/account?tab=xac-minh' : '/account', { replace: true })
    } catch (err) {
      if (isRecaptcha) {
        recaptchaRef.current?.reset()
        setRecaptchaToken(null)
      }
      if (err instanceof ApiRequestError) {
        if (err.code === 'VALIDATION_ERROR' && err.details && err.details.length > 0) {
          const grouped: Record<string, string[]> = {}
          const extra: string[] = []
          for (const d of err.details) {
            if (d.field === 'username' || d.field === 'password' || d.field === 'email') {
              if (!grouped[d.field]) grouped[d.field] = []
              grouped[d.field].push(d.message)
            } else {
              extra.push(d.message)
            }
          }
          setFieldErrors(grouped)
          if (extra.length > 0) {
            setGeneralError(extra.join(' '))
          }
        } else {
          setGeneralError(errorText(err, t, 'auth.registerGenericError'))
        }
      } else {
        setGeneralError(errorText(err, t, 'auth.registerGenericError'))
      }
    } finally {
      setSubmitting(false)
      setStageText(null)
    }
  }

  const usernameErrs = fieldErrors.username ?? []
  const emailErrs = fieldErrors.email ?? []
  const passwordErrs = fieldErrors.password ?? []

  return (
    <div className="max-w-lg mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          {t('auth.registerHeading')}
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          {t('auth.registerSubtitle')}
        </p>
      </header>

      {status === 'loading' ? (
        <section className="panel-surface p-5 space-y-4" aria-busy="true">
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : status === 'unavailable' || !methods.password ? (
        <section className="panel-surface p-5 space-y-4">
          {/* Tắt đăng ký bằng mật khẩu không có nghĩa là tắt đăng ký nhanh bằng Google/GitHub. */}
          {status !== 'unavailable' && (methods.google || methods.github) && (
            <OAuthButtons
              google={methods.google}
              github={methods.github}
              variant="register"
              next="/account"
            />
          )}
          <p className="text-sm text-[var(--muted)]">
            {t('auth.registerUnavailableNotice')}
          </p>
        </section>
      ) : (
        <section className="panel-surface p-5 space-y-5">
          {(methods.google || methods.github) && (
            <OAuthButtons
              google={methods.google}
              github={methods.github}
              variant="register"
              next="/account"
              dividerText={t('auth.registerOAuthDivider')}
            />
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {generalError && (
              <div
                role="alert"
                className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
              >
                {generalError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="reg-username"
                className="block text-xs font-medium text-[var(--text)]"
              >
                {t('auth.registerUsernameLabel')}
              </label>
              <input
                id="reg-username"
                type="text"
                autoComplete="username"
                value={username}
                disabled={submitting}
                aria-invalid={usernameErrs.length > 0}
                aria-describedby={
                  usernameErrs.length > 0 ? 'reg-username-error' : 'reg-username-hint'
                }
                onChange={(e) => {
                  setUsername(e.target.value)
                  if (usernameErrs.length > 0) {
                    setFieldErrors((prev) => ({ ...prev, username: [] }))
                  }
                }}
                className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                  usernameErrs.length > 0
                    ? 'border-[var(--down)] focus:border-[var(--down)]'
                    : 'border-[var(--edge)] focus:border-[var(--accent)]'
                }`}
              />
              <p id="reg-username-hint" className="text-xs text-[var(--muted)]">
                {t('auth.registerUsernameHint')}
              </p>
              {usernameErrs.length > 0 && (
                <div id="reg-username-error" role="alert" className="space-y-1 text-xs text-[var(--down)]">
                  {usernameErrs.map((msg) => (
                    <p key={msg}>{msg}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-email"
                className="block text-xs font-medium text-[var(--text)]"
              >
                {t('auth.registerEmailLabel')}
              </label>
              <input
                id="reg-email"
                type="email"
                maxLength={120}
                autoComplete="email"
                placeholder={t('auth.registerEmailPlaceholder')}
                value={email}
                disabled={submitting}
                aria-invalid={emailErrs.length > 0}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (emailErrs.length > 0) {
                    setFieldErrors((prev) => ({ ...prev, email: [] }))
                  }
                }}
                className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                  emailErrs.length > 0
                    ? 'border-[var(--down)] focus:border-[var(--down)]'
                    : 'border-[var(--edge)] focus:border-[var(--accent)]'
                }`}
              />
              <p className="text-xs text-[var(--muted)]">
                {t('auth.registerEmailHint')}
              </p>
              {emailErrs.length > 0 && (
                <div role="alert" className="space-y-1 text-xs text-[var(--down)]">
                  {emailErrs.map((msg) => (
                    <p key={msg}>{msg}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="reg-password"
                className="block text-xs font-medium text-[var(--text)]"
              >
                {t('auth.registerPasswordLabel')}
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  disabled={submitting}
                  aria-invalid={passwordErrs.length > 0}
                  aria-describedby={
                    passwordErrs.length > 0 ? 'reg-password-error' : 'reg-password-rules'
                  }
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (passwordErrs.length > 0) {
                      setFieldErrors((prev) => ({ ...prev, password: [] }))
                    }
                  }}
                  className={`w-full h-10 pl-3 pr-10 bg-[var(--raised)] border rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                    passwordErrs.length > 0
                      ? 'border-[var(--down)] focus:border-[var(--down)]'
                      : 'border-[var(--edge)] focus:border-[var(--accent)]'
                  }`}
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

              <ul
                id="reg-password-rules"
                aria-live="polite"
                className="space-y-1.5 text-xs pt-1"
              >
                <li className="flex items-center gap-2">
                  {hasMinLen ? (
                    <CheckCircle2 size={14} className="text-[var(--up)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle size={14} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
                  )}
                  <span className={hasMinLen ? 'text-[var(--text)]' : 'text-[var(--muted)]'}>
                    {t('auth.registerPwRuleLen')}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  {hasThreeClasses ? (
                    <CheckCircle2 size={14} className="text-[var(--up)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle size={14} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
                  )}
                  <span className={hasThreeClasses ? 'text-[var(--text)]' : 'text-[var(--muted)]'}>
                    {t('auth.registerPwRuleClasses')}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  {noUsernameInPass ? (
                    <CheckCircle2 size={14} className="text-[var(--up)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle size={14} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
                  )}
                  <span className={noUsernameInPass ? 'text-[var(--text)]' : 'text-[var(--muted)]'}>
                    {t('auth.registerPwRuleNoUser')}
                  </span>
                </li>
              </ul>

              {passwordErrs.length > 0 && (
                <div id="reg-password-error" role="alert" className="space-y-1 text-xs text-[var(--down)]">
                  {passwordErrs.map((msg) => (
                    <p key={msg}>{msg}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-confirm-password"
                className="block text-xs font-medium text-[var(--text)]"
              >
                {t('auth.registerConfirmLabel')}
              </label>
              <input
                id="reg-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                disabled={submitting}
                aria-invalid={showConfirmMismatch}
                aria-describedby={showConfirmMismatch ? 'reg-confirm-error' : undefined}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                  showConfirmMismatch
                    ? 'border-[var(--down)] focus:border-[var(--down)]'
                    : 'border-[var(--edge)] focus:border-[var(--accent)]'
                }`}
              />
              {showConfirmMismatch && (
                <p id="reg-confirm-error" role="alert" className="text-xs text-[var(--down)]">
                  {t('auth.registerPasswordMismatch')}
                </p>
              )}
            </div>

            <ConsentCheckboxes
              termsChecked={termsChecked}
              privacyChecked={privacyChecked}
              disabled={submitting}
              onChange={({ terms, privacy }) => {
                setTermsChecked(terms)
                setPrivacyChecked(privacy)
              }}
            />

            {isRecaptcha && captcha.siteKey && (
              <RecaptchaBox
                ref={recaptchaRef}
                siteKey={captcha.siteKey}
                onToken={setRecaptchaToken}
              />
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="btn-primary w-full"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  <span>{stageText ?? t('auth.registerSubmittingBtn')}</span>
                </>
              ) : (
                <span>{t('auth.registerSubmitBtn')}</span>
              )}
            </button>

            <p className="text-xs text-[var(--muted)] text-center">
              {t('auth.registerHaveAccountPrefix')}
              <Link to="/login" className="text-[var(--accent)] hover:underline">
                {t('auth.registerLoginLink')}
              </Link>
            </p>
          </form>
        </section>
      )}
    </div>
  )
}
