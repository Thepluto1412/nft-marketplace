import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Routes, Route, Link, Navigate, useParams, useLocation } from 'react-router-dom'
import { I18nProvider, useI18n } from './i18n'
import { WalletProvider, useWallet } from './context/WalletContext'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider } from './context/AuthContext'
import { useMarketplaceConfig } from './hooks/useMarketplaceConfig'
import { useRuntimeConfig } from './hooks/useRuntimeConfig'
import { useLiveSaleToasts } from './hooks/useLiveSaleToasts'
import Navbar from './components/Navbar'
import MarketTicker from './components/MarketTicker'
import Banner from './components/Banner'
import WalletMismatchBanner from './components/WalletMismatchBanner'
import WalletLockedBanner from './components/WalletLockedBanner'
import KycRequiredBanner from './components/KycRequiredBanner'
import SecurityBlockBanner from './components/SecurityBlockBanner'
import ProjectNotice from './components/ProjectNotice'
import { ACTIVE_NETWORK, addrLink } from './chain/networks'
import { dataSource } from './data'
import { shortAddr } from './lib/format'

const Explore = lazy(() => import('./pages/Explore'))
const NftDetail = lazy(() => import('./pages/NftDetail'))
const Mine = lazy(() => import('./pages/Mine'))
const Activity = lazy(() => import('./pages/Activity'))
const Guide = lazy(() => import('./pages/Guide'))
const Admin = lazy(() => import('./pages/Admin'))
const About = lazy(() => import('./pages/About'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Account = lazy(() => import('./pages/Account'))
const Terms = lazy(() => import('./pages/Terms'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Support = lazy(() => import('./pages/Support'))
const SupportTicket = lazy(() => import('./pages/SupportTicket'))
const Moderation = lazy(() => import('./pages/Moderation'))
const SecurityMonitor = lazy(() => import('./pages/SecurityMonitor'))
const AdminUsers = lazy(() => import('./pages/AdminUsers'))
const AdminKyc = lazy(() => import('./pages/AdminKyc'))
const AdminFiatOrders = lazy(() => import('./pages/AdminFiatOrders'))
const AdminShopOrders = lazy(() => import('./pages/AdminShopOrders'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const VndShop = lazy(() => import('./pages/VndShop'))
const SecurityPolicy = lazy(() => import('./pages/SecurityPolicy'))
const NotFound = lazy(() => import('./pages/NotFound'))

function RouteFallback() {
  const { t } = useI18n()
  return (
    <div
      aria-busy="true"
      aria-label={t('common.loadingPage')}
      className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-4 flex-1"
    >
      <div className="xl:grid xl:grid-cols-[240px_minmax(0,1fr)_360px] xl:gap-5 xl:items-start">
        <div className="hidden xl:block panel-surface p-4 space-y-4">
          <div className="h-4 w-20 skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-12 w-full skeleton-shimmer rounded-[6px]" />
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="h-8 w-44 skeleton-shimmer rounded-[6px]" />
            <div className="h-8 w-28 skeleton-shimmer rounded-[6px]" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="aspect-square w-full skeleton-shimmer rounded-[4px]" />
                <div className="h-4 w-3/4 skeleton-shimmer rounded-[4px]" />
                <div className="h-3 w-1/2 skeleton-shimmer rounded-[4px]" />
              </div>
            ))}
          </div>
        </div>

        <div className="hidden xl:block panel-surface overflow-hidden">
          <div className="aspect-square w-full skeleton-shimmer" />
          <div className="p-4 space-y-3">
            <div className="h-5 w-2/3 skeleton-shimmer rounded-[6px]" />
            <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
            <div className="h-10 w-full skeleton-shimmer rounded-[6px]" />
          </div>
        </div>
      </div>
    </div>
  )
}

function LegacyNftRedirect() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={`/item/${id ?? '0'}`} replace />
}

function ViewTransitionObserver() {
  const location = useLocation()
  const prevPathRef = useRef(location.pathname)

  useEffect(() => {
    if (prevPathRef.current === location.pathname) return
    prevPathRef.current = location.pathname

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void
    }
    if (!prefersReduced && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => {
        // React Router đã cập nhật DOM theo route mới
      })
    }
  }, [location.pathname])

  return null
}

function AppContent() {
  const NOTICE_KEY = 'atelier.projectNotice.v2'
  const { t, formatNumber } = useI18n()
  const { chainId, isWrongNetwork, switchNetwork, error: walletError } = useWallet()
  const { paused } = useMarketplaceConfig()
  const { mismatch } = useRuntimeConfig()
  useLiveSaleToasts()
  const [syncedToBlock, setSyncedToBlock] = useState<number | null>(null)
  const [blockPulsing, setBlockPulsing] = useState(false)
  const prevSyncedBlockRef = useRef<number | null>(null)
  const [noticeOpen, setNoticeOpen] = useState(() => {
    try {
      const dismissed = window.localStorage.getItem(NOTICE_KEY) === 'dismissed'
      const acked = window.sessionStorage.getItem(NOTICE_KEY) === 'ack'
      return !dismissed && !acked
    } catch {
      return true
    }
  })

  const handleAcknowledgeNotice = () => {
    try {
      window.sessionStorage.setItem(NOTICE_KEY, 'ack')
    } catch {
      // Bỏ qua lỗi lưu trữ ở chế độ ẩn danh
    }
    setNoticeOpen(false)
  }

  const handleDismissNoticeForever = () => {
    try {
      window.localStorage.setItem(NOTICE_KEY, 'dismissed')
    } catch {
      // Bỏ qua lỗi lưu trữ ở chế độ ẩn danh
    }
    setNoticeOpen(false)
  }

  useEffect(() => {
    let mounted = true
    const loadSyncState = async () => {
      try {
        const stats = await dataSource.getStats()
        if (!mounted) return
        if (
          prevSyncedBlockRef.current !== null &&
          prevSyncedBlockRef.current !== stats.syncedToBlock
        ) {
          setBlockPulsing(true)
          setTimeout(() => {
            if (mounted) setBlockPulsing(false)
          }, 650)
        }
        prevSyncedBlockRef.current = stats.syncedToBlock
        setSyncedToBlock(stats.syncedToBlock)
      } catch {
        // Giữ nguyên trạng thái đồng bộ gần nhất khi lỗi RPC
      }
    }
    void loadSyncState()
    const unsub = dataSource.subscribe(() => {
      void loadSyncState()
    })
    return () => {
      mounted = false
      unsub()
    }
  }, [])

  const myNftAddress = ACTIVE_NETWORK.myNftAddress
  const marketAddress = ACTIVE_NETWORK.marketAddress
  const myNftHref = addrLink(myNftAddress)
  const marketHref = addrLink(marketAddress)
  const blockFormatted = syncedToBlock !== null ? formatNumber(syncedToBlock) : '—'

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--base)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        {t('common.skipToMain')}
      </a>

      <ViewTransitionObserver />

      <ProjectNotice
        open={noticeOpen}
        onAcknowledge={handleAcknowledgeNotice}
        onDismissForever={handleDismissNoticeForever}
      />

      {/* Header 56px */}
      <Navbar />

      {/* Ticker 32px chỉ số thật */}
      <MarketTicker />

      {/* Banner cấu hình lệch (--down) */}
      {mismatch.length > 0 && (
        <Banner variant="error">
          {t('common.bannerMismatch', { details: mismatch.join('; ') })}
        </Banner>
      )}

      {/* Banner tạm dừng (--warn) */}
      {paused && (
        <Banner variant="pause">
          {t('common.bannerPaused')}
        </Banner>
      )}

      {/* Banner sai mạng (--warn) */}
      {isWrongNetwork && (
        <Banner
          variant="warning"
          action={
            <button
              type="button"
              onClick={() => switchNetwork()}
              className="underline font-semibold hover:text-[var(--text)] cursor-pointer"
            >
              {t('common.bannerSwitchNetwork', { network: ACTIVE_NETWORK.name })}
            </button>
          }
        >
          {t('common.bannerWrongNetwork', {
            chainId: chainId ?? '?',
            network: ACTIVE_NETWORK.name,
            targetId: ACTIVE_NETWORK.chainId,
          })}
        </Banner>
      )}

      {/* Banner ví đang chọn khác ví đăng nhập (--warn) */}
      <WalletMismatchBanner />

      {/* Banner ví đang kết nối bị khóa (--down) */}
      <WalletLockedBanner />

      {/* Banner ví chưa xác minh KYC (--warn) */}
      <KycRequiredBanner />

      {/* Banner lỗi ví nếu có */}
      {walletError && (
        <Banner variant="error">
          {t('common.bannerWalletError', { error: walletError })}
        </Banner>
      )}

      {/* Banner cảnh báo bị chặn an ninh */}
      <SecurityBlockBanner />

      {/* Nội dung chính */}
      <main id="main-content" tabIndex={-1} className="flex-1 w-full outline-none flex flex-col">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Explore />} />
            <Route path="/item/:id" element={<NftDetail />} />
            <Route path="/nft/:id" element={<LegacyNftRedirect />} />
            <Route path="/shop" element={<VndShop />} />
            <Route path="/portfolio" element={<Mine />} />
            <Route path="/mine" element={<Navigate to="/portfolio" replace />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/about" element={<About />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/register" element={<Register />} />
            <Route path="/account" element={<Account />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/security" element={<SecurityPolicy />} />
            <Route path="/support" element={<Support />} />
            <Route path="/support/:id" element={<SupportTicket />} />
            <Route path="/admin/moderation" element={<Moderation />} />
            <Route path="/admin/security" element={<SecurityMonitor />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/kyc" element={<AdminKyc />} />
            <Route path="/admin/fiat-orders" element={<AdminFiatOrders />} />
            <Route path="/admin/shop-orders" element={<AdminShopOrders />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>

      {/* Chân trang */}
      <footer className="border-t border-[var(--hairline)] bg-[var(--panel)] py-4 text-xs text-[var(--muted)]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 flex flex-col lg:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
            <span
              title={
                syncedToBlock !== null
                  ? t('common.footerSyncedTitle', { block: blockFormatted })
                  : t('common.footerSyncingTitle')
              }
              className="inline-flex items-center gap-1.5"
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  syncedToBlock !== null ? 'bg-[var(--up)]' : 'bg-[var(--muted)]'
                } ${blockPulsing ? 'anim-pulse-once' : ''}`}
              />
              <span>
                {t('common.footerSyncedToBlock')}{' '}
                <span className="tabular font-mono text-[var(--text)]">#{blockFormatted}</span>
              </span>
            </span>
            <span className="text-[var(--hairline)]" aria-hidden="true">|</span>
            <span>{ACTIVE_NETWORK.name}</span>
            <span className="text-[var(--hairline)]" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => setNoticeOpen(true)}
              className="underline hover:text-[var(--text)] cursor-pointer"
            >
              {t('common.footerProjectNoticeBtn')}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 tabular font-mono">
            <span>
              MyNFT{' '}
              {myNftHref ? (
                <a href={myNftHref} target="_blank" rel="noreferrer" className="underline hover:text-[var(--accent)]">
                  {myNftAddress ? shortAddr(myNftAddress) : '—'}
                </a>
              ) : (
                <span>{myNftAddress ? shortAddr(myNftAddress) : '—'}</span>
              )}
            </span>
            <span>
              Market{' '}
              {marketHref ? (
                <a href={marketHref} target="_blank" rel="noreferrer" className="underline hover:text-[var(--accent)]">
                  {marketAddress ? shortAddr(marketAddress) : '—'}
                </a>
              ) : (
                <span>{marketAddress ? shortAddr(marketAddress) : '—'}</span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-x-4 gap-y-2 whitespace-nowrap">
            <Link to="/support" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerSupport')}
            </Link>
            <Link to="/guide" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerGuide')}
            </Link>
            <Link to="/about" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerAbout')}
            </Link>
            <Link to="/terms" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerTerms')}
            </Link>
            <Link to="/privacy" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerPrivacy')}
            </Link>
            <Link to="/security" className="hover:text-[var(--text)] transition-colors duration-180">
              {t('common.footerSecurity')}
            </Link>
            {marketHref && (
              <a
                href={marketHref}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors duration-180"
              >
                {t('common.footerExplorer')}
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <WalletProvider>
          <ToastProvider>
            <AuthProvider>
              <AppContent />
            </AuthProvider>
          </ToastProvider>
        </WalletProvider>
      </BrowserRouter>
    </I18nProvider>
  )
}
