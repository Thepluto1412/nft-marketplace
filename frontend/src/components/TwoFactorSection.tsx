import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, Loader2, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n'
import { getBrowserProvider } from '../chain/provider'
import { decodeError } from '../chain/errors'
import { copyText } from '../lib/clipboard'
import { errorText } from '../lib/errorText'
import { shortAddr } from '../lib/format'
import {
  disableTwoFactor,
  disableTwoFactorWithCode,
  disableTwoFactorWithWallet,
  enableTwoFactor,
  requestDisableChallenge,
  setupTwoFactor,
  type TwoFactorSetupResponse,
} from '../lib/twoFactorApi'
import QrCode from './QrCode'

function formatSecretGroups(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret
}

export default function TwoFactorSection() {
  const { t, formatDate } = useI18n()
  const { user, setAuthUser } = useAuth()

  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null)
  const [enableCode, setEnableCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [enabledAtDate, setEnabledAtDate] = useState<Date | null>(null)

  const [disableOpen, setDisableOpen] = useState(false)
  const [disablePassword, setDisablePassword] = useState('')
  const [disableCode, setDisableCode] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [disableStage, setDisableStage] = useState<'signing' | 'submitting' | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState(false)
  const [copiedAll, setCopiedAll] = useState(false)

  const enableInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (setupData) {
      enableInputRef.current?.focus()
    }
  }, [setupData])

  if (!user) return null

  const handleStartSetup = async () => {
    if (submitting) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const data = await setupTwoFactor()
      setSetupData(data)
      setEnableCode('')
    } catch (err) {
      setErrorMsg(errorText(err, t, 'account.twoFaSetupFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleEnableSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting || enableCode.length < 6) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res = await enableTwoFactor(enableCode)
      setAuthUser(res.user)
      setSetupData(null)
      setEnableCode('')
      setRecoveryCodes(res.recoveryCodes)
      setEnabledAtDate(new Date())
    } catch (err) {
      setErrorMsg(errorText(err, t, 'account.twoFaEnableFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDisableSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (user.kind === 'wallet') {
      if (submitting || !disableCode.trim()) return
      setErrorMsg(null)
      setSubmitting(true)
      setDisableStage('signing')
      try {
        const signer = await getBrowserProvider().getSigner()
        const currentAddr = (await signer.getAddress()).toLowerCase()
        if (currentAddr !== (user.address ?? '').toLowerCase()) {
          setErrorMsg(t('account.twoFaWrongWallet', { addr: shortAddr(user.address ?? '') }))
          return
        }
        const challenge = await requestDisableChallenge()
        let signature: string
        try {
          signature = await signer.signMessage(challenge.message)
        } catch (err) {
          if (decodeError(err).isRejected) {
            setErrorMsg(t('common.walletRejectedSign'))
            return
          }
          throw err
        }
        setDisableStage('submitting')
        const res = await disableTwoFactorWithWallet(
          challenge.nonce,
          signature,
          disableCode.trim(),
        )
        setAuthUser(res.user)
        setDisableOpen(false)
        setDisablePassword('')
        setDisableCode('')
        setEnabledAtDate(null)
      } catch (err) {
        setErrorMsg(errorText(err, t, 'account.twoFaDisableFailed'))
      } finally {
        setSubmitting(false)
        setDisableStage(null)
      }
      return
    }

    if (user.kind === 'oauth') {
      if (submitting || !disableCode.trim()) return
      setErrorMsg(null)
      setSubmitting(true)
      try {
        const res = await disableTwoFactorWithCode(disableCode.trim())
        setAuthUser(res.user)
        setDisableOpen(false)
        setDisableCode('')
        setEnabledAtDate(null)
      } catch (err) {
        setErrorMsg(errorText(err, t, 'account.twoFaDisableFailed'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (submitting || !disablePassword || !disableCode.trim()) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res = await disableTwoFactor(disablePassword, disableCode.trim())
      setAuthUser(res.user)
      setDisableOpen(false)
      setDisablePassword('')
      setDisableCode('')
      setEnabledAtDate(null)
    } catch (err) {
      setErrorMsg(errorText(err, t, 'account.twoFaDisableFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopySecret = () => {
    if (!setupData) return
    void copyText(setupData.secret).then((ok) => {
      if (!ok) return
      setCopiedKey(true)
      window.setTimeout(() => setCopiedKey(false), 1800)
    })
  }

  const handleCopyRecovery = () => {
    if (!recoveryCodes) return
    void copyText(recoveryCodes.join('\n')).then((ok) => {
      if (!ok) return
      setCopiedAll(true)
      window.setTimeout(() => setCopiedAll(false), 1800)
    })
  }

  return (
    <section className="panel-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('account.twoFaHeading')}
          </h2>
        </div>
        {user.twoFactorEnabled && !recoveryCodes && (
          <span className="badge badge-up">
            {enabledAtDate
              ? t('account.twoFaEnabledSince', {
                  date: formatDate(enabledAtDate, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                  }),
                })
              : t('account.twoFaEnabledShort')}
          </span>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
        >
          {errorMsg}
        </div>
      )}

      {recoveryCodes ? (
        <div className="space-y-4">
          <div
            role="status"
            className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
          >
            {t('account.twoFaRecoveryWarning')}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {recoveryCodes.map((code) => (
              <div
                key={code}
                className="px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] text-xs font-mono text-[var(--text)] text-center"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyRecovery}
              className="btn-secondary flex-1"
            >
              {copiedAll ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              <span>{copiedAll ? t('common.copied') : t('account.twoFaCopyAllBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoveryCodes(null)
                setErrorMsg(null)
              }}
              className="btn-primary flex-1"
            >
              {t('account.twoFaSavedCodesBtn')}
            </button>
          </div>
        </div>
      ) : setupData ? (
        <form onSubmit={(e) => void handleEnableSubmit(e)} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text)]">{t('account.twoFaStep1')}</p>
            <div className="flex justify-center py-1">
              <QrCode
                size={setupData.qr.size}
                modules={setupData.qr.modules}
                label={t('account.twoFaQrLabel')}
              />
            </div>
            <p className="text-xs text-[var(--muted)]">{t('account.twoFaManualKeyHint')}</p>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px]">
              <code className="text-xs font-mono text-[var(--text)] break-all">
                {formatSecretGroups(setupData.secret)}
              </code>
              <button
                type="button"
                onClick={handleCopySecret}
                className="btn-secondary shrink-0"
              >
                {copiedKey ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                <span>{copiedKey ? t('common.copiedShort') : t('account.twoFaCopyKeyBtn')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="twofa-enable-code"
              className="block text-xs font-medium text-[var(--text)]"
            >
              {t('account.twoFaStep2')}
            </label>
            <input
              ref={enableInputRef}
              id="twofa-enable-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={enableCode}
              disabled={submitting}
              onChange={(e) => setEnableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm font-mono tracking-wider text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setSetupData(null)
                setEnableCode('')
                setErrorMsg(null)
              }}
              className="btn-secondary flex-1"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || enableCode.length < 6}
              className="btn-primary flex-1"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{t('account.twoFaConfirmingBtn')}</span>
                </>
              ) : (
                <span>{t('account.twoFaConfirmEnableBtn')}</span>
              )}
            </button>
          </div>
        </form>
      ) : user.twoFactorEnabled ? (
        <div className="space-y-4">
          {!disableOpen ? (
            <button
              type="button"
              onClick={() => {
                setDisableOpen(true)
                setDisablePassword('')
                setDisableCode('')
                setErrorMsg(null)
              }}
              className="btn-secondary w-full"
            >
              {t('account.twoFaDisableOpenBtn')}
            </button>
          ) : (
            <form onSubmit={(e) => void handleDisableSubmit(e)} className="space-y-3">
              {user.kind === 'password' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="twofa-disable-password"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    {t('account.currentPasswordLabel')}
                  </label>
                  <input
                    id="twofa-disable-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={disablePassword}
                    disabled={submitting}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="twofa-disable-code"
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  {t('account.twoFaDisableCodeLabel')}
                </label>
                <input
                  id="twofa-disable-code"
                  type="text"
                  autoComplete="one-time-code"
                  maxLength={20}
                  required
                  value={disableCode}
                  disabled={submitting}
                  onChange={(e) => setDisableCode(e.target.value.slice(0, 20))}
                  className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                />
              </div>

              {user.kind === 'wallet' && (
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {t('account.twoFaWalletSignNote')}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setDisableOpen(false)
                    setDisablePassword('')
                    setDisableCode('')
                    setErrorMsg(null)
                  }}
                  className="btn-secondary flex-1"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    user.kind !== 'password'
                      ? submitting || !disableCode.trim()
                      : submitting || !disablePassword || !disableCode.trim()
                  }
                  className="btn-danger flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>
                        {user.kind === 'wallet' && disableStage === 'signing'
                          ? t('account.twoFaWaitingSignBtn')
                          : t('account.twoFaDisablingBtn')}
                      </span>
                    </>
                  ) : (
                    <span>
                      {user.kind === 'wallet'
                        ? t('account.twoFaSignAndDisableBtn')
                        : t('account.twoFaDisableBtn')}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {user.kind === 'wallet' ? (
            <>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {t('account.twoFaDescWallet1')}
              </p>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {t('account.twoFaDescWallet2')}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {t('account.twoFaDescPassword')}
            </p>
          )}
          {user.isAdmin && (
            <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
              {t('account.twoFaAdminWarning')}
            </div>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleStartSetup()}
            className="btn-primary w-full"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                <span>{t('account.twoFaGeneratingBtn')}</span>
              </>
            ) : (
              <span>{t('account.twoFaEnableBtn')}</span>
            )}
          </button>
        </div>
      )}
    </section>
  )
}
