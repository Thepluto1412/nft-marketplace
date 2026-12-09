import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, CreditCard, Loader2, PackageCheck, RefreshCw, ShoppingBag } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import { categoryInfo, parseCategoryParam } from '../lib/categories'
import { copyText } from '../lib/clipboard'
import { formatVnd } from '../lib/fiatApi'
import {
  drawEventTicketSvg,
  drawGameItemSvg,
  drawMusicCoverSvg,
  svgToDataUri,
} from '../lib/templateArt'
import {
  SHOP_ORDER_BADGE,
  SHOP_PROVIDER_LABELS,
  cancelVndShopOrder,
  createVndShopOrder,
  fetchMyVndOrders,
  fetchVndShopItems,
  simulateVndShopOrder,
  type VndItemArt,
  type VndShopItem,
  type VndShopMethods,
  type VndShopOrder,
  type VndShopProvider,
} from '../lib/shopApi'
import GenerativeArt from '../components/GenerativeArt'
import ModalDialog from '../components/ModalDialog'

const FILTER_CATEGORIES = [
  { id: '', label: 'Tất cả' },
  { id: 'nghe-thuat-sinh', label: 'Nghệ thuật sinh' },
  { id: 'am-nhac', label: 'Âm nhạc' },
  { id: 'game', label: 'Vật phẩm game' },
  { id: 've-su-kien', label: 'Vé sự kiện' },
  { id: 'suu-tam', label: 'Sưu tầm' },
]

function ShopArtwork({ art, alt }: { art: VndItemArt; alt: string }) {
  const dataUri = useMemo(() => {
    if (art.kind === 'motif') return null
    if (art.kind === 'game') return svgToDataUri(drawGameItemSvg(art))
    if (art.kind === 'ticket') return svgToDataUri(drawEventTicketSvg(art))
    return svgToDataUri(drawMusicCoverSvg(art))
  }, [art])

  if (art.kind === 'motif') {
    return (
      <GenerativeArt
        pattern={art.motifId}
        tokenId={art.seed}
        className="w-full h-full aspect-square"
      />
    )
  }

  return (
    <img
      src={dataUri ?? ''}
      alt={alt}
      className="w-full h-full aspect-square object-cover block bg-[#14181D]"
    />
  )
}

export default function VndShop() {
  const { status: authStatus } = useAuth()
  const { config } = useRuntimeConfig()

  const [category, setCategory] = useState('')
  const [items, setItems] = useState<VndShopItem[]>([])
  const [methods, setMethods] = useState<VndShopMethods>({ demo: true, vnpay: false, momo: false })
  const [orders, setOrders] = useState<VndShopOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedItem, setSelectedItem] = useState<VndShopItem | null>(null)
  const [activeOrder, setActiveOrder] = useState<VndShopOrder | null>(null)
  const [busyAction, setBusyAction] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Cửa hàng VND — Atelier'
  }, [])

  const loadAll = useCallback(async () => {
    if (DATA_SOURCE_MODE !== 'api') {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const catalog = await fetchVndShopItems(category || undefined)
      setItems(catalog.items)
      setMethods(catalog.methods)
      if (authStatus === 'authenticated') {
        setOrders(await fetchMyVndOrders())
      } else {
        setOrders([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách vật phẩm VND.')
    } finally {
      setLoading(false)
    }
  }, [category, authStatus])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleCopyCode = async (id: string, code: string) => {
    await copyText(code)
    setCopiedId(id)
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr))
    }, 1800)
  }

  const handleCreateOrder = async (provider: VndShopProvider) => {
    if (!selectedItem || busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      const res = await createVndShopOrder(selectedItem.id, provider)
      if (res.payUrl) {
        window.location.assign(res.payUrl)
        return
      }
      setActiveOrder(res.order)
      setOrders((prev) => [res.order, ...prev.filter((o) => o.id !== res.order.id)])
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể tạo đơn hàng.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleSimulate = async (outcome: 'paid' | 'failed') => {
    if (!activeOrder || busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      const updated = await simulateVndShopOrder(activeOrder.id, outcome)
      setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      await loadAll()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể xử lý thanh toán thử.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleCancelOrder = async (orderId: string) => {
    if (busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      const updated = await cancelVndShopOrder(orderId)
      if (activeOrder?.id === orderId) setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể hủy đơn.')
    } finally {
      setBusyAction(false)
    }
  }

  if (DATA_SOURCE_MODE !== 'api' || config?.features.fiatSandbox === false) {
    return (
      <div className="max-w-4xl mx-auto w-full px-3 sm:px-5 py-10 text-left">
        <section className="panel-surface p-6 text-sm text-[var(--muted)]">
          Cửa hàng VND hiện đang tắt trên máy chủ.
        </section>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      <header className="border-b border-[var(--line)] pb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShoppingBag size={20} className="text-[var(--accent)]" aria-hidden="true" />
              <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">Cửa hàng VND</h1>
              <span className="badge badge-accent">Không cần Sepolia</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed max-w-2xl">
              Các ấn bản số dưới đây cho phép mua trực tiếp bằng <strong>VND</strong> chỉ với tài
              khoản đăng nhập (không cần MetaMask, không cần ETH Sepolia hay phí gas). Quyền sở hữu
              và mã chứng nhận <span className="font-mono">AT-VND-…</span> được lưu trực tiếp trên
              máy chủ; còn NFT trên chuỗi Sepolia nằm ở mục{' '}
              <Link to="/" className="text-[var(--accent)] hover:underline">
                Phòng tranh
              </Link>
              .
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="btn-secondary"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </div>

        <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed">
          Môi trường thử nghiệm của đồ án: không trừ tiền thật. Hỗ trợ thanh toán thử mô phỏng ngay
          lập tức{methods.vnpay || methods.momo ? ' cùng cổng sandbox đã cấu hình.' : '; nút VNPay / MoMo sandbox sẽ tự hiện thêm khi máy chủ khai báo khóa.'}
        </div>
      </header>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo danh mục">
        {FILTER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            aria-pressed={category === cat.id}
            onClick={() => setCategory(cat.id)}
            className={`px-3 py-1.5 rounded-[6px] text-xs transition-colors duration-180 cursor-pointer border ${
              category === cat.id
                ? 'bg-[var(--raised)] border-[var(--accent)] text-[var(--text)] font-medium'
                : 'bg-[var(--panel)] border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="panel-surface overflow-hidden">
              <div className="aspect-square skeleton-shimmer" />
              <div className="p-4 space-y-2">
                <div className="h-4 w-2/3 skeleton-shimmer rounded" />
                <div className="h-3 w-full skeleton-shimmer rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="panel-surface p-6 text-xs text-[var(--muted)]">
          Chưa có vật phẩm nào trong danh mục này.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const cat = categoryInfo(parseCategoryParam(item.category) ?? 'khac')
            const outOfStock = item.stock <= 0
            return (
              <article
                key={item.id}
                className="panel-surface overflow-hidden flex flex-col hover:border-[var(--edge)] transition-colors duration-180"
              >
                <div className="aspect-square bg-[#E7E3D8] overflow-hidden border-b border-[var(--line)]">
                  <ShopArtwork art={item.art} alt={item.name} />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="badge">{cat.label}</span>
                      <span className="tabular font-mono text-[var(--muted)]">
                        {outOfStock ? 'Hết hàng' : `Còn ${item.stock}`}
                      </span>
                    </div>
                    <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                      {item.name}
                    </h2>
                    {item.subtitle && <p className="text-[var(--muted)]">{item.subtitle}</p>}
                    <p className="text-[var(--muted)] leading-relaxed pt-0.5">{item.description}</p>
                  </div>

                  <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-[var(--muted)]">Giá cố định (VND)</div>
                      <div className="tabular font-mono font-bold text-base text-[var(--text)]">
                        {formatVnd(item.priceVnd)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => {
                        setSelectedItem(item)
                        setActiveOrder(null)
                        setModalError(null)
                      }}
                      className="btn-primary"
                    >
                      <CreditCard size={14} aria-hidden="true" />
                      <span>{outOfStock ? 'Hết hàng' : 'Mua bằng VND'}</span>
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {authStatus === 'authenticated' && (
        <section id="my-vnd-orders" className="panel-surface p-5 space-y-4">
          <div className="flex items-center gap-2">
            <PackageCheck size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Vật phẩm &amp; đơn hàng VND của tôi
            </h2>
          </div>

          {orders.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Bạn chưa mua vật phẩm VND nào. Chọn một vật phẩm ở trên để thử ngay.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {orders.map((order) => {
                const badge = SHOP_ORDER_BADGE[order.status]
                return (
                  <div
                    key={order.id}
                    className="p-3.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">{order.itemName}</span>
                        <span className={badge.className}>{badge.label}</span>
                      </div>
                      <p className="text-[var(--muted)]">
                        Mã đơn <span className="font-mono text-[var(--text)]">{order.id}</span> ·{' '}
                        {SHOP_PROVIDER_LABELS[order.provider]} ·{' '}
                        <span className="tabular font-mono text-[var(--text)]">
                          {formatVnd(order.amountVnd)}
                        </span>
                      </p>
                      {order.claimCode && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="text-[var(--muted)]">Mã sở hữu:</span>
                          <code className="px-2 py-0.5 rounded bg-[var(--panel)] border border-[var(--up-border)] text-[var(--up)] font-mono font-semibold">
                            {order.claimCode}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(order.id, order.claimCode!)}
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                          >
                            {copiedId === order.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === order.id ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      )}
                      {order.statusNote && <p className="text-[var(--muted)]">{order.statusNote}</p>}
                    </div>

                    {order.status === 'pending' && order.provider === 'demo' && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItem(items.find((x) => x.id === order.itemId) ?? null)
                            setActiveOrder(order)
                            setModalError(null)
                          }}
                          className="btn-primary py-1.5 px-3 min-h-[34px] text-xs"
                        >
                          Tiếp tục thanh toán
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleCancelOrder(order.id)}
                          className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
                        >
                          Hủy
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      <ModalDialog
        open={Boolean(selectedItem || activeOrder)}
        onClose={() => {
          if (!busyAction) {
            setSelectedItem(null)
            setActiveOrder(null)
            setModalError(null)
          }
        }}
        disableClose={busyAction}
        title={
          activeOrder
            ? `Đơn hàng ${activeOrder.id}`
            : selectedItem
              ? `Mua ${selectedItem.name}`
              : 'Thanh toán VND'
        }
      >
        <div className="space-y-4 text-xs">
          {modalError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}

          {authStatus !== 'authenticated' ? (
            <div className="space-y-3">
              <p className="text-[var(--muted)] leading-relaxed">
                Hãy đăng nhập bằng tài khoản bất kỳ (mật khẩu, ví hoặc Google/GitHub) để mua bằng
                VND và lưu mã sở hữu trong tài khoản. Không cần kết nối MetaMask hay ETH Sepolia.
              </p>
              <Link to="/login?next=/shop" className="btn-primary w-full justify-center">
                Đi tới trang đăng nhập
              </Link>
            </div>
          ) : activeOrder ? (
            <div className="space-y-3">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text)]">{activeOrder.itemName}</span>
                  <span className={SHOP_ORDER_BADGE[activeOrder.status].className}>
                    {SHOP_ORDER_BADGE[activeOrder.status].label}
                  </span>
                </div>
                <p className="text-[var(--muted)]">
                  Số tiền:{' '}
                  <strong className="tabular font-mono text-[var(--text)]">
                    {formatVnd(activeOrder.amountVnd)}
                  </strong>
                </p>
                {activeOrder.statusNote && (
                  <p className="text-[var(--muted)] leading-relaxed">{activeOrder.statusNote}</p>
                )}
              </div>

              {activeOrder.status === 'pending' && activeOrder.provider === 'demo' && (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
                    Bước thanh toán <strong>mô phỏng (0 ₫ thật)</strong>. Chọn kết quả bên dưới để
                    kiểm tra trừ tồn kho và cấp mã sở hữu:
                  </div>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleSimulate('paid')}
                    className="btn-primary w-full"
                  >
                    {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                    <span>Giả lập thanh toán thành công</span>
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleSimulate('failed')}
                      className="btn-danger flex-1"
                    >
                      Giả lập thất bại
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleCancelOrder(activeOrder.id)}
                      className="btn-secondary flex-1"
                    >
                      Hủy đơn
                    </button>
                  </div>
                </div>
              )}

              {activeOrder.status === 'completed' && activeOrder.claimCode && (
                <div className="p-3.5 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] space-y-2 text-center">
                  <p className="text-[var(--up)] font-medium">Mua thành công! Mã sở hữu của bạn:</p>
                  <p className="font-mono text-base font-bold tracking-wider text-[var(--text)]">
                    {activeOrder.claimCode}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(activeOrder.id, activeOrder.claimCode!)}
                    className="btn-secondary"
                  >
                    {copiedId === activeOrder.id ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedId === activeOrder.id ? 'Đã sao chép' : 'Sao chép mã'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : selectedItem ? (
            <div className="space-y-3">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
                <p className="text-[var(--muted)]">{selectedItem.subtitle}</p>
                <p className="text-[var(--muted)]">
                  Giá thanh toán:{' '}
                  <strong className="tabular font-mono text-sm text-[var(--text)]">
                    {formatVnd(selectedItem.priceVnd)}
                  </strong>{' '}
                  · Còn {selectedItem.stock} bản
                </p>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                Đây là <strong>ấn bản số ngoài chuỗi</strong> (không phát sinh giao dịch Sepolia).
                Chọn phương thức thanh toán VND:
              </p>
              <div className="space-y-2">
                {methods.vnpay && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('vnpay')}
                    className="btn-primary w-full"
                  >
                    {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                    <span>Thanh toán qua VNPay (sandbox)</span>
                  </button>
                )}
                {methods.momo && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('momo')}
                    className="btn-primary w-full"
                  >
                    {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                    <span>Thanh toán qua MoMo (sandbox)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateOrder('demo')}
                  className={methods.vnpay || methods.momo ? 'btn-secondary w-full' : 'btn-primary w-full'}
                >
                  {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>Thanh toán thử (mô phỏng — 0 ₫ thật)</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  )
}
