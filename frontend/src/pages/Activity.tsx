import { useEffect, useState, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Sparkles,
  Tag,
  X as XIcon,
  TrendingUp,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  Loader2,
} from 'lucide-react'
import { dataSource, type ActivityEvent, type ActivityType } from '../data'
import { useI18n, type TranslateFn } from '../i18n'
import { addrLink, txLink } from '../chain/networks'
import { decodeErrorText } from '../chain/errors'
import { formatEth, formatLot, shortAddr, timeAgo } from '../lib/format'
import { dedupeSaleTransfers } from '../lib/activity'

const PAGE_SIZE = 25

type FilterValue = ActivityType | 'all'

const VALID_TYPES: ReadonlySet<ActivityType> = new Set([
  'mint',
  'list',
  'cancel',
  'sale',
  'transfer',
])

function parseTypeParam(raw: string | null): FilterValue {
  if (raw && VALID_TYPES.has(raw as ActivityType)) {
    return raw as ActivityType
  }
  return 'all'
}

function EventBadge({ type, t }: { type: ActivityType; t: TranslateFn }) {
  if (type === 'sale') {
    return (
      <span className="badge badge-up">
        <TrendingUp size={12} aria-hidden="true" />
        <span>{t('explore.activityTypeSale')}</span>
      </span>
    )
  }
  if (type === 'list') {
    return (
      <span className="badge badge-accent">
        <Tag size={12} aria-hidden="true" />
        <span>{t('explore.activityTypeList')}</span>
      </span>
    )
  }
  if (type === 'cancel') {
    return (
      <span className="badge">
        <XIcon size={12} aria-hidden="true" />
        <span>{t('explore.activityTypeCancel')}</span>
      </span>
    )
  }
  if (type === 'mint') {
    return (
      <span className="badge">
        <Sparkles size={12} aria-hidden="true" />
        <span>{t('explore.activityTypeMint')}</span>
      </span>
    )
  }
  return (
    <span className="badge">
      <ArrowRight size={12} aria-hidden="true" />
      <span>{t('explore.activityTypeTransfer')}</span>
    </span>
  )
}

function AddressCell({ address }: { address?: string }) {
  if (!address) {
    return <span className="text-[var(--muted)]">—</span>
  }
  const href = addrLink(address)
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        title={address}
        className="tabular font-mono text-xs text-[var(--muted)] hover:text-[var(--accent)] hover:underline transition-colors duration-180"
      >
        {shortAddr(address)}
      </a>
    )
  }
  return (
    <span title={address} className="tabular font-mono text-xs text-[var(--muted)]">
      {shortAddr(address)}
    </span>
  )
}

export default function Activity() {
  const { lang, t, formatDate } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const typeFilter = parseTypeParam(searchParams.get('type'))

  const typeOptions: { value: FilterValue; label: string }[] = [
    { value: 'all', label: t('explore.activityTypeAll') },
    { value: 'mint', label: t('explore.activityTypeMint') },
    { value: 'list', label: t('explore.activityTypeList') },
    { value: 'cancel', label: t('explore.activityTypeCancel') },
    { value: 'sale', label: t('explore.activityTypeSale') },
    { value: 'transfer', label: t('explore.activityTypeTransfer') },
  ]

  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setFilter = (nextType: FilterValue) => {
    const next = new URLSearchParams(searchParams)
    if (nextType === 'all') {
      next.delete('type')
    } else {
      next.set('type', nextType)
    }
    setVisibleLimit(PAGE_SIZE)
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(
    async (limit: number, isLoadMore = false) => {
      if (isLoadMore) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }
      setError(null)

      try {
        const fetched = await dataSource.getActivity({
          type: typeFilter === 'all' ? undefined : typeFilter,
          limit: limit + 1,
        })
        const deduped = dedupeSaleTransfers(fetched)
        setHasMore(deduped.length > limit)
        setEvents(deduped.slice(0, limit))
      } catch (err) {
        setError(decodeErrorText(err))
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [typeFilter],
  )

  useEffect(() => {
    document.title = t('explore.activityPageTitle')
  }, [t])

  useEffect(() => {
    void load(visibleLimit, visibleLimit > PAGE_SIZE)
  }, [load, visibleLimit])

  useEffect(() => {
    const unsub = dataSource.subscribe(() => {
      void load(visibleLimit, false)
    })
    return unsub
  }, [load, visibleLimit])

  const handleLoadMore = () => {
    if (loadingMore || !hasMore) return
    setVisibleLimit((prev) => prev + PAGE_SIZE)
  }

  const isInitialLoading = loading && events.length === 0

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-5 text-left">
      {/* Đầu trang & Bộ lọc loại sự kiện */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
            {t('explore.activityHeading')}
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">{t('explore.activitySubtitle')}</p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={t('explore.activityFilterAria')}
        >
          {typeOptions.map((opt) => {
            const pressed = typeFilter === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => setFilter(opt.value)}
                className={`min-h-[36px] px-3 py-1.5 text-xs rounded-[6px] border transition-colors duration-180 cursor-pointer ${
                  pressed
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                    : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => void load(visibleLimit, false)}
            disabled={loading || loadingMore}
            className="btn-secondary min-h-[36px] px-2.5 ml-0.5"
            aria-label={t('explore.activityRefreshAria')}
            title={t('explore.activityRefreshAria')}
          >
            <RefreshCw
              size={14}
              className={loading && !loadingMore ? 'animate-spin' : ''}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Bảng / Thẻ dữ liệu */}
      <div className="panel-surface overflow-hidden">
        {isInitialLoading ? (
          <div className="p-4 space-y-2.5" aria-busy="true" aria-label={t('explore.activityLoadingAria')}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
            ))}
          </div>
        ) : error && events.length === 0 ? (
          <div role="alert" className="p-10 text-center space-y-3 text-xs">
            <AlertTriangle size={22} className="mx-auto text-[var(--down)]" aria-hidden="true" />
            <p className="text-[var(--down)]">{t('explore.activityLoadError', { error })}</p>
            <button
              type="button"
              onClick={() => void load(visibleLimit, false)}
              className="btn-secondary"
            >
              {t('common.retry')}
            </button>
          </div>
        ) : events.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--text)]">
              {typeFilter === 'all'
                ? t('explore.activityEmptyAllTitle')
                : t('explore.activityEmptyFilteredTitle')}
            </p>
            <p className="text-xs text-[var(--muted)]">
              {typeFilter === 'all'
                ? t('explore.activityEmptyAllDesc')
                : t('explore.activityEmptyFilteredDesc')}
            </p>
            <div className="pt-1">
              {typeFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="btn-secondary"
                >
                  {t('explore.activityShowAll')}
                </button>
              ) : (
                <Link to="/" className="btn-primary">
                  {t('explore.activityBackGallery')}
                </Link>
              )}
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="px-4 py-2.5 border-b border-[var(--down-border)] bg-[var(--down-soft)] flex items-center justify-between gap-2 text-xs text-[var(--down)]"
              >
                <span>{t('explore.activityLoadMoreError', { error })}</span>
                <button
                  type="button"
                  onClick={() => void load(visibleLimit, false)}
                  className="btn-secondary min-h-[30px] px-2.5 py-1 text-xs shrink-0"
                >
                  {t('common.retry')}
                </button>
              </div>
            )}

            {/* Bảng chuẩn >= 768px */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-[var(--raised)] text-xs font-semibold text-[var(--muted)] [&>th]:font-semibold">
                    <th scope="col" className="py-2.5 px-4 whitespace-nowrap">{t('explore.activityColType')}</th>
                    <th scope="col" className="py-2.5 px-3 whitespace-nowrap">{t('explore.activityColLot')}</th>
                    <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">{t('explore.activityColPrice')}</th>
                    <th scope="col" className="py-2.5 px-3 whitespace-nowrap">{t('explore.activityColFrom')}</th>
                    <th scope="col" className="py-2.5 px-3 whitespace-nowrap">{t('explore.activityColTo')}</th>
                    <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">{t('explore.activityColTime')}</th>
                    <th scope="col" className="py-2.5 px-4 text-right whitespace-nowrap">{t('explore.activityColTx')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)] text-[13px]">
                  {events.map((evt) => {
                    const href = txLink(evt.txHash)
                    return (
                      <tr
                        key={`${evt.txHash}-${evt.logIndex}`}
                        className="h-[52px] hover:bg-[var(--raised)] transition-colors duration-180"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <EventBadge type={evt.type} t={t} />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <Link
                            to={`/item/${evt.tokenId}`}
                            className="text-xs text-[var(--text)] hover:text-[var(--accent)] hover:underline transition-colors duration-180"
                          >
                            {formatLot(evt.tokenId)}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular font-mono whitespace-nowrap">
                          {evt.priceWei !== undefined ? (
                            <span title={`${evt.priceWei.toString()} wei`}>
                              {formatEth(evt.priceWei)} ETH
                            </span>
                          ) : (
                            <span className="text-[var(--muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <AddressCell address={evt.from} />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <AddressCell address={evt.to} />
                        </td>
                        <td
                          className="py-2.5 px-3 text-right text-xs text-[var(--muted)] whitespace-nowrap"
                          title={
                            evt.timestamp
                              ? formatDate(evt.timestamp * 1000)
                              : t('explore.activityBlockNum', { block: evt.block })
                          }
                        >
                          {evt.timestamp
                            ? timeAgo(evt.timestamp, lang)
                            : t('explore.activityBlockNum', { block: evt.block })}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular font-mono text-xs whitespace-nowrap">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline transition-colors duration-180"
                            >
                              <span>{shortAddr(evt.txHash)}</span>
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : (
                            <span title={evt.txHash} className="text-[var(--muted)]">
                              {shortAddr(evt.txHash)}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Danh sách thẻ < 768px */}
            <div className="md:hidden divide-y divide-[var(--hairline)]">
              {events.map((evt) => {
                const href = txLink(evt.txHash)
                return (
                  <article
                    key={`card-${evt.txHash}-${evt.logIndex}`}
                    className="p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <EventBadge type={evt.type} t={t} />
                        <Link
                          to={`/item/${evt.tokenId}`}
                          className="font-medium text-[var(--text)] hover:text-[var(--accent)] hover:underline py-1"
                        >
                          {formatLot(evt.tokenId)}
                        </Link>
                      </div>

                      <div className="tabular font-mono font-medium text-[var(--text)] shrink-0">
                        {evt.priceWei !== undefined ? (
                          <span title={`${evt.priceWei.toString()} wei`}>
                            {formatEth(evt.priceWei)} ETH
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">—</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="text-[var(--muted)]">{t('explore.activityColFrom')}</div>
                        <div>
                          <AddressCell address={evt.from} />
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-[var(--muted)]">{t('explore.activityColTo')}</div>
                        <div>
                          <AddressCell address={evt.to} />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[var(--muted)]">
                      <span>
                        {evt.timestamp
                          ? timeAgo(evt.timestamp, lang)
                          : t('explore.activityBlockNum', { block: evt.block })}
                      </span>

                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="tabular font-mono inline-flex items-center gap-1 text-[var(--accent)] hover:underline py-1"
                        >
                          <span>{shortAddr(evt.txHash)}</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ) : (
                        <span title={evt.txHash} className="tabular font-mono">
                          {shortAddr(evt.txHash)}
                        </span>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>

            {/* Chân bảng & phân trang 25/lần */}
            <div className="px-4 py-3 border-t border-[var(--line)] bg-[var(--panel)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <span className="text-[var(--muted)]">
                {t(
                  events.length === 1
                    ? 'explore.activityShowingCount_one'
                    : 'explore.activityShowingCount_other',
                  { count: events.length },
                )}
              </span>

              {hasMore && (
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="btn-secondary w-full sm:w-auto min-h-[40px] sm:min-h-[36px]"
                >
                  {loadingMore ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>{t('explore.activityLoadingMore')}</span>
                    </>
                  ) : (
                    <span>{t('explore.activityLoadMore')}</span>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
