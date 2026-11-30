import { Suspense, lazy, useEffect, useRef } from 'react'
import { HashRouter, Routes, Route, Link, Navigate, useParams, useLocation } from 'react-router-dom'
import { WalletProvider, useWallet } from './context/WalletContext'
import { ToastProvider } from './context/ToastContext'
import { useMarketplaceConfig } from './hooks/useMarketplaceConfig'
import Navbar from './components/Navbar'
import MarketTicker from './components/MarketTicker'
import Banner from './components/Banner'
import { ACTIVE_NETWORK, addrLink } from './chain/networks'
import { shortAddr } from './lib/format'

const Explore = lazy(() => import('./pages/Explore'))
const NftDetail = lazy(() => import('./pages/NftDetail'))
const Mine = lazy(() => import('./pages/Mine'))
const Activity = lazy(() => import('./pages/Activity'))
const Admin = lazy(() => import('./pages/Admin'))
const About = lazy(() => import('./pages/About'))
const NotFound = lazy(() => import('./pages/NotFound'))

function RouteFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải trang"
      className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-4 flex-1"
    >
      <div className="xl:grid xl:grid-cols-[240px_minmax(0,1fr)_360px] xl:gap-5 xl:items-start">
        <div className="hidden xl:block panel-surface p-4 space-y-4">
          <div className="h-4 w-20 skeleton-shimmer rounded-[6px]" />
          <div className="h-24 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-16 w-full skeleton-shimmer rounded-[6px]" />
          <div className="h-12 w-full skeleton-shimmer rounded-[6px]" />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="h-8 w-44 skeleton-shimmer rounded-[6px]" />
            <div className="h-8 w-28 skeleton-shimmer rounded-[6px]" />
          </div>
          <div className="panel-surface p-4 space-y-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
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
  const { chainId, isWrongNetwork, switchNetwork, error: walletError } = useWallet()
  const { paused } = useMarketplaceConfig()

  const myNftAddress = ACTIVE_NETWORK.myNftAddress
  const marketAddress = ACTIVE_NETWORK.marketAddress
  const myNftHref = addrLink(myNftAddress)
  const marketHref = addrLink(marketAddress)

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>

      <ViewTransitionObserver />

      {/* Header 56px */}
      <Navbar />

      {/* Ticker 32px chỉ số thật */}
      <MarketTicker />

      {/* Banner tạm dừng (--warn) */}
      {paused && (
        <Banner variant="pause">
          Sàn đang tạm dừng — niêm yết và mua bị khóa. Hủy niêm yết và rút tiền vẫn hoạt động.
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
              Chuyển sang {ACTIVE_NETWORK.name}
            </button>
          }
        >
          Ví đang ở mạng khác (Chain ID: {chainId}). Hãy chuyển sang {ACTIVE_NETWORK.name} (ID:{' '}
          {ACTIVE_NETWORK.chainId}).
        </Banner>
      )}

      {/* Banner lỗi ví nếu có */}
      {walletError && (
        <Banner variant="error">
          Lỗi kết nối ví: {walletError}
        </Banner>
      )}

      {/* Nội dung chính */}
      <main id="main-content" tabIndex={-1} className="flex-1 w-full outline-none flex flex-col">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Explore />} />
            <Route path="/item/:id" element={<NftDetail />} />
            <Route path="/nft/:id" element={<LegacyNftRedirect />} />
            <Route path="/portfolio" element={<Mine />} />
            <Route path="/mine" element={<Navigate to="/portfolio" replace />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>

      {/* Chân trang */}
      <footer className="border-t border-[var(--line)] bg-[var(--panel)] py-5 text-xs text-[var(--muted)]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-sans font-semibold text-[var(--text)]">Atelier</span>
            <span className="text-[var(--line)]" aria-hidden="true">|</span>
            <span>Bàn giao dịch NFT trên {ACTIVE_NETWORK.name}</span>
          </div>

          <div className="flex items-center gap-4 tabular font-mono">
            <span>
              MyNFT:{' '}
              {myNftHref ? (
                <a href={myNftHref} target="_blank" rel="noreferrer" className="underline hover:text-[var(--accent)]">
                  {myNftAddress ? shortAddr(myNftAddress) : '—'}
                </a>
              ) : (
                <span>{myNftAddress ? shortAddr(myNftAddress) : '—'}</span>
              )}
            </span>
            <span>
              Market:{' '}
              {marketHref ? (
                <a href={marketHref} target="_blank" rel="noreferrer" className="underline hover:text-[var(--accent)]">
                  {marketAddress ? shortAddr(marketAddress) : '—'}
                </a>
              ) : (
                <span>{marketAddress ? shortAddr(marketAddress) : '—'}</span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <Link to="/about" className="hover:text-[var(--text)] transition-colors duration-180">
              Giới thiệu
            </Link>
            {marketHref && (
              <a
                href={marketHref}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors duration-180"
              >
                Explorer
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
    <HashRouter>
      <WalletProvider>
        <ToastProvider>
          <AppContent />
        </ToastProvider>
      </WalletProvider>
    </HashRouter>
  )
}
