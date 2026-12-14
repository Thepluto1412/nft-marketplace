import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, MailCheck } from 'lucide-react'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useI18n } from '../i18n'
import { errorText } from '../lib/errorText'
import {
  confirmPasswordReset,
  requestPasswordReset,
  type ForgotPasswordResponse,
} from '../lib/emailApi'
import { ApiRequestError } from '../lib/http'
import RecaptchaBox, { type RecaptchaBoxHandle } from '../components/RecaptchaBox'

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
  const { t } = useI18n()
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
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<RecaptchaBoxHandle>(null)

  const isRecaptcha =
    config?.captcha?.provider === 'recaptcha' && Boolean(config.captcha.siteKey)

  useEffect(() => {
    document.title = t('auth.forgotPageTitle')
  }, [t])

  useEffect(() => {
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
    if (!email.trim() || busy || configStatus === 'loading' || (isRecaptcha && !recaptchaToken)) return
    setError(null)
    setBusy(true)
    setStageText(null)
    try {
      const res = await requestPasswordReset(
        email.trim(),
        () => {
          setStageText(t('auth.loginSolvingCaptcha'))
        },
        isRecaptcha ? (recaptchaToken ?? '') : undefined,
      )
      setRequestResult(res)
      setRecaptchaToken(null)
      setStep('sent')
    } catch (err) {
      if (isRecaptcha) {
        recaptchaRef.current?.reset()
        setRecaptchaToken(null)
      }
      setError(errorText(err, t, 'auth.forgotRequestError'))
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
      await confirmPasswordReset(token.trim(), newPassword)
      setToken('')
      setNewPassword('')
      setConfirmPassword('')
      setStep('done')
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
        setError(err.details.map((d) => d.message).join('; '))
      } else {
        setError(errorText(err, t, 'auth.forgotResetError'))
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
        <span>{t('auth.forgotBackToLogin')}</span>
      </Link>

      <section className="panel-surface p-6 space-y-5">
        <header className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
            {t('auth.forgotEyebrow')}
          </p>
          <div className="flex items-center gap-2">
            <KeyRound size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h1 className="font-sans font-semibold text-xl text-[var(--text)]">
              {step === 'reset' ? t('auth.forgotResetHeading') : t('auth.forgotHeading')}
            </h1>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            {step === 'reset' ? t('auth.forgotResetSubtitle') : t('auth.forgotSubtitle')}
          </p>
        </header>

        {!enabled ? (
          <p className="text-xs text-[var(--muted)]">
            {t('auth.forgotDisabledNotice')}
          </p>
        ) : step === 'done' ? (
          <div className="space-y-4 text-xs">
            <div
              role="status"
              className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-[var(--up)] leading-relaxed"
            >
              {t('auth.forgotResetSuccess')}
            </div>
            <Link to="/login" className="btn-primary w-full justify-center">
              {t('auth.forgotLoginWithNewPwBtn')}
            </Link>
          </div>
        ) : step === 'sent' ? (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-2">
              <MailCheck size={22} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-semibold text-sm text-[var(--text)]">
                {t('auth.forgotSentHeading')}
              </h2>
              <p className="text-[var(--muted)] leading-relaxed">
                {t('auth.forgotSentDesc')}
              </p>
            </div>

            {requestResult?.simulated && requestResult.previewToken && (
              <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] space-y-2.5 leading-relaxed">
                <p>{t('auth.forgotMockTokenNotice')}</p>
                <button
                  type="button"
                  onClick={handleOpenPreviewLink}
                  className="btn-primary w-full"
                >
                  {t('auth.forgotOpenResetLink')}
                </button>
              </div>
            )}

            <Link to="/login" className="btn-secondary w-full justify-center">
              {t('auth.forgotBackToLogin')}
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
              {t('auth.forgotManualTokenBtn')}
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
                    {t('auth.forgotSimulatedBannerPrefix')}
                    <strong>{t('auth.forgotSimulatedBannerMode')}</strong>
                    {t('auth.forgotSimulatedBannerSuffix')}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="forgot-email" className="block font-medium text-[var(--text)]">
                    {t('auth.forgotEmailLabel')}
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    maxLength={120}
                    autoComplete="email"
                    placeholder={t('auth.forgotEmailPlaceholder')}
                    value={email}
                    disabled={busy}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)]"
                  />
                </div>

                {stageText && <p className="text-[var(--muted)]">{stageText}</p>}

                {isRecaptcha && config?.captcha?.siteKey && (
                  <RecaptchaBox
                    ref={recaptchaRef}
                    siteKey={config.captcha.siteKey}
                    onToken={setRecaptchaToken}
                  />
                )}

                <button
                  type="submit"
                  disabled={
                    busy ||
                    configStatus === 'loading' ||
                    !email.trim() ||
                    (isRecaptcha && !recaptchaToken)
                  }
                  className="btn-primary w-full"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                  <span>{busy ? t('auth.forgotSendingBtn') : t('auth.forgotSendBtn')}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleReset(e)} className="space-y-4 text-xs">
                {!fromEmailLink && (
                  <div className="space-y-1.5">
                    <label htmlFor="reset-token" className="block font-medium text-[var(--text)]">
                      {t('auth.forgotResetTokenLabel')}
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
                      {t('auth.forgotNewPasswordLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{showPassword ? t('auth.hideShort') : t('auth.showShort')}</span>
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
                    <li className={pwLongEnough ? 'text-[var(--up)]' : ''}>
                      {t('auth.forgotPwRuleLen')}
                    </li>
                    <li className={pwEnoughClasses ? 'text-[var(--up)]' : ''}>
                      {t('auth.forgotPwRuleClasses')}
                    </li>
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-pw"
                    className="block font-medium text-[var(--text)]"
                  >
                    {t('auth.forgotConfirmPasswordLabel')}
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
                      {t('auth.forgotPasswordMismatch')}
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
                    {t('auth.forgotResendLinkBtn')}
                  </button>
                  <button type="submit" disabled={!canReset} className="btn-primary flex-1">
                    {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                    <span>{busy ? t('auth.forgotResettingBtn') : t('auth.forgotResetBtn')}</span>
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
