import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  PackageCheck,
  QrCode,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { decodeError } from '../chain/errors'
import { categoryInfo, parseCategoryParam } from '../lib/categories'
import { copyText } from '../lib/clipboard'
import { formatEthExact, shortAddr } from '../lib/format'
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
  getVndShopOrder,
  simulateVndShopOrder,
  verifyVndShopEthOrder,
  type VndItemArt,
  type VndShopItem,
  type VndShopMethods,
  type VndShopOrder,
  type VndShopProvider,
} from '../lib/shopApi'
import GenerativeArt from '../components/GenerativeArt'
import ModalDialog from '../components/ModalDialog'
import RealBankQrCard from '../components/RealBankQrCard'
import SimulatedQrCard from '../components/SimulatedQrCard'

const FILTER_CATEGORIES = [
  { id: '', label: 'Tất cả' },
  { id: 'nghe-thuat-sinh', label: 'Nghệ thuật sinh' },
  { id: 'am-nhac', label: 'Âm nhạc' },
  { id: 'game', label: 'Vật phẩm game' },
  { id: 've-su-kien', label: 'Vé sự kiện' },
  { id: 'suu-tam', label: 'Sưu tầm' },
]

function isSimulatedShopProvider(provider: VndShopProvider): boolean {
  return (
    provider === 'demo' ||
    provider === 'demo_vietqr' ||
    provider === 'demo_vnpay' ||
    provider === 'demo_momo'
  )
}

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
  const {
    signer,
    address: walletAddr,
    balanceWei,
    isWrongNetwork,
    connect,
    switchNetwork,
  } = useWallet()
  const { config } = useRuntimeConfig()
  const [searchParams, setSearchParams] = useSearchParams()

  const [category, setCategory] = useState('')
  const [items, setItems] = useState<VndShopItem[]>([])
  const [vndPerEth, setVndPerEth] = useState(80_000_000)
  const [methods, setMethods] = useState<VndShopMethods>({
    demo: true,
    vietqrDemo: true,
    bankTransfer: false,
    vnpay: false,
    momo: false,
    sepoliaEth: false,
  })
  const [orders, setOrders] = useState<VndShopOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedItem, setSelectedItem] = useState<VndShopItem | null>(null)
  const [activeOrder, setActiveOrder] = useState<VndShopOrder | null>(null)
  const [busyAction, setBusyAction] = useState(false)
  const [ethStepNote, setEthStepNote] = useState<string | null>(null)
  const [manualTxHash, setManualTxHash] = useState('')
  const [modalError, setModalError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const returnOrderId = searchParams.get('vndOrder')
  const returnResult = searchParams.get('fiatResult')
  const hasInjectedWallet = Boolean(getInjectedEthereum())

  useEffect(() => {
    document.title = 'Cửa hàng VND & Đa thanh toán — Atalier'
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
      if (catalog.vndPerEth) setVndPerEth(catalog.vndPerEth)
      setMethods(catalog.methods)
      if (authStatus === 'authenticated') {
        setOrders(await fetchMyVndOrders())
      } else {
        setOrders([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách vật phẩm.')
    } finally {
      setLoading(false)
    }
  }, [category, authStatus])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // Tự động kiểm tra trạng thái đơn chuyển khoản ngân hàng mỗi 5 giây khi đang mở hộp thoại.
  useEffect(() => {
    if (!activeOrder || activeOrder.provider !== 'bank_transfer' || activeOrder.status !== 'pending') {
      return
    }
    let cancelled = false
    const id = window.setInterval(() => {
      void getVndShopOrder(activeOrder.id)
        .then((latest) => {
          if (cancelled) return
          setActiveOrder(latest)
          setOrders((prev) => prev.map((o) => (o.id === latest.id ? latest : o)))
          if (latest.status !== 'pending') {
            void loadAll()
          }
        })
        .catch(() => {})
    }, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [activeOrder?.id, activeOrder?.provider, activeOrder?.status, loadAll])

  const handleRefreshBankOrder = async () => {
    if (!activeOrder || busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      const latest = await getVndShopOrder(activeOrder.id)
      setActiveOrder(latest)
      setOrders((prev) => prev.map((o) => (o.id === latest.id ? latest : o)))
      if (latest.status !== 'pending') {
        await loadAll()
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái đơn.')
    } finally {
      setBusyAction(false)
    }
  }

  const returnedOrder = useMemo(
    () => (returnOrderId ? orders.find((o) => o.id === returnOrderId) ?? null : null),
    [orders, returnOrderId],
  )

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
    setEthStepNote(null)
    setManualTxHash('')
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

  const handlePayWithEth = async () => {
    if (!activeOrder || !activeOrder.payToAddress || !activeOrder.expectedWei || busyAction) return
    if (!signer || isWrongNetwork) return

    const requiredWei = BigInt(activeOrder.expectedWei)
    if (balanceWei !== null && balanceWei < requiredWei) {
      setModalError('Số dư ETH Sepolia trong ví không đủ để thanh toán đơn này.')
      return
    }

    setModalError(null)
    setBusyAction(true)
    try {
      setEthStepNote('Đang mở MetaMask để bạn xác nhận chuyển ETH Sepolia...')
      const tx = await signer.sendTransaction({
        to: activeOrder.payToAddress,
        value: requiredWei,
      })
      setManualTxHash(tx.hash)
      setEthStepNote('Đã gửi giao dịch lên Sepolia. Đang chờ 1 khối xác nhận...')
      const receipt = await tx.wait(1)
      if (!receipt || receipt.status !== 1) {
        setModalError('Giao dịch Sepolia đã bị hoàn tác (revert).')
        setEthStepNote(null)
        return
      }
      setEthStepNote('Đang xác thực giao dịch trên máy chủ và cấp mã sở hữu...')
      const updated = await verifyVndShopEthOrder(activeOrder.id, tx.hash)
      setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      setEthStepNote(null)
      await loadAll()
    } catch (err) {
      setModalError(decodeError(err).message)
      setEthStepNote(null)
    } finally {
      setBusyAction(false)
    }
  }

  const handleVerifyEthHash = async () => {
    if (!activeOrder || !manualTxHash.trim() || busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      setEthStepNote('Đang kiểm tra mã giao dịch trên mạng Sepolia...')
      const updated = await verifyVndShopEthOrder(activeOrder.id, manualTxHash.trim())
      setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      setEthStepNote(null)
      await loadAll()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Chưa xác nhận được giao dịch.')
      setEthStepNote(null)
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
            <div className="flex flex-wrap items-center gap-2">
              <ShoppingBag size={20} className="text-[var(--accent)]" aria-hidden="true" />
              <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
                Cửa hàng VND &amp; Đa thanh toán
              </h1>
              <span className="badge badge-accent">Không bắt buộc ví</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed max-w-2xl">
              Các ấn bản số ngoài chuỗi dưới đây cho phép mua bằng <strong>nhiều phương thức</strong>{' '}
              (VNPay, Ví MoMo, Chuyển khoản VietQR mô phỏng, hoặc trả bằng ETH Sepolia qua
              MetaMask). Tài khoản mật khẩu/Google/GitHub mua được ngay không cần ví hay KYC. Còn
              NFT trên chuỗi Sepolia nằm ở mục{' '}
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
          {methods.bankTransfer
            ? 'Chuyển khoản ngân hàng VietQR đang bật chế độ NHẬN TIỀN THẬT qua SePay — kiểm tra kỹ số tiền và nội dung trước khi chuyển. '
            : 'Chế độ mô phỏng / thử nghiệm (0 ₫ thật). '}
          {methods.vnpay || methods.momo
            ? 'Cổng sandbox đã cấu hình khóa.'
            : 'VNPay / MoMo sẽ tự chuyển sang sandbox thật khi cấu hình khóa.'}{' '}
          Tỷ giá quy đổi ETH Sepolia: {vndPerEth.toLocaleString('vi-VN')} ₫ / ETH.
        </div>

        {(returnResult || returnOrderId) && (
          <div
            role={returnResult === 'invalid' || returnResult === 'failed' ? 'alert' : 'status'}
            className={`p-3.5 rounded-[6px] border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              returnResult === 'invalid' || returnResult === 'failed'
                ? 'bg-[var(--down-soft)] border-[var(--down-border)] text-[var(--down)]'
                : 'bg-[var(--up-soft)] border-[var(--up-border)] text-[var(--up)]'
            }`}
          >
            <div className="space-y-1">
              <p className="font-medium">
                {returnResult === 'invalid'
                  ? 'Chữ ký phản hồi từ cổng thanh toán không hợp lệ nên kết quả không được tin cậy.'
                  : returnResult === 'failed'
                    ? `Thanh toán thử nghiệm cho đơn ${returnOrderId ?? ''} chưa thành công hoặc đã hủy.`
                    : returnedOrder?.status === 'completed' && returnedOrder.claimCode
                      ? `Đơn ${returnedOrder.id} đã hoàn tất! Mã sở hữu: ${returnedOrder.claimCode}`
                      : `Đã quay về từ cổng thanh toán cho đơn ${returnOrderId ?? ''}. Bấm "Làm mới" nếu hệ thống đang đợi IPN xác nhận.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs shrink-0"
            >
              Đóng thông báo
            </button>
          </div>
        )}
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
                      <div className="tabular font-mono font-bold text-base text-[var(--text)]">
                        {formatVnd(item.priceVnd)}
                      </div>
                      <div className="tabular font-mono text-[11px] text-[var(--muted)]">
                        ≈ {formatEthExact(BigInt(item.priceWei))} ETH Sepolia
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => {
                        setSelectedItem(item)
                        setActiveOrder(null)
                        setModalError(null)
                        setEthStepNote(null)
                        setManualTxHash('')
                      }}
                      className="btn-primary"
                    >
                      <CreditCard size={14} aria-hidden="true" />
                      <span>{outOfStock ? 'Hết hàng' : 'Chọn thanh toán'}</span>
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
              Vật phẩm &amp; đơn hàng của tôi
            </h2>
          </div>

          {orders.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Bạn chưa mua vật phẩm nào. Chọn một vật phẩm ở trên để thử đa phương thức thanh toán.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {orders.map((order) => {
                const badge = SHOP_ORDER_BADGE[order.status]
                const canContinue =
                  order.status === 'pending' &&
                  (isSimulatedShopProvider(order.provider) ||
                    order.provider === 'sepolia_eth' ||
                    order.provider === 'bank_transfer')
                return (
                  <div
                    key={order.id}
                    className={`p-3.5 rounded-[6px] bg-[var(--raised)] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      returnOrderId === order.id ? 'border-[var(--accent)]' : 'border-[var(--line)]'
                    }`}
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
                          {order.provider === 'sepolia_eth' && order.expectedWei
                            ? `${formatEthExact(BigInt(order.expectedWei))} ETH (${formatVnd(order.amountVnd)})`
                            : formatVnd(order.amountVnd)}
                        </span>
                      </p>
                      {order.txHash && (
                        <p className="text-[11px] text-[var(--muted)]">
                          Giao dịch Sepolia:{' '}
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
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="text-[var(--muted)]">Mã sở hữu:</span>
                          <code className="px-2 py-0.5 rounded bg-[var(--panel)] border border-[var(--up-border)] text-[var(--up)] font-mono font-semibold">
                            {order.claimCode}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(order.id, order.claimCode!)}
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            {copiedId === order.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === order.id ? 'Đã chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      )}
                      {order.statusNote && <p className="text-[var(--muted)]">{order.statusNote}</p>}
                    </div>

                    {canContinue && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItem(items.find((x) => x.id === order.itemId) ?? null)
                            setActiveOrder(order)
                            setModalError(null)
                            setEthStepNote(null)
                            setManualTxHash('')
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
            setEthStepNote(null)
            setManualTxHash('')
          }
        }}
        disableClose={busyAction}
        title={
          activeOrder
            ? `Đơn hàng ${activeOrder.id}`
            : selectedItem
              ? `Mua ${selectedItem.name}`
              : 'Thanh toán đa phương thức'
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
                Hãy đăng nhập bằng tài khoản bất kỳ (mật khẩu, ví hoặc Google/GitHub) để mua và lưu
                mã sở hữu trong tài khoản.
              </p>
              <Link to="/login?next=/shop" className="btn-primary w-full justify-center">
                Đi tới trang đăng nhập
              </Link>
            </div>
          ) : activeOrder ? (
            <div className="space-y-3">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text)]">
                    {activeOrder.itemName} · {SHOP_PROVIDER_LABELS[activeOrder.provider]}
                  </span>
                  <span className={SHOP_ORDER_BADGE[activeOrder.status].className}>
                    {SHOP_ORDER_BADGE[activeOrder.status].label}
                  </span>
                </div>
                <p className="text-[var(--muted)]">
                  Số tiền:{' '}
                  <strong className="tabular font-mono text-[var(--text)]">
                    {activeOrder.provider === 'sepolia_eth' && activeOrder.expectedWei
                      ? `${formatEthExact(BigInt(activeOrder.expectedWei))} ETH (${formatVnd(activeOrder.amountVnd)})`
                      : formatVnd(activeOrder.amountVnd)}
                  </strong>
                </p>
                {activeOrder.statusNote && (
                  <p className="text-[var(--muted)] leading-relaxed">{activeOrder.statusNote}</p>
                )}
              </div>

              {activeOrder.status === 'pending' &&
                activeOrder.provider === 'bank_transfer' &&
                activeOrder.bankTransfer && (
                  <div className="space-y-3">
                    <RealBankQrCard
                      amountVnd={activeOrder.amountVnd}
                      bankTransfer={activeOrder.bankTransfer}
                      expiresAt={activeOrder.expiresAt}
                      checking={busyAction}
                      onRefresh={() => void handleRefreshBankOrder()}
                    />
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleCancelOrder(activeOrder.id)}
                      className="btn-secondary w-full"
                    >
                      Hủy đơn
                    </button>
                  </div>
                )}

              {activeOrder.status === 'pending' && isSimulatedShopProvider(activeOrder.provider) && (
                <div className="space-y-3">
                  {activeOrder.provider === 'demo_vietqr' ? (
                    <SimulatedQrCard
                      orderId={activeOrder.id}
                      amountVnd={activeOrder.amountVnd}
                      channelLabel="Chuyển khoản VietQR (mô phỏng 0 ₫)"
                    />
                  ) : (
                    <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] leading-relaxed">
                      <strong>{SHOP_PROVIDER_LABELS[activeOrder.provider]}</strong> (0 ₫ thật). Chọn
                      kết quả bên dưới để kiểm tra trừ tồn kho và cấp mã sở hữu:
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleSimulate('paid')}
                    className="btn-primary w-full"
                  >
                    {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                    <span>
                      {activeOrder.provider === 'demo_vietqr'
                        ? 'Tôi đã quét / chuyển khoản (mô phỏng)'
                        : 'Giả lập thanh toán thành công'}
                    </span>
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

              {activeOrder.status === 'pending' && activeOrder.provider === 'sepolia_eth' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1 text-[var(--muted)]">
                    <p>
                      Ví nhận (chủ sàn Sepolia):{' '}
                      <code className="font-mono text-[var(--text)]">
                        {activeOrder.payToAddress ? shortAddr(activeOrder.payToAddress) : '—'}
                      </code>
                    </p>
                    <p>
                      Cần chuyển:{' '}
                      <strong className="tabular font-mono text-[var(--text)]">
                        {activeOrder.expectedWei
                          ? `${formatEthExact(BigInt(activeOrder.expectedWei))} ETH`
                          : '—'}
                      </strong>{' '}
                      (mạng {ACTIVE_NETWORK.name})
                    </p>
                  </div>

                  {ethStepNote && (
                    <div className="p-2.5 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent)] text-[var(--text)] flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin shrink-0 text-[var(--accent)]" />
                      <span>{ethStepNote}</span>
                    </div>
                  )}

                  {!hasInjectedWallet ? (
                    <p className="text-[var(--down)]">
                      Chưa phát hiện ví MetaMask trong trình duyệt. Bạn vẫn có thể chuyển ETH từ ví
                      khác rồi dán mã giao dịch (0x…) vào ô dưới để xác nhận.
                    </p>
                  ) : !walletAddr ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void connect()}
                      className="btn-primary w-full"
                    >
                      <Wallet size={14} aria-hidden="true" />
                      <span>Kết nối MetaMask để thanh toán ETH</span>
                    </button>
                  ) : isWrongNetwork ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void switchNetwork()}
                      className="btn-primary w-full"
                    >
                      <span>Chuyển MetaMask sang mạng {ACTIVE_NETWORK.name}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handlePayWithEth()}
                      className="btn-primary w-full"
                    >
                      {busyAction ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Wallet size={14} />
                      )}
                      <span>Gửi ETH Sepolia qua MetaMask</span>
                    </button>
                  )}

                  <div className="pt-2 border-t border-[var(--line)] space-y-2">
                    <label
                      htmlFor="shop-manual-tx"
                      className="block text-[11px] text-[var(--muted)]"
                    >
                      Đã chuyển ETH trước đó? Dán mã giao dịch (Tx Hash) để đối soát:
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="shop-manual-tx"
                        type="text"
                        placeholder="0x..."
                        value={manualTxHash}
                        disabled={busyAction}
                        onChange={(e) => setManualTxHash(e.target.value)}
                        className="flex-1 h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] font-mono text-xs text-[var(--text)]"
                      />
                      <button
                        type="button"
                        disabled={busyAction || !/^0x[0-9a-fA-F]{64}$/.test(manualTxHash.trim())}
                        onClick={() => void handleVerifyEthHash()}
                        className="btn-secondary shrink-0"
                      >
                        Kiểm tra
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCancelOrder(activeOrder.id)}
                    className="btn-secondary w-full"
                  >
                    Hủy đơn này
                  </button>
                </div>
              )}

              {activeOrder.status === 'completed' && activeOrder.claimCode && (
                <div className="p-3.5 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] space-y-2 text-center">
                  <p className="text-[var(--up)] font-medium">Mua thành công! Mã sở hữu của bạn:</p>
                  <p className="font-mono text-base font-bold tracking-wider text-[var(--text)]">
                    {activeOrder.claimCode}
                  </p>
                  {activeOrder.txHash && txLink(activeOrder.txHash) && (
                    <a
                      href={txLink(activeOrder.txHash) ?? '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline"
                    >
                      <span>Xem giao dịch trên Sepolia Etherscan</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(activeOrder.id, activeOrder.claimCode!)}
                      className="btn-secondary"
                    >
                      {copiedId === activeOrder.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === activeOrder.id ? 'Đã sao chép' : 'Sao chép mã'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : selectedItem ? (
            <div className="space-y-3">
              <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
                <p className="text-[var(--muted)]">{selectedItem.subtitle}</p>
                <p className="text-[var(--muted)]">
                  Giá:{' '}
                  <strong className="tabular font-mono text-sm text-[var(--text)]">
                    {formatVnd(selectedItem.priceVnd)}
                  </strong>{' '}
                  · ≈ {formatEthExact(BigInt(selectedItem.priceWei))} ETH · Còn {selectedItem.stock}{' '}
                  bản
                </p>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                Đây là <strong>ấn bản số ngoài chuỗi</strong>. Chọn một trong các phương thức thanh
                toán bên dưới:
              </p>

              <div className="space-y-2">
                {methods.bankTransfer && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('bank_transfer')}
                    className="btn-primary w-full justify-between"
                  >
                    <span className="inline-flex items-center gap-2">
                      {busyAction ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <QrCode size={14} aria-hidden="true" />
                      )}
                      <span>Chuyển khoản ngân hàng (VietQR thật)</span>
                    </span>
                    <span className="font-mono text-[11px]">QR động</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateOrder(methods.vnpay ? 'vnpay' : 'demo_vnpay')}
                  className={
                    methods.bankTransfer
                      ? 'btn-secondary w-full justify-between'
                      : 'btn-primary w-full justify-between'
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    {busyAction ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Landmark size={14} aria-hidden="true" />
                    )}
                    <span>
                      {methods.vnpay
                        ? 'VNPay ATM / QR (cổng sandbox)'
                        : 'VNPay ATM / QR (mô phỏng 0 ₫)'}
                    </span>
                  </span>
                  <span className="font-mono text-[11px]">
                    {methods.vnpay ? 'Sandbox' : 'Mô phỏng'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateOrder(methods.momo ? 'momo' : 'demo_momo')}
                  className="btn-secondary w-full justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <Smartphone size={14} aria-hidden="true" />
                    <span>
                      {methods.momo ? 'Ví MoMo (cổng sandbox)' : 'Ví MoMo (mô phỏng 0 ₫)'}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    {methods.momo ? 'Sandbox' : 'Mô phỏng'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateOrder('demo_vietqr')}
                  className="btn-secondary w-full justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <QrCode size={14} aria-hidden="true" />
                    <span>Chuyển khoản VietQR (mã QR mô phỏng)</span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">0 ₫</span>
                </button>

                {methods.sepoliaEth && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('sepolia_eth')}
                    className="btn-secondary w-full justify-between"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Wallet size={14} aria-hidden="true" />
                      <span>Ví ETH Sepolia (MetaMask)</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      {formatEthExact(BigInt(selectedItem.priceWei))} ETH
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleCreateOrder('demo')}
                  className="btn-secondary w-full justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <CreditCard size={14} aria-hidden="true" />
                    <span>Thanh toán thử nhanh (mô phỏng)</span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">0 ₫</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  )
}
