import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, CheckCircle2, Landmark, Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatVnd } from '../lib/fiatApi'
import {
  SHOP_ORDER_BADGE,
  SHOP_PROVIDER_LABELS,
  adminConfirmShopOrderPaid,
  adminListShopOrders,
  adminMarkShopOrderRefunded,
  type AdminShopOrder,
  type SepayStatusSummary,
} from '../lib/shopApi'
import { userRefLabel } from '../lib/supportApi'
import ModalDialog from '../components/ModalDialog'
import Pagination, { usePageParam } from '../components/Pagination'

const PAGE_LIMIT = 20

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'pending', label: 'Chờ thanh toán' },
  { value: 'completed', label: 'Đã sở hữu' },
  { value: 'refund_required', label: 'Cần hoàn tiền' },
  { value: 'refunded', label: 'Đã hoàn tiền' },
  { value: 'cancelled', label: 'Đã hủy' },
  { value: 'failed', label: 'Thất bại' },
  { value: 'paid_processing', label: 'Đang xử lý' },
]

const PROVIDER_OPTIONS = [
  { value: '', label: 'Tất cả cổng' },
  { value: 'bank_transfer', label: 'Chuyển khoản (VietQR)' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'sepolia_eth', label: 'ETH Sepolia' },
  { value: 'vnpay', label: 'VNPay (sandbox)' },
  { value: 'momo', label: 'MoMo (sandbox)' },
]

const SEPAY_OUTCOME_LABELS: Record<string, string> = {
  ok: 'khớp đơn',
  already_processed: 'trùng giao dịch',
  unmatched: 'không khớp đơn',
  amount_mismatch: 'lệch số tiền',
  ignored: 'bỏ qua (tiền ra)',
  invalid_payload: 'dữ liệu không hợp lệ',
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const dt = new Date(iso)
  return Number.isFinite(dt.getTime()) ? dt.toLocaleString('vi-VN') : iso
}

export default function AdminShopOrders() {
  const { status: authStatus, user } = useAuth()
  const [statusFilter, setStatusFilter] = useState('')
  const [providerFilter, setProviderFilter] = useState('')
  const [items, setItems] = useState<AdminShopOrder[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [sepay, setSepay] = useState<SepayStatusSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [confirmTarget, setConfirmTarget] = useState<AdminShopOrder | null>(null)
  const [confirmSuffix, setConfirmSuffix] = useState('')
  const [confirmNote, setConfirmNote] = useState('')

  const [refundTarget, setRefundTarget] = useState<AdminShopOrder | null>(null)
  const [refundNote, setRefundNote] = useState('')

  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const listTopRef = useRef<HTMLDivElement>(null)
  const reqRef = useRef(0)
  // Chưa tải xong lần đầu thì chưa biết tổng số trang: không kẹp để giữ ?page= khi F5 hay mở liên kết
  const [page, setPage] = usePageParam(loaded ? totalPages : undefined, {
    scrollTargetRef: listTopRef,
  })

  const canAdmin = authStatus === 'authenticated' && Boolean(user?.isAdmin)

  useEffect(() => {
    document.title = 'Đơn Cửa hàng VND — Atalier'
  }, [])

  const load = useCallback(async () => {
    if (!canAdmin) return
    const reqId = ++reqRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await adminListShopOrders({
        status: statusFilter || undefined,
        provider: providerFilter || undefined,
        page,
        limit: PAGE_LIMIT,
      })
      if (reqId !== reqRef.current) return
      setItems(res.items)
      setTotal(res.total)
      setTotalPages(Math.max(1, res.totalPages))
      setLoaded(true)
      setSepay(res.sepay)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách đơn Cửa hàng VND.')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [canAdmin, statusFilter, providerFilter, page])

  useEffect(() => {
    void load()
  }, [load])

  if (authStatus === 'anonymous') {
    return <Navigate to="/login?next=/admin/shop-orders" replace />
  }

  const expectedSuffix = confirmTarget ? confirmTarget.id.slice(-6).toUpperCase() : ''
  const suffixMatched =
    expectedSuffix.length === 6 && confirmSuffix.trim().toUpperCase() === expectedSuffix
  const normalizedConfirmNote = confirmNote.replace(/[\r\n]+/g, ' ').trim()
  const canSubmitConfirm =
    suffixMatched &&
    normalizedConfirmNote.length >= 3 &&
    normalizedConfirmNote.length <= 200 &&
    !modalBusy

  const normalizedRefundNote = refundNote.replace(/[\r\n]+/g, ' ').trim()
  const canSubmitRefund =
    normalizedRefundNote.length >= 3 && normalizedRefundNote.length <= 200 && !modalBusy

  const handleConfirmPaid = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirmTarget || !canSubmitConfirm) return
    setModalBusy(true)
    setModalError(null)
    try {
      const updated = await adminConfirmShopOrderPaid(confirmTarget.id, normalizedConfirmNote)
      setNotice(
        updated.status === 'completed'
          ? `Đã xác nhận nhận tiền và cấp mã sở hữu cho đơn ${updated.id}.`
          : `Đơn ${updated.id} đã chuyển sang trạng thái Cần hoàn tiền (hết hàng hoặc ngừng bán).`,
      )
      setConfirmTarget(null)
      setConfirmSuffix('')
      setConfirmNote('')
      await load()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể xác nhận thanh toán.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleConfirmRefund = async (e: FormEvent) => {
    e.preventDefault()
    if (!refundTarget || !canSubmitRefund) return
    setModalBusy(true)
    setModalError(null)
    try {
      await adminMarkShopOrderRefunded(refundTarget.id, normalizedRefundNote)
      setNotice(`Đã đánh dấu hoàn tiền cho đơn ${refundTarget.id}.`)
      setRefundTarget(null)
      setRefundNote('')
      await load()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể đánh dấu hoàn tiền.')
    } finally {
      setModalBusy(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto w-full px-3 sm:px-5 py-8 space-y-6 text-left">
      <Link
        to="/admin"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>Quản trị</span>
      </Link>

      <header className="border-b border-[var(--line)] pb-4 space-y-1.5">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          Đơn Cửa hàng VND
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Theo dõi đơn mua vật phẩm số ngoài chuỗi, đối soát chuyển khoản VietQR/SePay thủ công khi
          đã kiểm tra sao kê ngân hàng và đánh dấu hoàn tiền. Mọi thao tác được ghi vào nhật ký
          quản trị.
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
          {/* Ô thông tin SePay */}
          <section className="panel-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Landmark size={16} className="text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                {sepay?.lastSeenAt ? (
                  <p className="text-[var(--text)] flex items-center gap-1.5 flex-wrap">
                    <CheckCircle2 size={14} className="text-[var(--up)] shrink-0" aria-hidden="true" />
                    <span>
                      Lần cuối SePay gọi tới:{' '}
                      <span className="tabular font-mono font-medium">
                        {formatDateTime(sepay.lastSeenAt)}
                      </span>
                      {sepay.lastOutcome
                        ? ` (${SEPAY_OUTCOME_LABELS[sepay.lastOutcome] ?? sepay.lastOutcome})`
                        : ''}
                    </span>
                  </p>
                ) : (
                  <p className="text-[var(--warn)] flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                    <span>
                      Chưa từng nhận cuộc gọi nào từ SePay — kiểm tra cấu hình webhook trong tài
                      khoản SePay
                    </span>
                  </p>
                )}
                <p className="text-[var(--muted)]">
                  Số khoản chuyển không khớp đơn trong 30 ngày:{' '}
                  <span
                    className={`tabular font-mono font-semibold ${
                      (sepay?.unmatched30d ?? 0) > 0 ? 'text-[var(--warn)]' : 'text-[var(--text)]'
                    }`}
                  >
                    {sepay?.unmatched30d ?? 0}
                  </span>
                </p>
              </div>
            </div>
          </section>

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
            <div className="flex flex-wrap items-center gap-2">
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

              <select
                aria-label="Lọc theo cổng thanh toán"
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value)
                  setPage(1, { scroll: false, replace: true })
                }}
                className="h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
              >
                {PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void load()}
              className="btn-secondary"
            >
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
              Chưa có đơn Cửa hàng VND nào phù hợp bộ lọc.
            </div>
          ) : (
            <div className="panel-surface overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--muted)] bg-[var(--raised)]">
                    <th className="py-2.5 px-3 font-medium">Mã đơn</th>
                    <th className="py-2.5 px-3 font-medium">Món</th>
                    <th className="py-2.5 px-3 font-medium text-right">Số tiền</th>
                    <th className="py-2.5 px-3 font-medium">Cổng</th>
                    <th className="py-2.5 px-3 font-medium">Trạng thái</th>
                    <th className="py-2.5 px-3 font-medium">Thời điểm tạo</th>
                    <th className="py-2.5 px-3 font-medium">Thời điểm thanh toán</th>
                    <th className="py-2.5 px-3 font-medium">Ghi chú</th>
                    <th className="py-2.5 px-3 font-medium text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {items.map((item) => {
                    const badge = SHOP_ORDER_BADGE[item.status] ?? {
                      label: item.status,
                      className: 'badge',
                    }
                    const canConfirmPaid =
                      item.provider === 'bank_transfer' &&
                      (item.status === 'pending' || item.status === 'cancelled')
                    const canMarkRefunded =
                      item.status === 'refund_required' || item.status === 'cancelled'
                    return (
                      <tr key={item.id} className="align-top hover:bg-[var(--raised)]/60">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[var(--text)]">
                            {item.id}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5">
                            {userRefLabel(item.user)}
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[140px] text-[var(--text)]">
                          {item.itemName}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap tabular font-mono text-[var(--text)]">
                          <div>{formatVnd(item.amountVnd)}</div>
                          {item.currency === 'USD' && item.amountUsd && (
                            <div className="text-[11px] text-[var(--accent)]">
                              {item.amountUsd} USD
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[var(--muted)]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{SHOP_PROVIDER_LABELS[item.provider] ?? item.provider}</span>
                            {item.testMode && <span className="badge">Thử nghiệm</span>}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={badge.className}>{badge.label}</span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular font-mono text-[var(--muted)]">
                          {formatDateTime(item.createdAt)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular font-mono text-[var(--muted)]">
                          {formatDateTime(item.paidAt)}
                        </td>
                        <td className="py-3 px-3 min-w-[180px] max-w-[260px] text-[var(--muted)] space-y-1">
                          {item.statusNote && <p className="leading-relaxed">{item.statusNote}</p>}
                          {item.refundReason && (
                            <p className="text-[var(--down)] leading-relaxed">
                              Lý do hoàn: {item.refundReason}
                            </p>
                          )}
                          {item.providerCode === 'manual' && (
                            <span className="badge">Xác nhận tay</span>
                          )}
                          {item.paypalCaptureId && (
                            <p className="text-[11px] font-mono text-[var(--muted)]">
                              Capture: {item.paypalCaptureId}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-right">
                          <div className="flex flex-col items-end gap-1.5">
                            {canConfirmPaid && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmTarget(item)
                                  setConfirmSuffix('')
                                  setConfirmNote('')
                                  setModalError(null)
                                }}
                                className="btn-primary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                Xác nhận đã nhận tiền
                              </button>
                            )}
                            {canMarkRefunded && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefundTarget(item)
                                  setRefundNote('')
                                  setModalError(null)
                                }}
                                className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                Đánh dấu đã hoàn tiền
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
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

      {/* Hộp thoại xác nhận đã nhận tiền */}
      <ModalDialog
        open={Boolean(confirmTarget)}
        onClose={() => {
          if (!modalBusy) setConfirmTarget(null)
        }}
        disableClose={modalBusy}
        title={
          confirmTarget
            ? `Xác nhận đã nhận tiền đơn ${confirmTarget.id}`
            : 'Xác nhận đã nhận tiền'
        }
      >
        <form onSubmit={(e) => void handleConfirmPaid(e)} className="space-y-3 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Chỉ bấm xác nhận sau khi bạn đã tự đối chiếu sao kê ngân hàng thấy đúng số tiền{' '}
            <strong className="font-mono text-[var(--text)]">
              {confirmTarget ? formatVnd(confirmTarget.amountVnd) : ''}
            </strong>
            . Hệ thống sẽ trừ tồn kho, cấp mã sở hữu và gửi biên nhận cho người mua.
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
            <label htmlFor="shop-confirm-suffix" className="block font-medium text-[var(--text)]">
              Nhập lại 6 ký tự cuối của mã đơn:{' '}
              <code className="px-1.5 py-0.5 rounded bg-[var(--raised)] border border-[var(--line)] font-mono text-[var(--accent)]">
                {expectedSuffix}
              </code>
            </label>
            <input
              id="shop-confirm-suffix"
              type="text"
              maxLength={6}
              value={confirmSuffix}
              disabled={modalBusy}
              onChange={(e) => setConfirmSuffix(e.target.value)}
              placeholder={expectedSuffix}
              className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] font-mono text-xs text-[var(--text)] uppercase"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="shop-confirm-note" className="block font-medium text-[var(--text)]">
              Ghi chú đối soát (3 đến 200 ký tự, ví dụ mã giao dịch sao kê)
            </label>
            <textarea
              id="shop-confirm-note"
              rows={3}
              maxLength={200}
              value={confirmNote}
              disabled={modalBusy}
              onChange={(e) => setConfirmNote(e.target.value)}
              className="w-full p-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={modalBusy}
              onClick={() => setConfirmTarget(null)}
              className="btn-secondary flex-1"
            >
              Hủy
            </button>
            <button type="submit" disabled={!canSubmitConfirm} className="btn-primary flex-1">
              {modalBusy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              <span>Xác nhận đã nhận tiền</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Hộp thoại đánh dấu đã hoàn tiền */}
      <ModalDialog
        open={Boolean(refundTarget)}
        onClose={() => {
          if (!modalBusy) setRefundTarget(null)
        }}
        disableClose={modalBusy}
        title={refundTarget ? `Đánh dấu hoàn tiền đơn ${refundTarget.id}` : 'Đánh dấu hoàn tiền'}
      >
        <form onSubmit={(e) => void handleConfirmRefund(e)} className="space-y-3 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Ghi nhận bạn đã hoàn trả số tiền cho người mua và chuyển đơn sang trạng thái Đã hoàn
            tiền.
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
            <label htmlFor="shop-refund-note" className="block font-medium text-[var(--text)]">
              Ghi chú hoàn tiền (3 đến 200 ký tự)
            </label>
            <textarea
              id="shop-refund-note"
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
              <span>Xác nhận hoàn tiền</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  )
}
