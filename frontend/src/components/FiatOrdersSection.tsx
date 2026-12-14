import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CreditCard, Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { formatEth, shortAddr } from '../lib/format'
import {
  FIAT_PROVIDER_LABELS,
  FIAT_STATUS_BADGE,
  cancelMyFiatOrder,
  formatVnd,
  listMyFiatOrders,
  type FiatOrder,
} from '../lib/fiatApi'

export default function FiatOrdersSection() {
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
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách đơn thanh toán VND.')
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
      setError(err instanceof Error ? err.message : 'Không thể hủy đơn.')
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
            Đơn thanh toán VND thử nghiệm
          </h2>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>Làm mới</span>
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
        <p className="text-xs text-[var(--muted)]">Bạn chưa tạo đơn thanh toán VND thử nghiệm nào.</p>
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
                  <span className={badge.className}>{badge.label}</span>
                </div>
                <p className="text-[var(--muted)]">
                  {FIAT_PROVIDER_LABELS[order.provider]} ·{' '}
                  <span className="tabular font-mono text-[var(--text)]">
                    {formatVnd(order.amountVnd)}
                  </span>{' '}
                  ({formatEth(BigInt(order.priceWei))} ETH) · Ví nhận:{' '}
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
                      <span>Hủy đơn</span>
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
