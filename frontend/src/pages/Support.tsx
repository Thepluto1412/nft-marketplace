import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { currentTranslate, useI18n, type I18nKey } from '../i18n'
import { DATA_SOURCE_MODE } from '../data'
import { errorText } from '../lib/errorText'
import { ApiRequestError } from '../lib/http'
import {
  STATUS_BADGE_CLASS,
  TEXT_LIMITS,
  createTicket,
  listMyReports,
  listMyTickets,
  type Report,
  type ReportReason,
  type ReportStatus,
  type TicketCategory,
  type TicketStatus,
  type TicketSummary,
} from '../lib/supportApi'
import Pagination from '../components/Pagination'
import { scrollToPageTop } from '../hooks/usePageParam'

const TICKETS_PAGE_LIMIT = 10

const TICKET_CATEGORIES: TicketCategory[] = ['transaction', 'account', 'bug', 'other']

const TICKET_CATEGORY_KEYS: Record<TicketCategory, I18nKey> = {
  transaction: 'support.catTransaction',
  account: 'support.catAccount',
  bug: 'support.catBug',
  other: 'support.catOther',
}

const TICKET_STATUS_KEYS: Record<TicketStatus, I18nKey> = {
  open: 'support.statusOpen',
  answered: 'support.statusAnswered',
  closed: 'support.statusClosed',
}

const REPORT_REASON_KEYS: Record<ReportReason, I18nKey> = {
  illegal: 'support.reportReasonIllegal',
  copyright: 'support.reportReasonCopyright',
  offensive: 'support.reportReasonOffensive',
  scam: 'support.reportReasonScam',
  other: 'support.reportReasonOther',
}

const REPORT_STATUS_KEYS: Record<ReportStatus, I18nKey> = {
  open: 'support.reportStatusOpen',
  resolved: 'support.reportStatusResolved',
  dismissed: 'support.reportStatusDismissed',
}

const BASE_FAQS: { qKey: I18nKey; aKey: I18nKey }[] = [
  { qKey: 'support.faqBase1Q', aKey: 'support.faqBase1A' },
  { qKey: 'support.faqBase2Q', aKey: 'support.faqBase2A' },
  { qKey: 'support.faqBase3Q', aKey: 'support.faqBase3A' },
  { qKey: 'support.faqBase4Q', aKey: 'support.faqBase4A' },
  { qKey: 'support.faqBase5Q', aKey: 'support.faqBase5A' },
  { qKey: 'support.faqBase6Q', aKey: 'support.faqBase6A' },
]

// Chỉ hiện khi máy chủ bật chuyển khoản ngân hàng (tiền thật) cho Cửa hàng VND.
const SHOP_FAQS: { qKey: I18nKey; aKey: I18nKey }[] = [
  { qKey: 'support.faqShop1Q', aKey: 'support.faqShop1A' },
  { qKey: 'support.faqShop2Q', aKey: 'support.faqShop2A' },
]

const API_FAQS: { qKey: I18nKey; aKey: I18nKey }[] = [
  { qKey: 'support.faqApi1Q', aKey: 'support.faqApi1A' },
  { qKey: 'support.faqApi2Q', aKey: 'support.faqApi2A' },
]

export default function Support() {
  const { status: authStatus } = useAuth()
  const { config: runtimeConfig, status: configStatus } = useRuntimeConfig()
  const { showToast } = useToast()
  const { t, formatDate, formatNumber } = useI18n()
  const navigate = useNavigate()

  const [category, setCategory] = useState<TicketCategory>('transaction')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [tickets, setTickets] = useState<TicketSummary[]>([])
  const [ticketsPage, setTicketsPage] = useState(1)
  const [ticketsTotal, setTicketsTotal] = useState(0)
  const [ticketsTotalPages, setTicketsTotalPages] = useState(1)
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [ticketsError, setTicketsError] = useState<string | null>(null)
  const ticketsSectionRef = useRef<HTMLElement>(null)

  const [reports, setReports] = useState<Report[]>([])
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsError, setReportsError] = useState<string | null>(null)

  useEffect(() => {
    document.title = t('support.pageTitle')
  }, [t])

  const supportEnabled = Boolean(runtimeConfig?.features.support)
  const reportsEnabled = Boolean(runtimeConfig?.features.reports)

  useEffect(() => {
    if (authStatus !== 'authenticated' || !supportEnabled) {
      setTickets([])
      setTicketsTotal(0)
      setTicketsTotalPages(1)
      return
    }
    let cancelled = false
    setTicketsLoading(true)
    setTicketsError(null)
    void listMyTickets({ page: ticketsPage, limit: TICKETS_PAGE_LIMIT })
      .then((res) => {
        if (!cancelled) {
          setTickets(res.items)
          setTicketsTotal(res.total)
          setTicketsTotalPages(Math.max(1, res.totalPages))
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTicketsError(errorText(err, currentTranslate(), 'support.loadTicketsError'))
        }
      })
      .finally(() => {
        if (!cancelled) setTicketsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authStatus, supportEnabled, ticketsPage])

  useEffect(() => {
    if (authStatus !== 'authenticated' || !reportsEnabled) {
      setReports([])
      return
    }
    let cancelled = false
    setReportsLoading(true)
    setReportsError(null)
    void listMyReports()
      .then((res) => {
        if (!cancelled) setReports(res.items)
      })
      .catch((err) => {
        if (!cancelled) {
          setReportsError(errorText(err, currentTranslate(), 'support.loadReportsError'))
        }
      })
      .finally(() => {
        if (!cancelled) setReportsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [authStatus, reportsEnabled])

  const trimmedSubject = subject.trim()
  const trimmedBody = body.trim()
  const canSubmit =
    trimmedSubject.length >= TEXT_LIMITS.subject.min &&
    trimmedSubject.length <= TEXT_LIMITS.subject.max &&
    trimmedBody.length >= TEXT_LIMITS.body.min &&
    trimmedBody.length <= TEXT_LIMITS.body.max &&
    !submitting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setFormError(null)
    setFieldErrors({})
    setSubmitting(true)
    try {
      const { ticket } = await createTicket({
        category,
        subject: trimmedSubject,
        body: trimmedBody,
      })
      showToast('success', t('support.submitSuccess'))
      navigate(`/support/${ticket.id}`)
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR' && err.details?.length) {
        const nextFields: Record<string, string> = {}
        const extra: string[] = []
        for (const d of err.details) {
          if (d.field === 'category' || d.field === 'subject' || d.field === 'body') {
            nextFields[d.field] = d.message
          } else {
            extra.push(`${d.field}: ${d.message}`)
          }
        }
        setFieldErrors(nextFields)
        if (extra.length > 0) {
          setFormError(extra.join('; '))
        } else if (Object.keys(nextFields).length === 0) {
          setFormError(errorText(err, t, 'support.submitError'))
        }
      } else {
        setFormError(errorText(err, t, 'support.submitError'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const shopFaqs =
    runtimeConfig?.features.fiatSandbox !== false && runtimeConfig?.fiatSandbox?.bankTransfer
      ? SHOP_FAQS
      : []
  const faqs =
    DATA_SOURCE_MODE === 'api'
      ? [BASE_FAQS[0], ...shopFaqs, ...BASE_FAQS.slice(1), ...API_FAQS]
      : BASE_FAQS

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          {t('support.heading')}
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          {t('support.subtitle')}
        </p>
      </header>

      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          {t('support.faqHeading')}
        </h2>
        <div className="space-y-2.5">
          {faqs.map((item) => (
            <details
              key={item.qKey}
              className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px]"
            >
              <summary className="cursor-pointer p-3.5 text-sm font-medium text-[var(--text)] rounded-[6px]">
                {t(item.qKey)}
              </summary>
              <div className="px-3.5 pb-3.5 text-xs text-[var(--muted)] leading-relaxed">
                {t(item.aKey)}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="panel-surface p-5 space-y-4">
        <h2 className="font-sans font-semibold text-base text-[var(--text)]">
          {t('support.createHeading')}
        </h2>

        {configStatus === 'loading' || (supportEnabled && authStatus === 'loading') ? (
          <div className="space-y-3" aria-busy="true">
            <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-28 w-full skeleton-shimmer rounded-[6px]" />
          </div>
        ) : !runtimeConfig || !supportEnabled ? (
          <p className="text-xs text-[var(--muted)]">{t('support.disabledNotice')}</p>
        ) : authStatus === 'unavailable' ? (
          <p className="text-xs text-[var(--muted)]">{t('auth.loginUnavailableNotice')}</p>
        ) : authStatus === 'anonymous' ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {t('support.loginPrompt')}
            </p>
            <Link to="/login?next=/support" className="btn-primary">
              {t('support.goToLogin')}
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
            {formError && (
              <div
                role="alert"
                className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)] leading-relaxed"
              >
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="support-category" className="block font-medium text-[var(--text)]">
                {t('support.categoryLabel')}
              </label>
              <select
                id="support-category"
                value={category}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.category)}
                aria-describedby={fieldErrors.category ? 'support-category-error' : undefined}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(TICKET_CATEGORY_KEYS[c])}
                  </option>
                ))}
              </select>
              {fieldErrors.category && (
                <p id="support-category-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.category}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="support-subject" className="font-medium text-[var(--text)]">
                  {t('support.subjectLabel')}
                </label>
                <span className="tabular font-mono text-[var(--muted)]">
                  {formatNumber(subject.length)}/{formatNumber(TEXT_LIMITS.subject.max)}
                </span>
              </div>
              <input
                id="support-subject"
                type="text"
                maxLength={TEXT_LIMITS.subject.max}
                value={subject}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.subject)}
                aria-describedby={fieldErrors.subject ? 'support-subject-error' : undefined}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
              />
              {fieldErrors.subject && (
                <p id="support-subject-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.subject}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="support-body" className="font-medium text-[var(--text)]">
                  {t('support.messageLabel')}
                </label>
                <span className="tabular font-mono text-[var(--muted)]">
                  {formatNumber(body.length)}/{formatNumber(TEXT_LIMITS.body.max)}
                </span>
              </div>
              <textarea
                id="support-body"
                rows={6}
                maxLength={TEXT_LIMITS.body.max}
                value={body}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.body)}
                aria-describedby={
                  fieldErrors.body
                    ? 'support-body-error'
                    : category === 'transaction'
                    ? 'support-tx-hint'
                    : undefined
                }
                onChange={(e) => setBody(e.target.value)}
                className="w-full p-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
              />
              {fieldErrors.body && (
                <p id="support-body-error" role="alert" className="text-[var(--down)]">
                  {fieldErrors.body}
                </p>
              )}
              {category === 'transaction' && (
                <p id="support-tx-hint" className="text-[var(--muted)] leading-relaxed">
                  {t('support.txHint')}
                </p>
              )}
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
              <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t('support.securityWarning')}</span>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={!canSubmit} className="btn-primary">
                {submitting ? t('support.submittingBtn') : t('support.submitBtn')}
              </button>
            </div>
          </form>
        )}
      </section>

      {authStatus === 'authenticated' && supportEnabled && (
        <section ref={ticketsSectionRef} className="panel-surface p-5 space-y-4">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('support.listHeading')}
          </h2>
          {ticketsLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            </div>
          ) : ticketsError ? (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {ticketsError}
            </div>
          ) : tickets.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">{t('support.emptyList')}</p>
          ) : (
            <ul className="space-y-2.5">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <Link
                    to={`/support/${ticket.id}`}
                    className="block bg-[var(--raised)] border border-[var(--line)] hover:border-[var(--edge)] rounded-[6px] p-3.5 space-y-1.5 transition-colors duration-180"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-sm text-[var(--text)] break-words">
                        {ticket.subject}
                      </span>
                      <span className={STATUS_BADGE_CLASS[ticket.status]}>
                        {t(TICKET_STATUS_KEYS[ticket.status])}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                      <span>{t(TICKET_CATEGORY_KEYS[ticket.category])}</span>
                      <span>
                        {t('support.updatedAtValue', { date: formatDate(ticket.updatedAt) })}
                      </span>
                      <span>
                        {t(
                          ticket.messageCount === 1
                            ? 'support.messageCount_one'
                            : 'support.messageCount_other',
                          { count: formatNumber(ticket.messageCount) },
                        )}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <Pagination
            page={ticketsPage}
            totalPages={ticketsTotalPages}
            totalItems={ticketsTotal}
            pageSize={TICKETS_PAGE_LIMIT}
            onPageChange={(next) => {
              setTicketsPage(next)
              scrollToPageTop(ticketsSectionRef.current)
            }}
          />
        </section>
      )}

      {authStatus === 'authenticated' && reportsEnabled && (
        <section className="panel-surface p-5 space-y-4">
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('support.reportsHeading')}
          </h2>
          {reportsLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
              <div className="h-14 w-full skeleton-shimmer rounded-[6px]" />
            </div>
          ) : reportsError ? (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {reportsError}
            </div>
          ) : reports.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">{t('support.emptyReports')}</p>
          ) : (
            <ul className="space-y-2.5">
              {reports.map((r) => (
                <li
                  key={r.id}
                  className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/item/${r.tokenId}`}
                        className="font-mono font-medium text-[var(--accent)] hover:underline"
                      >
                        {r.lot}
                      </Link>
                      <span className="text-[var(--text)]">{t(REPORT_REASON_KEYS[r.reason])}</span>
                    </div>
                    <span className={STATUS_BADGE_CLASS[r.status]}>
                      {t(REPORT_STATUS_KEYS[r.status])}
                    </span>
                  </div>
                  <div className="text-[var(--muted)]">
                    {t('support.reportSentAt', { date: formatDate(r.createdAt) })}
                  </div>
                  {r.note && (
                    <p className="text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed">
                      {t('support.adminNotePrefix', { note: r.note })}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
