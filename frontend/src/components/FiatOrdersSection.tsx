import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CreditCard, Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { currentTranslate, useI18n, type TranslateFn } from '../i18n'
import { errorText } from '../lib/errorText'
import { formatEth, shortAddr } from '../lib/format'
import {
  FIAT_STATUS_BADGE,
  cancelMyFiatOrder,
  listMyFiatOrders,
  type FiatOrder,
  type FiatOrderStatus,
  type FiatProvider,
} from '../lib/fiatApi'

function fiatProviderLabel(provider: FiatProvider, t: TranslateFn): string {
  const map: Record<FiatProvider, string> = {
    vnpay: t('account.fiatProvider_vnpay'),
    momo: t('account.fiatProvider_momo'),
    bank_transfer: t('account.fiatProvider_bank_transfer'),
  }
  return map[provider] ?? provider
}

function fiatStatusLabel(status: FiatOrderStatus, t: TranslateFn): string {
  const map: Record<FiatOrderStatus, string> = {
    pending: t('account.fiatStatus_pending'),
    paid_processing: t('account.fiatStatus_paid_processing'),
    awaiting_settlement: t('account.fiatStatus_awaiting_settlement'),
    refund_required: t('account.fiatStatus_refund_required'),
    refunded: t('account.fiatStatus_refunded'),
    completed: t('account.fiatStatus_completed'),
    failed: t('account.fiatStatus_failed'),
    cancelled: t('account.fiatStatus_cancelled'),
  }
  return map[status] ?? status
}

export default function FiatOrdersSection() {
  const { t, formatVnd } = useI18n()
  const { user } = useAuth()
  const { config } = useRuntimeConfig()
  const [orders, setOrders] = useState<FiatOrder[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null)

  const enabled = Boolean(user && config?.features.fiatSandbox !== false)
  // Chuyển khoản ngân hàng chỉ dùng cho Cửa hàng VND, không dùng cho đơn NFT.
  const hasGateway = Boolean(config?.fiatSandbox?.vnpay || config?.fiatSandbox?.momo)

  const load = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    try {
      setOrders(await listMyFiatOrders())
    } catch (err) {
      setError(errorText(err, currentTranslate(), 'account.fiatLoadFailed'))
    } finally {
      setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    void load()
  }, [load])

  if (!enabled || (!hasGateway && orders.length === 0 && !loading && !error)) return null

  const handleCancel = async (orderId: string) => {
    if (cancelBusyId) return
    setCancelBusyId(orderId)
    setError(null)
    try {
      const updated = await cancelMyFiatOrder(orderId)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)))
    } catch (err) {
      setError(errorText(err, t, 'account.fiatCancelFailed'))
    } finally {
      setCancelBusyId(null)
    }
  }

  return (
    <section id="fiat-orders" className="panel-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CreditCard size={18} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <h2 className="font-sans font-semibold text-base text-[var(--text)]">
            {t('account.fiatSectionHeading')}
          </h2>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
        >
          {error}
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div className="h-16 skeleton-shimmer rounded-[6px]" aria-busy="true" />
      ) : orders.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">{t('account.fiatOrdersEmpty')}</p>
      ) : (
        <div className="space-y-2.5 text-xs">
          {orders.map((order) => {
            const badge = FIAT_STATUS_BADGE[order.status]
            return (
              <div
                key={order.id}
                className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/item/${order.tokenId}`}
                      className="font-medium text-[var(--accent)] hover:underline"
                    >
                      {order.lot}
                    </Link>
                    <span className="font-mono text-[var(--muted)]">{order.id}</span>
                  </div>
                  <span className={badge.className}>{fiatStatusLabel(order.status, t)}</span>
                </div>
                <p className="text-[var(--muted)]">
                  {fiatProviderLabel(order.provider, t)} ·{' '}
                  <span className="tabular font-mono text-[var(--text)]">
                    {formatVnd(order.amountVnd)}
                  </span>{' '}
                  ({formatEth(BigInt(order.priceWei))} ETH) · {t('account.fiatRecipientLabel')}{' '}
                  <span className="tabular font-mono text-[var(--text)]">
                    {shortAddr(order.recipientAddress)}
                  </span>
                </p>
                {order.statusNote && (
                  <p className="text-[var(--muted)] leading-relaxed">{order.statusNote}</p>
                )}
                {order.status === 'pending' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={cancelBusyId !== null}
                      onClick={() => void handleCancel(order.id)}
                      className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                    >
                      {cancelBusyId === order.id ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : null}
                      <span>{t('account.fiatCancelOrderBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
