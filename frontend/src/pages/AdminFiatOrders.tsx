import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatEth, shortAddr } from '../lib/format'
import {
  FIAT_PROVIDER_LABELS,
  FIAT_STATUS_BADGE,
  adminListFiatOrders,
  adminMarkFiatRefunded,
  formatVnd,
  type AdminFiatOrder,
} from '../lib/fiatApi'
import { userRefLabel } from '../lib/supportApi'
import ModalDialog from '../components/ModalDialog'
import Pagination, { usePageParam } from '../components/Pagination'

const PAGE_LIMIT = 20

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'refund_required', label: 'Cần hoàn tiền' },
  { value: 'awaiting_settlement', label: 'Đã nhận tiền thử' },
  { value: 'pending', label: 'Chờ thanh toán' },
  { value: 'refunded', label: 'Đã hoàn tiền' },
  { value: 'failed', label: 'Thất bại' },
  { value: 'cancelled', label: 'Đã hủy' },
]

export default function AdminFiatOrders() {
  const { status: authStatus, user } = useAuth()
  const [statusFilter, setStatusFilter] = useState('')
  const [items, setItems] = useState<AdminFiatOrder[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const listTopRef = useRef<HTMLDivElement>(null)
  const reqRef = useRef(0)
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT))
  // Chưa tải xong lần đầu thì chưa biết tổng số trang: không kẹp để giữ ?page= khi F5 hay mở liên kết
  const [page, setPage] = usePageParam(loaded ? totalPages : undefined, {
    scrollTargetRef: listTopRef,
  })

  const [refundTarget, setRefundTarget] = useState<AdminFiatOrder | null>(null)
  const [refundNote, setRefundNote] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  useEffect(() => {
    document.title = 'Đơn thanh toán VND (thử nghiệm) — Atalier'
  }, [])

  const load = useCallback(async () => {
    if (!canAdmin) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await adminListFiatOrders({
        status: statusFilter || undefined,
        page,
        limit: PAGE_LIMIT,
      })
      if (reqId !== reqRef.current) return
      setItems(res.items)
      setTotal(res.total)
      setLoaded(true)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách đơn.')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [canAdmin, statusFilter, page])

  useEffect(() => {
    void load()
  }, [load])

  if (authStatus === 'anonymous') {
    return <Navigate to="/login?next=/admin/fiat-orders" replace />
  }

  const normalizedNote = refundNote.replace(/[\r\n]+/g, ' ').trim()
  const canSubmitRefund =
    normalizedNote.length >= 3 && normalizedNote.length <= 200 && !modalBusy

  const handleConfirmRefund = async (e: FormEvent) => {
    e.preventDefault()
    if (!refundTarget || !canSubmitRefund) return
    setModalBusy(true)
    setModalError(null)
    try {
      await adminMarkFiatRefunded(refundTarget.id, normalizedNote)
      setNotice(`Đã đánh dấu hoàn tiền thử nghiệm cho đơn ${refundTarget.id}.`)
      setRefundTarget(null)
      setRefundNote('')
      await load()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái hoàn tiền.')
    } finally {
      setModalBusy(false)
    }
  }

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>Quản trị</span>
      </Link>

      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Đơn thanh toán VND (sandbox)
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Theo dõi các đơn VNPay / MoMo thử nghiệm và xử lý hoàn tiền nếu NFT đã thay đổi trạng thái
          hoặc không còn niêm yết. Mọi thao tác đánh dấu hoàn tiền đều được ghi vào nhật ký quản trị.
        </p>
      </header>

      {authStatus === 'loading' ? (
        <div className="h-24 skeleton-shimmer rounded-[6px]" aria-busy="true" />
      ) : !user?.isAdmin ? (
        <section className="panel-surface p-5 text-sm text-[var(--muted)]">
          Trang này chỉ dành cho quản trị viên (đăng nhập bằng ví chủ hợp đồng Marketplace).
        </section>
      ) : (
        <div className="space-y-4">
          {notice && (
            <div
              role="status"
              className="p-3 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] text-xs text-[var(--up)]"
            >
              {notice}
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

          <div ref={listTopRef} className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Lọc theo trạng thái đơn"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1, { scroll: false, replace: true })
              }}
              className="h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button type="button" disabled={loading} onClick={() => void load()} className="btn-secondary">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              <span>Làm mới</span>
            </button>
          </div>

          {loading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-20 skeleton-shimmer rounded-[6px]" />
              <div className="h-20 skeleton-shimmer rounded-[6px]" />
            </div>
          ) : items.length === 0 ? (
            <div className="panel-surface p-5 text-xs text-[var(--muted)]">
              Chưa có đơn thanh toán VND thử nghiệm nào phù hợp bộ lọc.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {items.map((item) => {
                const badge = FIAT_STATUS_BADGE[item.status]
                const canRefund =
                  item.status === 'refund_required' || item.status === 'awaiting_settlement'
                return (
                  <article key={item.id} className="panel-surface p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[var(--text)]">{item.id}</span>
                        <span className="text-[var(--muted)]">·</span>
                        <Link to={`/item/${item.tokenId}`} className="text-[var(--accent)] hover:underline">
                          {item.lot}
                        </Link>
                        <span className={badge.className}>{badge.label}</span>
                      </div>
                      {canRefund && (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundTarget(item)
                            setRefundNote('')
                            setModalError(null)
                          }}
                          className="btn-danger py-1 px-3 min-h-[32px] text-xs"
                        >
                          Đánh dấu đã hoàn tiền
                        </button>
                      )}
                    </div>
                    <p className="text-[var(--muted)]">
                      {FIAT_PROVIDER_LABELS[item.provider]} ·{' '}
                      <span className="tabular font-mono text-[var(--text)]">
                        {formatVnd(item.amountVnd)}
                      </span>{' '}
                      ({formatEth(BigInt(item.priceWei))} ETH) · Tài khoản:{' '}
                      <span className="text-[var(--text)]">{userRefLabel(item.user)}</span> · Ví nhận:{' '}
                      <span className="tabular font-mono text-[var(--text)]">
                        {shortAddr(item.recipientAddress)}
                      </span>
                    </p>
                    {item.refundReason && (
                      <p className="text-[var(--down)]">Lý do cần hoàn: {item.refundReason}</p>
                    )}
                    {item.statusNote && <p className="text-[var(--muted)]">{item.statusNote}</p>}
                  </article>
                )
              })}
            </div>
          )}

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={total}
            pageSize={PAGE_LIMIT}
            onPageChange={(next) => setPage(next)}
          />
        </div>
      )}

      <ModalDialog
        open={Boolean(refundTarget)}
        onClose={() => {
          if (!modalBusy) setRefundTarget(null)
        }}
        disableClose={modalBusy}
        title={refundTarget ? `Đánh dấu hoàn tiền đơn ${refundTarget.id}` : 'Hoàn tiền đơn'}
      >
        <form onSubmit={(e) => void handleConfirmRefund(e)} className="space-y-3 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Thao tác này mở khóa giữ chỗ NFT (nếu còn) và ghi nhận đơn đã được hoàn tiền trên cổng
            thử nghiệm.
          </p>
          {modalError && (
            <div
              role="alert"
              className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}
          <div className="space-y-1">
            <label htmlFor="fiat-refund-note" className="block font-medium text-[var(--text)]">
              Ghi chú hoàn tiền (3 đến 200 ký tự)
            </label>
            <textarea
              id="fiat-refund-note"
              rows={3}
              maxLength={200}
              value={refundNote}
              disabled={modalBusy}
              onChange={(e) => setRefundNote(e.target.value)}
              className="w-full p-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={modalBusy}
              onClick={() => setRefundTarget(null)}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button type="submit" disabled={!canSubmitRefund} className="btn-danger flex-1">
              {modalBusy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              <span>Xác nhận</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  )
}
