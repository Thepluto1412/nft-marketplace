import { useEffect } from 'react'
import { HashRouter, Routes, Route, Link } from 'react-router-dom'
import { WalletProvider, useWallet } from './context/WalletContext'
import { ToastProvider } from './context/ToastContext'
import { useMarketplaceConfig } from './hooks/useMarketplaceConfig'
import Navbar from './components/Navbar'
import Banner from './components/Banner'
import Explore from './pages/Explore'
import NftDetail from './pages/NftDetail'
import Mine from './pages/Mine'
import Admin from './pages/Admin'
import About from './pages/About'
import NotFound from './pages/NotFound'
import { ACTIVE_NETWORK, addrLink } from './chain/networks'
import { shortAddr } from './lib/format'

function AppContent() {
  const { chainId, isWrongNetwork, switchNetwork, error: walletError } = useWallet()
  const { paused } = useMarketplaceConfig()

  useEffect(() => {
    // Chế độ tối mặc định và duy nhất
    document.documentElement.classList.add('dark')
  }, [])

  const myNftAddress = ACTIVE_NETWORK.myNftAddress
  const marketAddress = ACTIVE_NETWORK.marketAddress
  const myNftHref = addrLink(myNftAddress)
  const marketHref = addrLink(marketAddress)

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* 1. Banner tạm dừng hoạt động sàn */}
      {paused && (
        <Banner variant="pause">
          Sàn giao dịch hiện đang tạm dừng hoạt động — Tính năng mua và niêm yết tạm thời bị vô hiệu hóa.
        </Banner>
      )}

      {/* 2. Banner sai mạng */}
      {isWrongNetwork && (
        <Banner
          variant="error"
          action={
            <button
              onClick={() => switchNetwork()}
              className="underline font-medium hover:text-white"
            >
              Chuyển mạng ({ACTIVE_NETWORK.name})
            </button>
          }
        >
          Bạn đang ở mạng khác (Chain ID: {chainId}). Vui lòng chuyển sang {ACTIVE_NETWORK.name} (ID: {ACTIVE_NETWORK.chainId}).
        </Banner>
      )}

      {/* 3. Banner thông báo lỗi ví nếu có */}
      {walletError && (
        <Banner variant="error">
          Lỗi kết nối ví: {walletError}
        </Banner>
      )}

      {/* Header thanh điều hướng 56px */}
      <Navbar />

      {/* Khung nội dung chính */}
      <main className="flex-1 w-full">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/nft/:id" element={<NftDetail />} />
          <Route path="/mine" element={<Mine />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {/* Chân trang sàn giao dịch */}
      <footer className="border-t border-[var(--line)] bg-[var(--panel)] py-6 text-xs text-[var(--muted)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-serif font-semibold text-[var(--text)]">Atelier d'Art</span>
            <span className="text-[var(--line)]">|</span>
            <span>Bàn giao dịch NFT chuyên biệt trên {ACTIVE_NETWORK.name}</span>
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
            <Link to="/about" className="hover:text-[var(--text)] transition-colors">Kiến trúc kỹ thuật</Link>
            {marketHref && (
              <a
                href={marketHref}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text)] transition-colors"
              >
                Hợp đồng Etherscan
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
