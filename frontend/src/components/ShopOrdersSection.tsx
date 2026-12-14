import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { currentTranslate, useI18n, type TranslateFn } from '../i18n'
import { txLink } from '../chain/networks'
import { copyText } from '../lib/clipboard'
import { errorText } from '../lib/errorText'
import { formatEthExact, shortAddr } from '../lib/format'
import { localizeShopItemName } from '../lib/contentI18n'
import {
  SHOP_ORDER_BADGE,
  fetchMyVndOrders,
  type VndShopOrder,
  type VndShopOrderStatus,
  type VndShopProvider,
} from '../lib/shopApi'
import ShopArtwork from './ShopArtwork'
import Pagination from './Pagination'
import { scrollToPageTop } from '../hooks/usePageParam'

type FilterMode = 'all' | 'completed' | 'pending'
const ORDERS_PAGE_LIMIT = 10

function providerLabel(provider: VndShopProvider, t: TranslateFn): string {
  const map: Record<VndShopProvider, string> = {
    bank_transfer: t('shop.provider_bank_transfer'),
    vnpay: t('shop.provider_vnpay'),
    momo: t('shop.provider_momo'),
    paypal: t('shop.provider_paypal'),
    sepolia_eth: t('shop.provider_sepolia_eth'),
  }
  return map[provider] ?? provider
}

function orderStatusLabel(status: VndShopOrderStatus, t: TranslateFn): string {
  const map: Record<VndShopOrderStatus, string> = {
    pending: t('shop.status_pending'),
    paid_processing: t('shop.status_paid_processing'),
    completed: t('shop.status_completed'),
    refund_required: t('shop.status_refund_required'),
    refunded: t('shop.status_refunded'),
    failed: t('shop.status_failed'),
    cancelled: t('shop.status_cancelled'),
  }
  return map[status] ?? status
}

export default function ShopOrdersSection({
  defaultFilter = 'all',
  onCompletedCountChange,
}: {
  defaultFilter?: FilterMode
  onCompletedCountChange?: (count: number) => void
}) {
  const { t, lang, formatVnd } = useI18n()
  const { status: authStatus } = useAuth()
  const [orders, setOrders] = useState<VndShopOrder[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [counts, setCounts] = useState({ all: 0, completed: 0, pending: 0 })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterMode>(defaultFilter)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const reqRef = useRef(0)

  const enabled = authStatus === 'authenticated'

  const load = useCallback(async () => {
    if (!enabled) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await fetchMyVndOrders({
        page,
        limit: ORDERS_PAGE_LIMIT,
        status: filter === 'all' ? undefined : filter,
      })
      if (reqId !== reqRef.current) return
      // Tổng số giảm (ví dụ đơn chờ đã được thanh toán) khiến trang hiện tại vượt phạm vi: lùi về trang cuối
      const lastPage = Math.max(1, res.totalPages)
      if (page > lastPage) {
        setPage(lastPage)
        return
      }
      setOrders(res.items)
      setTotal(res.total)
      setTotalPages(lastPage)
      if (res.counts) {
        setCounts(res.counts)
        onCompletedCountChange?.(res.counts.completed)
      } else {
        onCompletedCountChange?.(res.items.filter((o) => o.status === 'completed').length)
      }
    } catch (err) {
      if (reqId !== reqRef.current) return
      setError(errorText(err, currentTranslate()))
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [enabled, page, filter, onCompletedCountChange])

  useEffect(() => {
    void load()
  }, [load])

  const completedCount = counts.completed
  const pendingCount = counts.pending
  const allCount = counts.all

  const handleCopyCode = async (id: string, code: string) => {
    const ok = await copyText(code)
    if (ok) {
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000)
    }
  }

  if (!enabled) return null

  return (
    <section ref={sectionRef} id="my-vnd-orders" className="panel-surface p-5 space-y-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PackageCheck size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              {t('shop.sectionHeading')}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">{t('shop.sectionSubtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="btn-secondary h-8 px-2.5 text-xs"
          >
            {loading ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            <span>{t('common.refresh')}</span>
          </button>
          <Link to="/shop" className="btn-secondary h-8 px-2.5 text-xs">
            <ShoppingBag size={13} aria-hidden="true" />
            <span>{t('shop.openVndShop')}</span>
          </Link>
        </div>
      </div>

      {allCount > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setFilter('all')
              setPage(1)
            }}
            className={`px-2.5 py-1 rounded-[6px] border cursor-pointer transition-colors ${
              filter === 'all'
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--raised)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t('shop.filterAllCount', { count: allCount })}
          </button>
          <button
            type="button"
            onClick={() => {
              setFilter('completed')
              setPage(1)
            }}
            className={`px-2.5 py-1 rounded-[6px] border cursor-pointer transition-colors ${
              filter === 'completed'
                ? 'bg-[var(--up-soft)] border-[var(--up-border)] text-[var(--up)]'
                : 'bg-[var(--raised)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t('shop.filterCompletedCount', { count: completedCount })}
          </button>
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilter('pending')
                setPage(1)
              }}
              className={`px-2.5 py-1 rounded-[6px] border cursor-pointer transition-colors ${
                filter === 'pending'
                  ? 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn)]'
                  : 'bg-[var(--raised)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {t('shop.filterPendingCount', { count: pendingCount })}
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
        >
          {error}
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div className="space-y-2.5">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-20 w-full skeleton-shimmer rounded-[6px]" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="p-4 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <p className="text-[var(--muted)]">
            {allCount === 0 ? t('shop.sectionEmptyNone') : t('shop.sectionEmptyFiltered')}
          </p>
          <Link to="/shop" className="btn-primary shrink-0 text-xs px-3 py-1.5">
            {t('shop.exploreVndShopBtn')}
          </Link>
        </div>
      ) : (
        <>
          <div className="space-y-3 text-xs">
            {orders.map((order) => {
              const badge = SHOP_ORDER_BADGE[order.status]
              const isPendingActionable =
                order.status === 'pending' &&
                (order.provider === 'bank_transfer' ||
                  order.provider === 'sepolia_eth' ||
                  order.provider === 'paypal')
              return (
                <div
                  key={order.id}
                  className="p-3.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-16 h-16 rounded-[6px] overflow-hidden border border-[var(--line)] shrink-0">
                      <ShopArtwork art={order.art} alt={localizeShopItemName(order.itemName, lang)} className="w-16 h-16" />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">{localizeShopItemName(order.itemName, lang)}</span>
                        <span className={badge.className}>
                          {orderStatusLabel(order.status, t)}
                        </span>
                        {order.testMode && <span className="badge">{t('common.testBadge')}</span>}
                      </div>

                      <p className="text-[var(--muted)]">
                        {t('shop.orderCodeLabel')}{' '}
                        <span className="font-mono text-[var(--text)]">{order.id}</span> ·{' '}
                        {providerLabel(order.provider, t)} ·{' '}
                        <span className="tabular font-mono text-[var(--text)]">
                          {order.provider === 'sepolia_eth' && order.expectedWei
                            ? `${formatEthExact(BigInt(order.expectedWei))} ETH (${formatVnd(order.amountVnd)})`
                            : order.currency === 'USD' && order.amountUsd
                              ? `${order.amountUsd} USD (${formatVnd(order.amountVnd)})`
                              : formatVnd(order.amountVnd)}
                        </span>
                      </p>

                      {order.txHash && (
                        <p className="text-[11px] text-[var(--muted)]">
                          {t('shop.sepoliaTxLabel')}{' '}
                          <a
                            href={txLink(order.txHash) ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[var(--accent)] hover:underline"
                          >
                            <span>{shortAddr(order.txHash)}</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        </p>
                      )}

                      {order.claimCode && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="text-[var(--muted)]">{t('shop.claimCodeLabel')}</span>
                          <code className="px-2 py-0.5 rounded bg-[var(--panel)] border border-[var(--up-border)] text-[var(--up)] font-mono font-semibold">
                            {order.claimCode}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(order.id, order.claimCode!)}
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            {copiedId === order.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>
                              {copiedId === order.id ? t('common.copiedShort') : t('common.copy')}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {isPendingActionable && (
                    <Link
                      to={`/shop?vndOrder=${order.id}#my-vnd-orders`}
                      className="btn-primary py-1.5 px-3 min-h-[34px] text-xs shrink-0"
                    >
                      {t('shop.continuePayment')}
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={total}
            pageSize={ORDERS_PAGE_LIMIT}
            onPageChange={(next) => {
              setPage(next)
              scrollToPageTop(sectionRef.current)
            }}
          />
        </>
      )}
    </section>
  )
}
