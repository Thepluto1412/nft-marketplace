import { useState, useEffect } from 'react'
import { WalletProvider } from './context/WalletContext'
import Navbar from './components/Navbar'
import Explore from './pages/Explore'
import NftDetail from './pages/NftDetail'
import Mine from './pages/Mine'
import Admin from './pages/Admin'
import { mktContract } from './services/contracts'
import type { NftListing } from './services/contracts'

type Page = 'explore' | 'detail' | 'mine' | 'admin'

function AppInner() {
  const [page,     setPage]     = useState<Page>('explore')
  const [detailId, setDetailId] = useState<number | null>(null)
  const [dark,     setDark]     = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const [paused,   setPaused]   = useState(false)

  // Apply dark mode class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  // Poll marketplace paused state
  useEffect(() => {
    const check = async () => {
      try {
        const mkt = mktContract()
        const p = await mkt.paused() as boolean
        setPaused(p)
      } catch {}
    }
    check()
    const id = setInterval(check, 30_000)
    return () => clearInterval(id)
  }, [])

  const goTo = (p: Page) => { setPage(p); window.scrollTo(0, 0) }

  const handleSelectToken = (t: NftListing) => {
    setDetailId(t.tokenId)
    setPage('detail')
    window.scrollTo(0, 0)
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
      {/* Pause banner */}
      {paused && (
        <div className="pause-banner text-center py-2.5 text-sm font-medium tracking-wide z-50">
          ⚠️ Sàn giao dịch đang TẠM DỪNG — Mua và niêm yết bị vô hiệu hóa
        </div>
      )}

      <Navbar
        page={page}
        setPage={goTo}
        dark={dark}
        setDark={setDark}
      />

      <div className="flex-1">
        {page === 'explore' && (
          <Explore onSelectToken={handleSelectToken} onNavigateMine={() => goTo('mine')} />
        )}
        {page === 'detail' && detailId !== null && (
          <NftDetail tokenId={detailId} onBack={() => goTo('explore')} />
        )}
        {page === 'mine' && <Mine />}
        {page === 'admin' && <Admin />}
      </div>

      {/* Luxury Editorial Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-card)] py-12 px-4 mt-20 transition-colors">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8 text-xs text-[var(--fg-muted)]">
          <div className="space-y-3">
            <p className="font-serif text-base font-semibold text-[var(--fg)]">ATELIER D'ART</p>
            <p className="leading-relaxed">
              Phòng đấu giá và sàn giao dịch tác phẩm kỹ thuật số phi tập trung trên mạng Ethereum Sepolia testnet.
            </p>
            <p className="font-mono text-[11px] text-[var(--fg-muted)]">Đồ án môn học: Lập trình Blockchain — Đề tài 13</p>
          </div>
          <div className="space-y-2 font-mono">
            <p className="font-sans font-semibold text-[var(--fg)] text-xs uppercase tracking-wider">Hợp đồng thông minh</p>
            <p>MyNFT (ERC-721): 0x2062f74F44642FF8C363cCcF502472B9B6a64EB2</p>
            <p>Marketplace: 0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e</p>
            <p>Mạng: Sepolia Testnet (ChainId 11155111)</p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[var(--fg)] text-xs uppercase tracking-wider">Tiêu chuẩn kỹ thuật</p>
            <p>• ERC-721 & ERC-721URIStorage</p>
            <p>• CEI Pattern & ReentrancyGuard</p>
            <p>• Pull-Payment & Non-Escrow Architecture</p>
            <p>• Tỷ lệ kiểm thử đạt 100% dòng lệnh (38/38 tests)</p>
          </div>
        </div>
        <div className="max-w-7xl mx-auto border-t border-[var(--border)] mt-8 pt-6 flex flex-col sm:flex-row items-center justify-between text-[11px] font-mono text-[var(--fg-muted)]">
          <span>© 2026 Atelier D'Art NFT Marketplace. All rights reserved.</span>
          <span>Bảo mật hoàn toàn phi tập trung</span>
        </div>
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <WalletProvider>
      <AppInner />
    </WalletProvider>
  )
}
