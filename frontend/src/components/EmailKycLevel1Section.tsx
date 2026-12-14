import { useState, type FormEvent } from 'react'
import { Loader2, Mail, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useI18n } from '../i18n'
import { errorText } from '../lib/errorText'
import {
  removeMyEmail,
  requestEmailOtp,
  verifyEmailOtp,
  type RequestOtpResponse,
} from '../lib/emailApi'

export default function EmailKycLevel1Section() {
  const { lang, t, formatDate } = useI18n()
  const { user, setAuthUser } = useAuth()
  const { config } = useRuntimeConfig()

  const [emailInput, setEmailInput] = useState(user?.email ?? '')
  const [otpInput, setOtpInput] = useState('')
  const [pendingOtp, setPendingOtp] = useState<RequestOtpResponse | null>(null)
  const [editing, setEditing] = useState(false)

  const [removeOpen, setRemoveOpen] = useState(false)
  const [removePassword, setRemovePassword] = useState('')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  if (!user || config?.features.email === false) return null

  const verified = user.emailVerified === true
  const showForm = !verified || editing
  const isSimulatedServer = config?.email?.simulated !== false

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = emailInput.trim()
    if (!trimmed || busy) return
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const res = await requestEmailOtp(trimmed)
      setPendingOtp(res)
      setOtpInput('')
      setSuccess(
        res.simulated
          ? t('account.emailOtpSimulatedSuccess', { email: res.email })
          : t('account.emailOtpSentSuccess', { email: res.email }),
      )
    } catch (err) {
      setError(errorText(err, t, 'account.emailOtpSendFailed'))
    } finally {
      setBusy(false)
    }
  }

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault()
    if (!pendingOtp || busy) return
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const updated = await verifyEmailOtp(pendingOtp.email, otpInput.trim())
      setAuthUser(updated)
      setEmailInput(updated.email ?? '')
      setPendingOtp(null)
      setOtpInput('')
      setEditing(false)
      setSuccess(t('account.emailVerifiedSuccess'))
    } catch (err) {
      setError(errorText(err, t, 'account.emailOtpVerifyFailed'))
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const updated = await removeMyEmail(user.kind === 'password' ? removePassword : undefined)
      setAuthUser(updated)
      setEmailInput('')
      setPendingOtp(null)
      setOtpInput('')
      setEditing(false)
      setRemoveOpen(false)
      setRemovePassword('')
      setSuccess(t('account.emailRemovedSuccess'))
    } catch (err) {
      setError(errorText(err, t, 'account.emailRemoveFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="email-kyc" className="panel-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mail size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('account.emailHeading')}
          </h2>
        </div>
        {verified ? (
          <span className="badge badge-up inline-flex items-center gap-1">
            <ShieldCheck size={12} aria-hidden="true" />
            <span>{t('account.emailBadgeVerified')}</span>
          </span>
        ) : (
          <span className="badge">{t('account.emailBadgeUnverified')}</span>
        )}
      </div>

      <p className="text-xs text-[var(--muted)] leading-relaxed">
        {t('account.emailDescPrefix')}
        <strong>{t('account.kycL1Badge')}</strong>
        {user.kind === 'password'
          ? t('account.emailDescPasswordSuffix')
          : t('account.emailDescOtherSuffix')}
      </p>

      {isSimulatedServer && (
        <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
          {t('account.emailSimulatedNoticePrefix')}
          <strong>{t('account.emailSimulatedStrong')}</strong>
          {t('account.emailSimulatedNoticeSuffix')}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-xs text-[var(--up)] leading-relaxed"
        >
          {success}
        </div>
      )}

      {verified && !editing && (
        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
            <p className="text-[var(--muted)]">
              {t('account.emailVerifiedLabel')}{' '}
              <span className="font-mono text-[var(--text)]">{user.email}</span>
            </p>
            {user.emailVerifiedAt && (
              <p className="text-[var(--muted)]">
                {t('account.emailVerifiedAtLabel')}{' '}
                <span className="tabular font-mono text-[var(--text)]">
                  {formatDate(user.emailVerifiedAt)}
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null)
                setSuccess(null)
                setEmailInput(user.email ?? '')
                setPendingOtp(null)
                setEditing(true)
              }}
              className="btn-secondary"
            >
              {t('account.emailChangeBtn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null)
                setSuccess(null)
                setRemovePassword('')
                setRemoveOpen((v) => !v)
              }}
              className="btn-danger"
            >
              {t('account.emailRemoveBtn')}
            </button>
          </div>
        </div>
      )}

      {removeOpen && verified && (
        <form
          onSubmit={(e) => void handleRemove(e)}
          className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--down-border)] space-y-3 text-xs"
        >
          <p className="text-[var(--text)] leading-relaxed">
            {user.kind === 'password'
              ? t('account.emailRemoveWarnPassword')
              : t('account.emailRemoveWarnOther')}
          </p>
          {user.kind === 'password' && (
            <div className="space-y-1">
              <label htmlFor="email-remove-pass" className="block font-medium text-[var(--text)]">
                {t('account.emailRemovePasswordLabel')}
              </label>
              <input
                id="email-remove-pass"
                type="password"
                value={removePassword}
                disabled={busy}
                onChange={(e) => setRemovePassword(e.target.value)}
                className="w-full h-10 px-3 bg-[var(--panel)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
              />
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setRemoveOpen(false)}
              className="btn-secondary flex-1"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy || (user.kind === 'password' && !removePassword)}
              className="btn-danger flex-1"
            >
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              <span>{t('account.emailRemoveConfirmBtn')}</span>
            </button>
          </div>
        </form>
      )}

      {showForm && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-2.5 text-xs">
            <label htmlFor="kyc1-email" className="block font-medium text-[var(--text)]">
              {t('account.emailAddressLabel')}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="kyc1-email"
                type="email"
                maxLength={120}
                autoComplete="email"
                placeholder={t('account.emailAddressPlaceholder')}
                value={emailInput}
                disabled={busy}
                onChange={(e) => setEmailInput(e.target.value)}
                className="flex-1 h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
              />
              <button type="submit" disabled={busy || !emailInput.trim()} className="btn-primary">
                {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                <span>
                  {pendingOtp ? t('account.emailResendOtpBtn') : t('account.emailSendOtpBtn')}
                </span>
              </button>
              {editing && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false)
                    setPendingOtp(null)
                    setError(null)
                  }}
                  className="btn-secondary"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>
          </form>

          {pendingOtp && (
            <form
              onSubmit={(e) => void handleVerifyOtp(e)}
              className="p-3.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-3 text-xs"
            >
              {pendingOtp.simulated && pendingOtp.previewCode && (
                <div className="p-2.5 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] space-y-1">
                  <p>
                    {lang === 'en'
                      ? t('account.emailPreviewNotice')
                      : pendingOtp.notice || t('account.emailPreviewNotice')}
                  </p>
                  <p>
                    {t('account.emailPreviewCodeLabel')}{' '}
                    <strong className="tabular font-mono text-sm tracking-widest">
                      {pendingOtp.previewCode}
                    </strong>
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="kyc1-otp-code" className="block font-medium text-[var(--text)]">
                  {t('account.emailOtpInputLabel', { email: pendingOtp.email })}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="kyc1-otp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    placeholder="000000"
                    value={otpInput}
                    disabled={busy}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="sm:w-44 h-10 px-3 bg-[var(--panel)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-widest text-[var(--text)] focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || otpInput.length !== 6}
                    className="btn-primary"
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                    <span>{t('account.emailVerifyOtpBtn')}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
