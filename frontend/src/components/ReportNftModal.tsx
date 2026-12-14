import { useEffect, useState, type FormEvent } from 'react'
import { useToast } from '../context/ToastContext'
import { useI18n, type I18nKey } from '../i18n'
import { errorText } from '../lib/errorText'
import {
  REPORT_REASON_LABELS,
  TEXT_LIMITS,
  createReport,
  type ReportReason,
} from '../lib/supportApi'
import ModalDialog from './ModalDialog'

interface ReportNftModalProps {
  open: boolean
  tokenId: number
  lot: string
  onClose: () => void
  onSubmitted: () => void
}

const REPORT_REASONS = Object.keys(REPORT_REASON_LABELS) as ReportReason[]

const REPORT_REASON_KEYS: Record<ReportReason, I18nKey> = {
  illegal: 'nft.reportReasonIllegal',
  copyright: 'nft.reportReasonCopyright',
  offensive: 'nft.reportReasonOffensive',
  scam: 'nft.reportReasonScam',
  other: 'nft.reportReasonOther',
}

export default function ReportNftModal({
  open,
  tokenId,
  lot,
  onClose,
  onSubmitted,
}: ReportNftModalProps) {
  const { t } = useI18n()
  const { showToast } = useToast()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setReason(null)
    setDetails('')
    setSubmitting(false)
    setErrorMsg(null)
  }, [open, tokenId])

  const trimmedDetails = details.trim()
  const detailsValid =
    trimmedDetails.length <= TEXT_LIMITS.details.max &&
    (reason !== 'other' || trimmedDetails.length >= TEXT_LIMITS.details.minForOther)
  const canSubmit = reason !== null && detailsValid && !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !reason) return
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await createReport({
        tokenId,
        reason,
        details: trimmedDetails ? trimmedDetails : undefined,
      })
      onSubmitted()
      showToast('success', t('nft.reportSubmittedTitle'), t('nft.reportSubmittedMsg'))
      onClose()
    } catch (err) {
      setErrorMsg(errorText(err, t, 'nft.reportSubmitFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose()
      }}
      disableClose={submitting}
      title={t('nft.reportModalTitle')}
      subtitle={lot}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="font-medium text-[var(--text)] mb-1">{t('nft.reportReasonLegend')}</legend>
          <div className="space-y-1.5">
            {REPORT_REASONS.map((key) => (
              <label
                key={key}
                className="flex items-start gap-2.5 p-2 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] hover:border-[var(--edge)] cursor-pointer"
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={key}
                  checked={reason === key}
                  disabled={submitting}
                  onChange={() => setReason(key)}
                  className="mt-0.5 accent-[var(--accent)] cursor-pointer"
                />
                <span className="text-[var(--text)]">{t(REPORT_REASON_KEYS[key])}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="report-details-input" className="font-medium text-[var(--text)]">
              {reason === 'other'
                ? t('nft.reportDetailsRequired', { min: TEXT_LIMITS.details.minForOther })
                : t('nft.reportDetailsOptionalShort')}
            </label>
            <span className="tabular font-mono text-[var(--muted)]">
              {details.length}/{TEXT_LIMITS.details.max}
            </span>
          </div>
          <textarea
            id="report-details-input"
            rows={4}
            maxLength={TEXT_LIMITS.details.max}
            value={details}
            disabled={submitting}
            aria-describedby="report-details-hint"
            onChange={(e) => setDetails(e.target.value)}
            className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
          />
          <p id="report-details-hint" className="text-[var(--muted)] leading-relaxed">
            {t('nft.reportDetailsHint')}
          </p>
        </div>

        <p className="text-[var(--muted)] leading-relaxed">{t('nft.reportPrivacyNote')}</p>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary flex-1"
          >
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!canSubmit} className="btn-danger flex-1">
            {submitting ? t('nft.reportSubmittingBtn') : t('nft.reportSubmitBtn')}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
