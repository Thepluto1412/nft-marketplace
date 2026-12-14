import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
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
import { currentTranslate, useI18n, type TranslateFn } from '../i18n'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { decodeError } from '../chain/errors'
import { categoryInfo, parseCategoryParam } from '../lib/categories'
import { localizeShopItemName, localizeShopText } from '../lib/contentI18n'
import { copyText } from '../lib/clipboard'
import { errorText } from '../lib/errorText'
import { formatEthExact, shortAddr } from '../lib/format'
import {
  SHOP_ORDER_BADGE,
  cancelVndShopOrder,
  createVndShopOrder,
  fetchMyVndOrders,
  fetchVndShopItems,
  getVndShopOrder,
  retryPaypalCapture,
  verifyVndShopEthOrder,
  type VndShopItem,
  type VndShopMethods,
  type VndShopOrder,
  type VndShopOrderStatus,
  type VndShopPaypalInfo,
  type VndShopProvider,
} from '../lib/shopApi'
import ModalDialog from '../components/ModalDialog'
import RealBankQrCard from '../components/RealBankQrCard'
import ShopArtwork from '../components/ShopArtwork'
import Pagination from '../components/Pagination'
import { scrollToPageTop } from '../hooks/usePageParam'

const SHOP_ORDERS_PAGE_LIMIT = 10
const ALLOWED_PAYPAL_HOSTS = new Set(['www.sandbox.paypal.com', 'www.paypal.com'])

function isAllowedPaypalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return (
      parsed.protocol === 'https:' &&
      ALLOWED_PAYPAL_HOSTS.has(parsed.hostname.toLowerCase()) &&
      parsed.username === '' &&
      parsed.password === ''
    )
  } catch {
    return false
  }
}

function formatOrderAmount(order: VndShopOrder, fmtVnd: (n: number) => string): string {
  if (order.provider === 'sepolia_eth' && order.expectedWei) {
    return `${formatEthExact(BigInt(order.expectedWei))} ETH (${fmtVnd(order.amountVnd)})`
  }
  if (order.currency === 'USD' && order.amountUsd) {
    return `${order.amountUsd} USD (${fmtVnd(order.amountVnd)})`
  }
  return fmtVnd(order.amountVnd)
}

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

export default function VndShop() {
  const { lang, t, formatVnd } = useI18n()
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
  const [methods, setMethods] = useState<VndShopMethods>({
    bankTransfer: false,
    vnpay: false,
    momo: false,
    paypal: false,
    sepoliaEth: false,
  })
  const [paypalInfo, setPaypalInfo] = useState<VndShopPaypalInfo | null>(null)
  const [paypalBanner, setPaypalBanner] = useState<{
    kind: 'success' | 'cancelled' | 'pending' | 'declined' | 'error'
    orderId: string | null
  } | null>(null)
  const [paypalOpenOrderId, setPaypalOpenOrderId] = useState<string | null>(null)
  const [orders, setOrders] = useState<VndShopOrder[]>([])
  const [ordersPage, setOrdersPage] = useState(1)
  const [ordersTotal, setOrdersTotal] = useState(0)
  const [ordersTotalPages, setOrdersTotalPages] = useState(1)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState<string | null>(null)
  const ordersSectionRef = useRef<HTMLElement>(null)
  const catalogReqRef = useRef(0)
  const ordersReqRef = useRef(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedItem, setSelectedItem] = useState<VndShopItem | null>(null)
  const [activeOrder, setActiveOrder] = useState<VndShopOrder | null>(null)
  const [busyAction, setBusyAction] = useState(false)
  const [ethStepNote, setEthStepNote] = useState<string | null>(null)
  const [manualTxHash, setManualTxHash] = useState('')
  const [modalError, setModalError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [confirmCancelBankOrderId, setConfirmCancelBankOrderId] = useState<string | null>(null)

  const returnOrderId = searchParams.get('vndOrder')
  const returnResult = searchParams.get('fiatResult')
  const paypalReturnParam = searchParams.get('paypal')
  const hasInjectedWallet = Boolean(getInjectedEthereum())

  const filterCategories = useMemo(
    () => [
      { id: '', label: t('shop.filterAll') },
      { id: 'nghe-thuat-sinh', label: t('shop.filterGenArt') },
      { id: 'am-nhac', label: t('shop.filterMusic') },
      { id: 'game', label: t('shop.filterGame') },
      { id: 'suu-tam', label: t('shop.filterCollectibles') },
    ],
    [t],
  )

  useEffect(() => {
    document.title = t('shop.pageTitle')
  }, [t])

  // Danh mục vật phẩm (lưới): không phụ thuộc trang đơn hàng
  const loadCatalog = useCallback(async () => {
    if (DATA_SOURCE_MODE !== 'api') {
      setLoading(false)
      return
    }
    const reqId = ++catalogReqRef.current
    setLoading(true)
    setError(null)
    try {
      const catalog = await fetchVndShopItems(category || undefined)
      if (reqId !== catalogReqRef.current) return
      setItems(catalog.items)
      setMethods(catalog.methods)
      setPaypalInfo(catalog.paypal ?? null)
    } catch (err) {
      if (reqId !== catalogReqRef.current) return
      setError(errorText(err, currentTranslate()))
    } finally {
      if (reqId === catalogReqRef.current) setLoading(false)
    }
  }, [category])

  // Đơn hàng của tôi (phân trang phía máy chủ): đổi trang chỉ tải lại phần này
  const loadOrders = useCallback(async () => {
    if (DATA_SOURCE_MODE !== 'api') return
    const reqId = ++ordersReqRef.current
    if (authStatus !== 'authenticated') {
      setOrders([])
      setOrdersTotal(0)
      setOrdersTotalPages(1)
      setOrdersError(null)
      setOrdersLoading(false)
      return
    }
    setOrdersLoading(true)
    setOrdersError(null)
    try {
      const res = await fetchMyVndOrders({ page: ordersPage, limit: SHOP_ORDERS_PAGE_LIMIT })
      if (reqId !== ordersReqRef.current) return
      const lastPage = Math.max(1, res.totalPages)
      if (ordersPage > lastPage) {
        setOrdersPage(lastPage)
        return
      }
      setOrders(res.items)
      setOrdersTotal(res.total)
      setOrdersTotalPages(lastPage)
    } catch (err) {
      if (reqId !== ordersReqRef.current) return
      setOrdersError(errorText(err, currentTranslate()))
    } finally {
      if (reqId === ordersReqRef.current) setOrdersLoading(false)
    }
  }, [authStatus, ordersPage])

  const loadAll = useCallback(async () => {
    await Promise.all([loadCatalog(), loadOrders()])
  }, [loadCatalog, loadOrders])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    void loadOrders()
  }, [loadOrders])

  // Xử lý quay về từ PayPal (?paypal=success|cancelled|pending|declined|error&vndOrder=...)
  useEffect(() => {
    if (!paypalReturnParam) return
    const validKinds = ['success', 'cancelled', 'pending', 'declined', 'error'] as const
    const kind = (validKinds as readonly string[]).includes(paypalReturnParam)
      ? (paypalReturnParam as (typeof validKinds)[number])
      : 'error'
    // Chỉ nhận mã đơn đúng định dạng của máy chủ, để link lạ không chèn được chữ tùy ý vào thông báo.
    const orderIdFromUrl =
      returnOrderId && /^ATS[A-Z0-9]{10,32}$/.test(returnOrderId) ? returnOrderId : null
    setPaypalBanner({ kind, orderId: orderIdFromUrl })
    if (orderIdFromUrl) setPaypalOpenOrderId(orderIdFromUrl)
    setSearchParams({}, { replace: true })
  }, [paypalReturnParam, returnOrderId, setSearchParams])

  useEffect(() => {
    if (!paypalOpenOrderId || authStatus !== 'authenticated') return
    const orderId = paypalOpenOrderId
    setPaypalOpenOrderId(null)
    void getVndShopOrder(orderId)
      .then((order) => {
        setActiveOrder(order)
        void loadAll()
      })
      .catch(() => {})
  }, [paypalOpenOrderId, authStatus, loadAll])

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

  const returnedOrder = useMemo(
    () => (returnOrderId ? orders.find((o) => o.id === returnOrderId) ?? null : null),
    [orders, returnOrderId],
  )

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
      setModalError(errorText(err, t))
    } finally {
      setBusyAction(false)
    }
  }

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
        if (provider === 'paypal' && !isAllowedPaypalUrl(res.payUrl)) {
          setModalError(t('shop.paypalInvalidRedirect'))
          return
        }
        window.location.assign(res.payUrl)
        return
      }
      setActiveOrder(res.order)
      // Tải lại trang đơn hàng đang xem thay vì chèn đơn mới vào đầu trang bất kỳ
      void loadOrders()
    } catch (err) {
      setModalError(errorText(err, t))
    } finally {
      setBusyAction(false)
    }
  }

  const handleRetryPaypalCapture = async (orderId: string) => {
    if (busyAction) return
    setModalError(null)
    setBusyAction(true)
    try {
      const res = await retryPaypalCapture(orderId)
      setActiveOrder(res.order)
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)))
      if (res.paypalResult === 'success' || res.order.status === 'completed') {
        setPaypalBanner({ kind: 'success', orderId: res.order.id })
        await loadAll()
      } else if (res.paypalResult === 'pending') {
        setPaypalBanner({ kind: 'pending', orderId: res.order.id })
      } else if (res.paypalResult === 'declined') {
        setPaypalBanner({ kind: 'declined', orderId: res.order.id })
      } else if (res.paypalResult === 'cancelled' || res.order.status === 'cancelled') {
        setPaypalBanner({ kind: 'cancelled', orderId: res.order.id })
      } else {
        setPaypalBanner({ kind: 'error', orderId: res.order.id })
      }
    } catch (err) {
      setModalError(errorText(err, t))
    } finally {
      setBusyAction(false)
    }
  }

  const handlePayWithEth = async () => {
    if (!activeOrder || !activeOrder.payToAddress || !activeOrder.expectedWei || busyAction) return
    if (!signer || isWrongNetwork) return

    const requiredWei = BigInt(activeOrder.expectedWei)
    if (balanceWei !== null && balanceWei < requiredWei) {
      setModalError(t('shop.ethInsufficientBalance'))
      return
    }

    setModalError(null)
    setBusyAction(true)
    try {
      setEthStepNote(t('shop.ethStepOpenMetamask'))
      const tx = await signer.sendTransaction({
        to: activeOrder.payToAddress,
        value: requiredWei,
      })
      setManualTxHash(tx.hash)
      setEthStepNote(t('shop.ethStepWaitingBlock'))
      const receipt = await tx.wait(1)
      if (!receipt || receipt.status !== 1) {
        setModalError(t('shop.ethStepReverted'))
        setEthStepNote(null)
        return
      }
      setEthStepNote(t('shop.ethStepVerifying'))
      const updated = await verifyVndShopEthOrder(activeOrder.id, tx.hash)
      setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      setEthStepNote(null)
      await loadAll()
    } catch (err) {
      setModalError(decodeError(err, lang).message)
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
      setEthStepNote(t('shop.ethStepCheckingTx'))
      const updated = await verifyVndShopEthOrder(activeOrder.id, manualTxHash.trim())
      setActiveOrder(updated)
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
      setEthStepNote(null)
      await loadAll()
    } catch (err) {
      setModalError(errorText(err, t))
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
      setConfirmCancelBankOrderId(null)
    } catch (err) {
      setModalError(errorText(err, t))
    } finally {
      setBusyAction(false)
    }
  }

  const requestCancelOrder = (order: VndShopOrder) => {
    if (order.provider === 'bank_transfer' && order.status === 'pending') {
      setConfirmCancelBankOrderId(order.id)
      return
    }
    void handleCancelOrder(order.id)
  }

  if (DATA_SOURCE_MODE !== 'api' || config?.features.fiatSandbox === false) {
    return (
      <div className="max-w-4xl mx-auto w-full px-3 sm:px-5 py-10 text-left">
        <section className="panel-surface p-6 text-sm text-[var(--muted)]">
          {t('shop.disabledNotice')}
        </section>
      </div>
    )
  }

  const hasAnyMethod = Boolean(
    methods.bankTransfer || methods.vnpay || methods.momo || methods.paypal || methods.sepoliaEth,
  )
  const isBankQrPending = Boolean(
    activeOrder?.status === 'pending' &&
      activeOrder.provider === 'bank_transfer' &&
      activeOrder.bankTransfer,
  )

  return (
    <div className="max-w-6xl mx-auto w-full px-3 sm:px-5 py-8 space-y-8 text-left">
      <header className="border-b border-[var(--line)] pb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShoppingBag size={20} className="text-[var(--accent)]" aria-hidden="true" />
              <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
                {t('shop.heading')}
              </h1>
              <span className="badge badge-accent">{t('shop.noWalletBadge')}</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed max-w-2xl">
              {t('shop.introPrefix')}{' '}
              <strong>{t('shop.introBankTransfer')}</strong>,{' '}
              {methods.paypal ? (
                <>
                  <strong>{t('shop.introPaypal')}</strong>
                  {paypalInfo?.env === 'sandbox' ? ' (sandbox)' : ''},{' '}
                </>
              ) : null}
              {methods.vnpay ? t('shop.introVnpay') : ''}
              {methods.momo ? t('shop.introMomo') : ''}
              {t('shop.introOrSepolia')} <strong>{t('shop.introSepolia')}</strong>
              {t('shop.introRest')}{' '}
              <Link to="/" className="text-[var(--accent)] hover:underline">
                {t('shop.introGalleryLink')}
              </Link>
              .
            </p>
            {methods.bankTransfer && (
              <p className="text-xs text-[var(--text)] leading-relaxed max-w-2xl">
                <strong>{t('shop.realMoneyNoticeLead')}</strong>
                {t('shop.realMoneyNoticeBody')}{' '}
                <Link to="/terms" className="text-[var(--accent)] hover:underline">
                  {t('shop.realMoneyTermsLink')}
                </Link>
                .
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="btn-secondary"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{t('common.refresh')}</span>
          </button>
        </div>

        {paypalBanner && (
          <div
            role={
              paypalBanner.kind === 'error' || paypalBanner.kind === 'declined' ? 'alert' : 'status'
            }
            className={`p-3.5 rounded-[6px] border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              paypalBanner.kind === 'success'
                ? 'bg-[var(--up-soft)] border-[var(--up-border)] text-[var(--up)]'
                : paypalBanner.kind === 'error' || paypalBanner.kind === 'declined'
                  ? 'bg-[var(--down-soft)] border-[var(--down-border)] text-[var(--down)]'
                  : 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn)]'
            }`}
          >
            <p className="font-medium">
              {paypalBanner.kind === 'success'
                ? paypalBanner.orderId
                  ? t('shop.paypalSuccessOrder', { orderId: paypalBanner.orderId })
                  : t('shop.paypalSuccess')
                : paypalBanner.kind === 'cancelled'
                  ? paypalBanner.orderId
                    ? t('shop.paypalCancelledOrder', { orderId: paypalBanner.orderId })
                    : t('shop.paypalCancelled')
                  : paypalBanner.kind === 'pending'
                    ? paypalBanner.orderId
                      ? t('shop.paypalPendingOrder', { orderId: paypalBanner.orderId })
                      : t('shop.paypalPending')
                    : paypalBanner.kind === 'declined'
                      ? paypalBanner.orderId
                        ? t('shop.paypalDeclinedOrder', { orderId: paypalBanner.orderId })
                        : t('shop.paypalDeclined')
                      : paypalBanner.orderId
                        ? t('shop.paypalErrorOrder', { orderId: paypalBanner.orderId })
                        : t('shop.paypalError')}
            </p>
            <button
              type="button"
              onClick={() => setPaypalBanner(null)}
              className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs shrink-0"
            >
              {t('common.dismissNotice')}
            </button>
          </div>
        )}

        {(returnResult || returnOrderId) && !paypalReturnParam && (
          <div
            role={returnResult === 'invalid' || returnResult === 'failed' ? 'alert' : 'status'}
            className={`p-3.5 rounded-[6px] border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              returnResult === 'invalid' || returnResult === 'failed'
                ? 'bg-[var(--down-soft)] border-[var(--down-border)] text-[var(--down)]'
                : 'bg-[var(--up-soft)] border-[var(--up-border)] text-[var(--up)]'
            }`}
          >
            <p className="font-medium">
              {returnResult === 'invalid'
                ? t('shop.fiatReturnInvalid')
                : returnResult === 'failed'
                  ? t('shop.fiatReturnFailed', { orderId: returnOrderId ?? '' })
                  : returnedOrder?.status === 'completed' && returnedOrder.claimCode
                    ? t('shop.fiatReturnCompleted', {
                        orderId: returnedOrder.id,
                        claimCode: returnedOrder.claimCode,
                      })
                    : t('shop.fiatReturnPending', { orderId: returnOrderId ?? '' })}
            </p>
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs shrink-0"
            >
              {t('common.dismissNotice')}
            </button>
          </div>
        )}
      </header>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('shop.filterAria')}>
        {filterCategories.map((cat) => (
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
          {t('shop.emptyCategory')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const cat = categoryInfo(parseCategoryParam(item.category) ?? 'khac', lang)
            const outOfStock = item.stock <= 0
            return (
              <article
                key={item.id}
                className="panel-surface overflow-hidden flex flex-col hover:border-[var(--edge)] transition-colors duration-180"
              >
                <div className="aspect-square bg-[#E7E3D8] overflow-hidden border-b border-[var(--line)]">
                  <ShopArtwork art={item.art} alt={localizeShopItemName(item.name, lang)} />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="badge">{cat.label}</span>
                      <span className="tabular font-mono text-[var(--muted)]">
                        {outOfStock ? t('shop.outOfStock') : t('shop.inStock', { count: item.stock })}
                      </span>
                    </div>
                    <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                      {localizeShopItemName(item.name, lang)}
                    </h2>
                    {item.subtitle && <p className="text-[var(--muted)]">{localizeShopText(item.subtitle, lang)}</p>}
                    <p className="text-[var(--muted)] leading-relaxed pt-0.5">{localizeShopText(item.description, lang)}</p>
                  </div>

                  <div className="pt-3 border-t border-[var(--line)] flex items-center justify-between gap-3">
                    <div>
                      <div className="tabular font-mono font-bold text-base text-[var(--text)]">
                        {formatVnd(item.priceVnd)}
                      </div>
                      {methods.paypal && item.priceUsd && (
                        <div className="tabular font-mono text-[11px] text-[var(--accent)]">
                          {t('shop.paypalPriceTag', { usd: item.priceUsd })}
                        </div>
                      )}
                      <div className="tabular font-mono text-[11px] text-[var(--muted)]">
                        {t('shop.approxEthSepolia', { eth: formatEthExact(BigInt(item.priceWei)) })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={outOfStock || !hasAnyMethod}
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
                      <span>{outOfStock ? t('shop.outOfStock') : t('shop.choosePayment')}</span>
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {authStatus === 'authenticated' && (
        <section
          ref={ordersSectionRef}
          id="my-vnd-orders"
          aria-busy={ordersLoading}
          className="panel-surface p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <PackageCheck size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              {t('shop.myOrdersHeading')}
            </h2>
          </div>

          {ordersError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {ordersError}
            </div>
          )}

          {orders.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              {ordersLoading ? t('shop.loadingOrders') : t('shop.noOrdersYet')}
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {orders.map((order) => {
                const badge = SHOP_ORDER_BADGE[order.status]
                const canContinue =
                  order.status === 'pending' &&
                  (order.provider === 'sepolia_eth' ||
                    order.provider === 'bank_transfer' ||
                    order.provider === 'paypal')
                return (
                  <div
                    key={order.id}
                    className={`p-3.5 rounded-[6px] bg-[var(--raised)] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      returnOrderId === order.id ? 'border-[var(--accent)]' : 'border-[var(--line)]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">{localizeShopItemName(order.itemName, lang)}</span>
                        <span className={badge.className}>{orderStatusLabel(order.status, t)}</span>
                        {order.testMode && <span className="badge">{t('common.testBadge')}</span>}
                      </div>
                      <p className="text-[var(--muted)]">
                        {t('shop.orderCodeLabel')}{' '}
                        <span className="font-mono text-[var(--text)]">{order.id}</span> ·{' '}
                        {providerLabel(order.provider, t)} ·{' '}
                        <span className="tabular font-mono text-[var(--text)]">
                          {formatOrderAmount(order, formatVnd)}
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
                        <div className="flex flex-wrap items-center gap-2 pt-1">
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
                      {order.statusNote && <p className="text-[var(--muted)]">{order.statusNote}</p>}
                    </div>

                    {canContinue && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {order.provider === 'paypal' ? (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleRetryPaypalCapture(order.id)}
                            className="btn-primary py-1.5 px-3 min-h-[34px] text-xs"
                          >
                            {t('shop.retryPaypalCheck')}
                          </button>
                        ) : (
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
                            {t('shop.continuePayment')}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => requestCancelOrder(order)}
                          className="btn-secondary py-1.5 px-3 min-h-[34px] text-xs"
                        >
                          {t('shop.cancelOrder')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <Pagination
            page={ordersPage}
            totalPages={ordersTotalPages}
            totalItems={ordersTotal}
            pageSize={SHOP_ORDERS_PAGE_LIMIT}
            onPageChange={(next) => {
              setOrdersPage(next)
              scrollToPageTop(ordersSectionRef.current)
            }}
          />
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
        maxWidthClass={
          activeOrder?.provider === 'bank_transfer'
            ? 'max-w-2xl max-h-[92vh] overflow-y-auto'
            : 'max-w-lg max-h-[92vh] overflow-y-auto'
        }
        title={
          isBankQrPending
            ? t('shop.modalTitleBankQr')
            : activeOrder
              ? t('shop.modalTitleOrder', { id: activeOrder.id })
              : selectedItem
                ? t('shop.modalTitleBuy', { name: localizeShopItemName(selectedItem.name, lang) })
                : t('shop.modalTitleChoose')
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
              <p className="text-[var(--muted)] leading-relaxed">{t('shop.loginRequiredMsg')}</p>
              <Link to="/login?next=/shop" className="btn-primary w-full justify-center">
                {t('shop.goToLogin')}
              </Link>
            </div>
          ) : activeOrder ? (
            <div className="space-y-4">
              {!isBankQrPending && (
                <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text)]">
                      {localizeShopItemName(activeOrder.itemName, lang)} · {providerLabel(activeOrder.provider, t)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {activeOrder.testMode && <span className="badge">{t('common.testBadge')}</span>}
                      <span className={SHOP_ORDER_BADGE[activeOrder.status].className}>
                        {orderStatusLabel(activeOrder.status, t)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[var(--muted)]">
                    {t('shop.amountLabel')}{' '}
                    <strong className="tabular font-mono text-[var(--text)]">
                      {formatOrderAmount(activeOrder, formatVnd)}
                    </strong>
                  </p>
                  {activeOrder.statusNote && (
                    <p className="text-[var(--muted)] leading-relaxed">{activeOrder.statusNote}</p>
                  )}
                </div>
              )}

              {activeOrder.status === 'pending' && activeOrder.provider === 'paypal' && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleRetryPaypalCapture(activeOrder.id)}
                    className="btn-primary w-full"
                  >
                    {busyAction ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw size={14} aria-hidden="true" />
                    )}
                    <span>{t('shop.retryPaypalCheck')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => requestCancelOrder(activeOrder)}
                    className="btn-secondary w-full"
                  >
                    {t('shop.cancelOrder')}
                  </button>
                </div>
              )}

              {isBankQrPending && activeOrder.bankTransfer && (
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
                    onClick={() => requestCancelOrder(activeOrder)}
                    className="btn-secondary w-full"
                  >
                    {t('shop.cancelOrder')}
                  </button>
                </div>
              )}

              {activeOrder.status === 'pending' && activeOrder.provider === 'sepolia_eth' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1 text-[var(--muted)]">
                    <p>
                      {t('shop.ethRecipientLabel')}{' '}
                      <code className="font-mono text-[var(--text)]">
                        {activeOrder.payToAddress ? shortAddr(activeOrder.payToAddress) : '—'}
                      </code>
                    </p>
                    <p>
                      {t('shop.ethNeedTransferLabel')}{' '}
                      <strong className="tabular font-mono text-[var(--text)]">
                        {activeOrder.expectedWei
                          ? `${formatEthExact(BigInt(activeOrder.expectedWei))} ETH`
                          : '—'}
                      </strong>{' '}
                      {t('shop.ethNetworkParen', { network: ACTIVE_NETWORK.name })}
                    </p>
                  </div>

                  {ethStepNote && (
                    <div className="p-2.5 rounded-[6px] bg-[var(--accent-soft)] border border-[var(--accent)] text-[var(--text)] flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin shrink-0 text-[var(--accent)]" />
                      <span>{ethStepNote}</span>
                    </div>
                  )}

                  {!hasInjectedWallet ? (
                    <p className="text-[var(--down)]">{t('shop.ethNoMetamask')}</p>
                  ) : !walletAddr ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void connect()}
                      className="btn-primary w-full"
                    >
                      <Wallet size={14} aria-hidden="true" />
                      <span>{t('shop.ethConnectMetamask')}</span>
                    </button>
                  ) : isWrongNetwork ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void switchNetwork()}
                      className="btn-primary w-full"
                    >
                      <span>{t('shop.ethSwitchNetwork', { network: ACTIVE_NETWORK.name })}</span>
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
                      <span>{t('shop.ethSendViaMetamask')}</span>
                    </button>
                  )}

                  <div className="pt-2 border-t border-[var(--line)] space-y-2">
                    <label
                      htmlFor="shop-manual-tx"
                      className="block text-[11px] text-[var(--muted)]"
                    >
                      {t('shop.ethManualLabel')}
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
                        {t('shop.ethCheckBtn')}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCancelOrder(activeOrder.id)}
                    className="btn-secondary w-full"
                  >
                    {t('shop.ethCancelThisOrder')}
                  </button>
                </div>
              )}

              {activeOrder.status === 'completed' && activeOrder.claimCode && (
                <div className="p-3.5 rounded-[6px] bg-[var(--up-soft)] border border-[var(--up-border)] space-y-2 text-center">
                  <p className="text-[var(--up)] font-medium">{t('shop.buySuccessTitle')}</p>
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
                      <span>{t('common.viewOnSepoliaEtherscan')}</span>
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
                      <span>
                        {copiedId === activeOrder.id
                          ? t('shop.copiedCodeBtn')
                          : t('shop.copyCodeBtn')}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : selectedItem ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
                <p className="text-[var(--muted)]">{selectedItem.subtitle}</p>
                <p className="text-[var(--muted)]">
                  {t('shop.priceSummary', {
                    vnd: formatVnd(selectedItem.priceVnd),
                    eth: formatEthExact(BigInt(selectedItem.priceWei)),
                    stock: selectedItem.stock,
                  })}
                </p>
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                {t('shop.offChainIntroLead')}
                <strong>{t('shop.offChainIntroStrong')}</strong>
                {t('shop.offChainIntroRest')}
                {methods.bankTransfer ? t('shop.offChainRealMoneyNote') : ''}
                {t('shop.chooseMethodPrompt')}
              </p>

              <div className="space-y-2.5">
                {methods.bankTransfer && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('bank_transfer')}
                    className="btn-primary w-full justify-between py-2.5 px-4"
                  >
                    <span className="inline-flex items-center gap-2">
                      {busyAction ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <QrCode size={15} aria-hidden="true" />
                      )}
                      <span>{t('shop.provider_bank_transfer')}</span>
                    </span>
                    <span className="font-mono text-xs">{t('shop.dynamicQrBadge')}</span>
                  </button>
                )}

                {methods.paypal && selectedItem.priceUsd && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleCreateOrder('paypal')}
                      className="btn-secondary w-full justify-between py-2.5 px-4"
                    >
                      <span className="inline-flex items-center gap-2">
                        {busyAction ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Globe size={15} aria-hidden="true" />
                        )}
                        <span>{t('shop.provider_paypal')}</span>
                      </span>
                      <span className="tabular font-mono text-xs text-[var(--text)]">
                        {selectedItem.priceUsd} USD
                      </span>
                    </button>
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed px-1">
                      {t('shop.paypalRateLine', {
                        usd: selectedItem.priceUsd,
                        rate: formatVnd(paypalInfo ? paypalInfo.vndPerUsd : 25_000),
                      })}{' '}
                      {paypalInfo?.env === 'live'
                        ? t('shop.paypalLiveHint')
                        : t('shop.paypalSandboxHint')}
                    </p>
                  </div>
                )}

                {methods.vnpay && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('vnpay')}
                    className="btn-secondary w-full justify-between py-2.5 px-4"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Landmark size={15} aria-hidden="true" />
                      <span>{t('shop.vnpayOption')}</span>
                    </span>
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {t('shop.sandboxBadge')}
                    </span>
                  </button>
                )}

                {methods.momo && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('momo')}
                    className="btn-secondary w-full justify-between py-2.5 px-4"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Smartphone size={15} aria-hidden="true" />
                      <span>{t('shop.momoOption')}</span>
                    </span>
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {t('shop.sandboxBadge')}
                    </span>
                  </button>
                )}

                {methods.sepoliaEth && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCreateOrder('sepolia_eth')}
                    className={
                      methods.bankTransfer
                        ? 'btn-secondary w-full justify-between py-2.5 px-4'
                        : 'btn-primary w-full justify-between py-2.5 px-4'
                    }
                  >
                    <span className="inline-flex items-center gap-2">
                      <Wallet size={15} aria-hidden="true" />
                      <span>{t('shop.provider_sepolia_eth')}</span>
                    </span>
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {formatEthExact(BigInt(selectedItem.priceWei))} ETH
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(confirmCancelBankOrderId)}
        onClose={() => {
          if (!busyAction) setConfirmCancelBankOrderId(null)
        }}
        disableClose={busyAction}
        title={t('shop.confirmCancelBankTitle')}
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text)] leading-relaxed">{t('shop.confirmCancelBankBody')}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => setConfirmCancelBankOrderId(null)}
              className="btn-primary flex-1"
            >
              {t('shop.keepOrderBtn')}
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                if (confirmCancelBankOrderId) void handleCancelOrder(confirmCancelBankOrderId)
              }}
              className="btn-secondary flex-1"
            >
              {busyAction ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
              <span>{t('shop.confirmCancelBankBtn')}</span>
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
