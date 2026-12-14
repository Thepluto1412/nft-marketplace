import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { BadgeCheck, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { currentTranslate, useI18n, type TranslateFn } from '../i18n'
import { errorText } from '../lib/errorText'
import { shortAddr } from '../lib/format'
import {
  MAX_KYC_AGE,
  ageInVietnam,
  getMyKyc,
  submitKyc,
  uploadKycDocument,
  vnMinBirthDateString,
  vnTodayString,
  withdrawKyc,
  type KycStatus,
  type MyKyc,
} from '../lib/kycApi'
import { KycImageError, prepareKycImage } from '../lib/kycImage'
import { ApiRequestError } from '../lib/http'

const STATUS_BADGE_CLASS: Record<KycStatus, string> = {
  none: 'badge badge-down',
  pending: 'badge badge-warn',
  approved: 'badge badge-up',
  rejected: 'badge badge-down',
}

function getKycStatusLabel(status: KycStatus, t: TranslateFn): string {
  switch (status) {
    case 'none':
      return t('account.kycStatusNone')
    case 'pending':
      return t('account.kycStatusPending')
    case 'approved':
      return t('account.kycStatusApproved')
    case 'rejected':
      return t('account.kycStatusRejected')
  }
}

function getFieldLabel(field: string, t: TranslateFn): string {
  switch (field) {
    case 'fullName':
      return t('account.kycFieldFullName')
    case 'birthDate':
      return t('account.kycFieldBirthDate')
    case 'confirmAdult':
      return t('account.kycFieldConfirmAdult')
    case 'consent':
      return t('account.kycFieldConsent')
    default:
      return field
  }
}

function localizeImageError(err: unknown, t: TranslateFn): string {
  if (err instanceof KycImageError) {
    switch (err.code) {
      case 'KYC_IMAGE_TYPE':
        return t('account.kycImageTypeErr')
      case 'KYC_IMAGE_TOO_LARGE':
        return t('account.kycImageTooLargeErr')
      case 'KYC_IMAGE_UNREADABLE':
        return t('account.kycImageReadErr')
      case 'KYC_IMAGE_STILL_TOO_LARGE':
        return t('account.kycImageStillTooLargeErr')
    }
  }
  return errorText(err, t, 'account.kycImageReadErr')
}

// Lỗi kiểm trường của máy chủ chỉ có câu chung "Tham số không hợp lệ"; nêu rõ ô nào sai
function describeSubmitError(err: unknown, t: TranslateFn): string {
  if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
    return err.details.map((d) => `${getFieldLabel(d.field, t)}: ${d.message}`).join('; ')
  }
  return errorText(err, t, 'account.kycSubmitFailed')
}

interface KycSectionProps {
  onStatusChange?: (kyc: MyKyc) => void
}

export default function KycSection({ onStatusChange }: KycSectionProps = {}) {
  const { t, formatDate } = useI18n()
  const { user } = useAuth()
  const { kycRequired, recheckWalletLock } = useWallet()

  const [kyc, setKyc] = useState<MyKyc | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [fullName, setFullName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [preparedBlob, setPreparedBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [preparingImage, setPreparingImage] = useState(false)
  const [confirmAdult, setConfirmAdult] = useState(false)
  const [consent, setConsent] = useState(false)

  const [submitStage, setSubmitStage] = useState<'uploading' | 'submitting' | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const isWalletUser = user?.kind === 'wallet'

  const replacePreviewUrl = useCallback((next: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
    }
    previewUrlRef.current = next
    setPreviewUrl(next)
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [])

  const loadKyc = useCallback(async () => {
    if (!kycRequired || !isWalletUser) return
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getMyKyc()
      setKyc(data)
      onStatusChange?.(data)
    } catch (err) {
      setLoadError(errorText(err, currentTranslate(), 'account.kycLoadFailed'))
    } finally {
      setLoading(false)
    }
  }, [kycRequired, isWalletUser, onStatusChange])

  useEffect(() => {
    if (!kycRequired || !isWalletUser) return
    void loadKyc()
  }, [kycRequired, isWalletUser, loadKyc])

  if (!kycRequired || !user) return null

  const todayMax = vnTodayString()
  const birthDateMin = vnMinBirthDateString()
  const age = birthDate ? ageInVietnam(birthDate) : null
  const isFutureDate = Boolean(birthDate) && birthDate > todayMax
  const isTooOld = Boolean(birthDate) && age !== null && age > MAX_KYC_AGE
  const isInvalidDate = Boolean(birthDate) && age === null
  const isUnderage = Boolean(birthDate) && !isFutureDate && age !== null && age < 18
  const isAdultDate = !isFutureDate && age !== null && age >= 18 && age <= MAX_KYC_AGE

  const submitting = submitStage !== null
  const canSubmit =
    fullName.trim().length > 0 &&
    isAdultDate &&
    preparedBlob !== null &&
    !preparingImage &&
    confirmAdult &&
    consent &&
    !submitting

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    setImageError(null)
    setSubmitError(null)
    setPreparedBlob(null)
    replacePreviewUrl(null)

    if (!file) return

    setPreparingImage(true)
    try {
      const blob = await prepareKycImage(file)
      const url = URL.createObjectURL(blob)
      setPreparedBlob(blob)
      replacePreviewUrl(url)
    } catch (err) {
      setImageError(localizeImageError(err, t))
    } finally {
      setPreparingImage(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !preparedBlob) return
    setSubmitError(null)
    setSubmitStage('uploading')
    try {
      await uploadKycDocument(preparedBlob)
      setSubmitStage('submitting')
      const updated = await submitKyc({
        fullName: fullName.trim(),
        birthDate,
      })
      setKyc(updated)
      onStatusChange?.(updated)
      setFullName('')
      setBirthDate('')
      setPreparedBlob(null)
      replacePreviewUrl(null)
      setImageError(null)
      setConfirmAdult(false)
      setConsent(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      void recheckWalletLock()
    } catch (err) {
      setSubmitError(describeSubmitError(err, t))
    } finally {
      setSubmitStage(null)
    }
  }

  const handleWithdraw = async () => {
    if (withdrawing) return
    setSubmitError(null)
    setWithdrawing(true)
    try {
      await withdrawKyc()
      setWithdrawConfirmOpen(false)
      await loadKyc()
      void recheckWalletLock()
    } catch (err) {
      setSubmitError(errorText(err, t, 'account.kycWithdrawFailed'))
    } finally {
      setWithdrawing(false)
    }
  }

  const badge = kyc
    ? { className: STATUS_BADGE_CLASS[kyc.status], label: getKycStatusLabel(kyc.status, t) }
    : null

  return (
    <section id="kyc" className="panel-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BadgeCheck size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('account.kycHeading')}
          </h2>
        </div>
        {isWalletUser && badge && <span className={badge.className}>{badge.label}</span>}
      </div>

      {!isWalletUser ? (
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          {t('account.kycWalletOnlyNote')}
        </p>
      ) : loading ? (
        <div className="space-y-2.5" aria-busy="true">
          <div className="h-4 w-3/4 skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
        >
          {loadError}
        </div>
      ) : kyc ? (
        <div className="space-y-4">
          <p className="text-xs text-[var(--muted)] leading-relaxed">{t('account.kycIntro')}</p>

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)] leading-relaxed"
            >
              {submitError}
            </div>
          )}

          {kyc.status === 'approved' ? (
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {t('account.kycApprovedPrefix')}
              <span className="tabular font-mono text-[var(--text)]">
                {shortAddr(user.address ?? '')}
              </span>
              {kyc.reviewedAt
                ? t('account.kycApprovedSuffix', {
                    date: formatDate(kyc.reviewedAt, {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                    }),
                  })
                : t('account.kycApprovedSuffixNoDate')}
            </p>
          ) : kyc.status === 'pending' ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {kyc.submittedAt
                  ? t('account.kycPendingMsg', { time: formatDate(kyc.submittedAt) })
                  : t('account.kycPendingMsgNoTime')}
              </p>

              {!withdrawConfirmOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError(null)
                    setWithdrawConfirmOpen(true)
                  }}
                  className="btn-secondary"
                >
                  {t('account.kycWithdrawBtn')}
                </button>
              ) : (
                <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-2.5 text-xs">
                  <p className="text-[var(--text)] leading-relaxed">
                    {t('account.kycWithdrawConfirm')}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={withdrawing}
                      onClick={() => setWithdrawConfirmOpen(false)}
                      className="btn-secondary flex-1"
                    >
                      {t('account.kycWithdrawNoBtn')}
                    </button>
                    <button
                      type="button"
                      disabled={withdrawing}
                      onClick={() => void handleWithdraw()}
                      className="btn-danger flex-1"
                    >
                      {withdrawing ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          <span>{t('account.kycWithdrawBtn')}</span>
                        </>
                      ) : (
                        <span>{t('account.kycWithdrawBtn')}</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {kyc.status === 'rejected' && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
                >
                  {t('account.kycRejectedMsg', { reason: kyc.rejectReason ?? '' })}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
                  {t('account.kycMockNotice')}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kyc-full-name"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    {t('account.kycFullNameLabel')}
                  </label>
                  <input
                    id="kyc-full-name"
                    type="text"
                    maxLength={80}
                    autoComplete="off"
                    value={fullName}
                    disabled={submitting}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kyc-birth-date"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    {t('account.kycBirthDateLabel')}
                  </label>
                  <input
                    id="kyc-birth-date"
                    type="date"
                    min={birthDateMin}
                    max={todayMax}
                    value={birthDate}
                    disabled={submitting}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                  {isInvalidDate && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {t('account.kycDateInvalid')}
                    </p>
                  )}
                  {isFutureDate && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {t('account.kycDateFuture')}
                    </p>
                  )}
                  {isTooOld && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {t('account.kycDateTooOld', { maxAge: MAX_KYC_AGE })}
                    </p>
                  )}
                  {isUnderage && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {t('account.kycDateUnderage')}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="kyc-document"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    {t('account.kycDocLabel')}
                  </label>
                  <input
                    ref={fileInputRef}
                    id="kyc-document"
                    type="file"
                    accept="image/jpeg,image/png"
                    disabled={submitting || preparingImage}
                    onChange={(e) => void handleFileChange(e)}
                    className="block w-full text-xs text-[var(--muted)] file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border file:border-[var(--edge)] file:bg-[var(--raised)] file:text-xs file:text-[var(--text)] file:cursor-pointer"
                  />
                  {imageError && (
                    <p role="alert" className="text-xs text-[var(--down)] leading-relaxed">
                      {imageError}
                    </p>
                  )}
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt={t('account.kycDocPreviewAlt')}
                      className="max-h-48 object-contain rounded-[6px] border border-[var(--line)]"
                    />
                  )}
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    {t('account.kycDocNote')}
                  </p>
                </div>

                <div className="space-y-2.5 text-xs">
                  <label
                    htmlFor="kyc-confirm-adult"
                    className="flex items-start gap-2 text-[var(--text)] cursor-pointer leading-relaxed"
                  >
                    <input
                      id="kyc-confirm-adult"
                      type="checkbox"
                      checked={confirmAdult}
                      disabled={submitting}
                      onChange={(e) => setConfirmAdult(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>{t('account.kycConfirmAdultCheckbox')}</span>
                  </label>

                  <label
                    htmlFor="kyc-consent"
                    className="flex items-start gap-2 text-[var(--text)] cursor-pointer leading-relaxed"
                  >
                    <input
                      id="kyc-consent"
                      type="checkbox"
                      checked={consent}
                      disabled={submitting}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>{t('account.kycConsentCheckbox')}</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="btn-primary w-full"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>
                        {submitStage === 'uploading'
                          ? t('account.kycUploadingBtn')
                          : t('account.kycSubmittingBtn')}
                      </span>
                    </>
                  ) : (
                    <span>{t('account.kycSubmitBtn')}</span>
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
