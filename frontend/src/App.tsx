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
          <Explore onSelectToken={handleSelectToken} />
        )}
        {page === 'detail' && detailId !== null && (
          <NftDetail tokenId={detailId} onBack={() => goTo('explore')} />
        )}
        {page === 'mine' && <Mine />}
        {page === 'admin' && <Admin />}
      </div>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] py-6 px-4 mt-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
          <span className="font-serif">Sàn NFT — Phòng Đấu Giá Kỹ Thuật Số</span>
          <span className="mono">Sepolia Testnet · Ethereum</span>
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
