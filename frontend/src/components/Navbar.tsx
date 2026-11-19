import { useState } from 'react'
import { Moon, Sun, Wallet, Menu, X, ExternalLink, Gem } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { CHAIN_ID, shortAddr, MYNFT_ADDRESS, MARKET_ADDRESS, addrLink } from '../config'

type Page = 'explore' | 'detail' | 'mine' | 'admin'

interface NavProps {
  page:    Page
  setPage: (p: Page) => void
  dark:    boolean
  setDark: (v: boolean) => void
}

export default function Navbar({ page, setPage, dark, setDark }: NavProps) {
  const { address, chainId, connect, switchChain, isConnecting, error } = useWallet()
  const [menuOpen, setMenuOpen] = useState(false)
  const wrongChain = address && chainId !== CHAIN_ID

  const navItems: { label: string; value: Page; subtitle: string }[] = [
    { label: 'Khám phá', value: 'explore', subtitle: 'Phòng tranh' },
    { label: 'Của tôi',  value: 'mine',    subtitle: 'Xưởng sáng tác' },
    { label: 'Quản trị', value: 'admin',   subtitle: 'Chủ sàn' },
  ]

  return (
    <header className="sticky top-0 z-40 bg-[var(--bg)]/95 backdrop-blur-md border-b border-[var(--border)] transition-colors duration-200">
      {/* Top micro ticker bar */}
      <div className="border-b border-[var(--border)] px-4 sm:px-8 py-1 bg-[var(--bg-subtle)] text-[11px] font-mono flex items-center justify-between text-[var(--fg-muted)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            MẠNG SEPOLIA ON-CHAIN
          </span>
          <span className="hidden md:inline text-[var(--border-strong)]">|</span>
          <span className="hidden md:inline">HỢP ĐỒNG ĐÃ XÁC THỰC</span>
        </div>
        <div className="flex items-center gap-4">
          <a
            href={addrLink(MARKET_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="hover:text-[var(--fg)] transition-colors flex items-center gap-1"
          >
            Marketplace: {shortAddr(MARKET_ADDRESS)}
            <ExternalLink size={10} />
          </a>
          <span className="hidden sm:inline text-[var(--border-strong)]">|</span>
          <a
            href={addrLink(MYNFT_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:flex hover:text-[var(--fg)] transition-colors items-center gap-1"
          >
            NFT: {shortAddr(MYNFT_ADDRESS)}
            <ExternalLink size={10} />
          </a>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Identity */}
          <button
            onClick={() => setPage('explore')}
            className="flex items-center gap-3 group text-left"
          >
            <div className="w-10 h-10 border border-[var(--fg)] flex items-center justify-center bg-[var(--bg-card)] group-hover:bg-[var(--accent)] group-hover:border-[var(--accent)] group-hover:text-white transition-all duration-200">
              <Gem size={20} strokeWidth={1.5} />
            </div>
            <div>
              <div className="font-serif text-xl sm:text-2xl tracking-tight leading-none group-hover:text-[var(--accent)] transition-colors">
                ATELIER <span className="italic font-light">D'ART</span>
              </div>
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--fg-muted)] mt-1">
                Phòng Đấu Giá NFT Kỹ Thuật Số
              </p>
            </div>
          </button>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map(item => {
              const active = page === item.value
              return (
                <button
                  key={item.value}
                  onClick={() => setPage(item.value)}
                  className={`px-5 py-2.5 rounded-sm text-left transition-all relative ${
                    active
                      ? 'bg-[var(--bg-card)] shadow-sm border border-[var(--border)] text-[var(--fg)]'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="block font-serif text-sm font-medium tracking-tight">
                    {item.label}
                  </span>
                  <span className="block text-[10px] font-mono text-[var(--fg-muted)] uppercase tracking-wider">
                    {item.subtitle}
                  </span>
                  {active && (
                    <span className="absolute bottom-0 left-4 right-4 h-0.5 bg-[var(--accent)]" />
                  )}
                </button>
              )
            })}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-3">
            {/* Dark/Light Mode Switcher */}
            <button
              onClick={() => setDark(!dark)}
              className="p-2.5 rounded-sm border border-[var(--border)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)]"
              aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              title={dark ? 'Chế độ Sáng' : 'Chế độ Tối'}
            >
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* Wallet Button */}
            {!address ? (
              <button
                onClick={connect}
                disabled={isConnecting}
                className="btn-primary text-xs uppercase tracking-wider font-mono py-2.5 px-4"
              >
                <Wallet size={15} />
                {isConnecting ? 'Đang kết nối…' : 'Kết nối Wallet'}
              </button>
            ) : wrongChain ? (
              <button onClick={switchChain} className="btn-danger text-xs font-mono py-2.5 px-3">
                Chuyển sang Sepolia
              </button>
            ) : (
              <div className="flex items-center gap-2 border border-[var(--border)] p-1.5 pl-3 bg-[var(--bg-card)] rounded-sm">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="font-mono text-xs font-medium text-[var(--fg)]">
                  {shortAddr(address)}
                </span>
                <span className="text-[10px] font-mono uppercase bg-[var(--bg-subtle)] text-[var(--fg-muted)] px-1.5 py-0.5 rounded">
                  Sepolia
                </span>
              </div>
            )}

            {/* Mobile menu toggle */}
            <button
              className="md:hidden p-2.5 border border-[var(--border)] rounded-sm min-h-[44px] min-w-[44px] flex items-center justify-center"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Menu"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile nav dropdown */}
      {menuOpen && (
        <div className="md:hidden border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3 space-y-1 animate-fade-in">
          {navItems.map(item => (
            <button
              key={item.value}
              onClick={() => { setPage(item.value); setMenuOpen(false) }}
              className={`w-full text-left px-4 py-3 rounded-sm flex items-center justify-between border ${
                page === item.value
                  ? 'bg-[var(--bg-card)] border-[var(--border)] font-medium text-[var(--fg)]'
                  : 'border-transparent text-[var(--fg-muted)]'
              }`}
            >
              <div>
                <p className="font-serif text-base">{item.label}</p>
                <p className="text-xs font-mono text-[var(--fg-muted)] uppercase">{item.subtitle}</p>
              </div>
              {page === item.value && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />}
            </button>
          ))}
        </div>
      )}

      {/* Wrong Network Notification Alert */}
      {wrongChain && (
        <div className="bg-[var(--accent)] text-white text-xs font-mono py-2 px-4 flex items-center justify-center gap-2 text-center">
          <span>⚠️ VÍ CỦA BẠN ĐANG Ở SAI MẠNG. VUI LÒNG CHUYỂN SANG ETHEREUM SEPOLIA:</span>
          <button onClick={switchChain} className="underline font-bold hover:text-amber-200">
            CHUYỂN MẠNG NGAY
          </button>
        </div>
      )}

      {/* MetaMask Missing Notification */}
      {error === 'no-metamask' && (
        <div className="bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs py-2 px-4 text-center border-b border-amber-500/20">
          Chưa tìm thấy ví MetaMask trên trình duyệt.{' '}
          <a href="https://metamask.io" target="_blank" rel="noreferrer" className="underline font-bold">
            Cài đặt MetaMask tại đây
          </a>
        </div>
      )}
    </header>
  )
}
