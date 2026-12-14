import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { currentTranslate, useI18n, type I18nKey } from '../i18n'
import { errorText } from '../lib/errorText'
import { ApiRequestError } from '../lib/http'
import {
  STATUS_BADGE_CLASS,
  closeMyTicket,
  getMyTicket,
  replyMyTicket,
  type Ticket,
  type TicketCategory,
  type TicketStatus,
} from '../lib/supportApi'
import ModalDialog from '../components/ModalDialog'
import TicketThread from '../components/TicketThread'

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

export default function SupportTicket() {
  const { id } = useParams<{ id: string }>()
  const { status: authStatus } = useAuth()
  const { config: runtimeConfig, status: configStatus } = useRuntimeConfig()
  const { t, formatDate } = useI18n()

  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [closeOpen, setCloseOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState<string | null>(null)

  const supportEnabled = Boolean(runtimeConfig?.features.support)

  useEffect(() => {
    document.title = ticket ? `${ticket.subject} — Atalier` : t('support.ticketPageTitle')
  }, [ticket, t])

  useEffect(() => {
    if (!id || authStatus !== 'authenticated' || !supportEnabled) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setNotFound(false)
    setLoadError(null)
    void getMyTicket(id)
      .then((res) => {
        if (cancelled) return
        setTicket(res.ticket)
      })
      .catch((err) => {
        if (cancelled) return
        if (
          err instanceof ApiRequestError &&
          (err.code === 'TICKET_NOT_FOUND' || err.status === 400)
        ) {
          setNotFound(true)
        } else {
          setLoadError(errorText(err, currentTranslate(), 'support.loadTicketError'))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, authStatus, supportEnabled])

  if (authStatus === 'anonymous') {
    return <Navigate to={`/login?next=/support/${id ?? ''}`} replace />
  }

  const handleConfirmClose = async () => {
    if (!ticket || closing) return
    setCloseError(null)
    setClosing(true)
    try {
      const res = await closeMyTicket(ticket.id)
      setTicket(res.ticket)
      setCloseOpen(false)
    } catch (err) {
      setCloseError(errorText(err, t, 'support.closeTicketError'))
    } finally {
      setClosing(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <Link
        to="/support"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors duration-180"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>{t('support.backToSupport')}</span>
      </Link>

      {configStatus === 'loading' || authStatus === 'loading' || loading ? (
        <section className="panel-surface p-5 space-y-4" aria-busy="true">
          <div className="h-7 w-2/3 skeleton-shimmer rounded-[6px]" />
          <div className="h-4 w-1/2 skeleton-shimmer rounded-[6px]" />
          <div className="h-28 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : !runtimeConfig || !supportEnabled ? (
        <section className="panel-surface p-5">
          <p className="text-xs text-[var(--muted)]">{t('support.disabledNotice')}</p>
        </section>
      ) : authStatus === 'unavailable' ? (
        <section className="panel-surface p-5">
          <p className="text-xs text-[var(--muted)]">{t('auth.loginUnavailableNotice')}</p>
        </section>
      ) : notFound ? (
        <section className="panel-surface p-6 space-y-4">
          <p className="text-sm text-[var(--muted)]">{t('support.notFound')}</p>
          <Link to="/support" className="btn-secondary">
            {t('support.backToSupport')}
          </Link>
        </section>
      ) : loadError || !ticket ? (
        <section
          role="alert"
          className="panel-surface p-5 text-xs text-[var(--down)]"
        >
          {loadError || t('support.loadTicketError')}
        </section>
      ) : (
        <>
          <header className="panel-surface p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <h1 className="font-sans font-semibold text-2xl text-[var(--text)] break-words">
                  {ticket.subject}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                  <span>{t(TICKET_CATEGORY_KEYS[ticket.category])}</span>
                  <span className={STATUS_BADGE_CLASS[ticket.status]}>
                    {t(TICKET_STATUS_KEYS[ticket.status])}
                  </span>
                  <span>
                    {t('support.createdAtValue', { date: formatDate(ticket.createdAt) })}
                  </span>
                </div>
              </div>

              {ticket.status !== 'closed' && (
                <button
                  type="button"
                  onClick={() => {
                    setCloseError(null)
                    setCloseOpen(true)
                  }}
                  className="btn-secondary shrink-0"
                >
                  {t('support.closeTicketBtn')}
                </button>
              )}
            </div>
          </header>

          <section className="panel-surface p-5">
            <TicketThread
              messages={ticket.messages}
              status={ticket.status}
              viewer="user"
              onReply={async (replyBody) => {
                const res = await replyMyTicket(ticket.id, replyBody)
                setTicket(res.ticket)
              }}
            />
          </section>

          <ModalDialog
            open={closeOpen}
            onClose={() => {
              if (!closing) setCloseOpen(false)
            }}
            disableClose={closing}
            title={t('support.closeTicketBtn')}
          >
            <div className="space-y-4 text-xs">
              {closeError && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
                >
                  {closeError}
                </div>
              )}
              <p className="text-[var(--muted)] leading-relaxed">
                {t('support.closeConfirmDesc')}
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCloseOpen(false)}
                  disabled={closing}
                  className="btn-secondary flex-1"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmClose()}
                  disabled={closing}
                  className="btn-primary flex-1"
                >
                  {closing ? t('support.closingTicketBtn') : t('support.closeTicketBtn')}
                </button>
              </div>
            </div>
          </ModalDialog>
        </>
      )}
    </div>
  )
}
