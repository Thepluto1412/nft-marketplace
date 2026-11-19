import { useState } from 'react'
import { Moon, Sun, Wallet, Menu, X } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { CHAIN_ID, shortAddr } from '../config'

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

  const navItems: { label: string; value: Page }[] = [
    { label: 'Khám phá', value: 'explore' },
    { label: 'Của tôi',  value: 'mine'    },
    { label: 'Quản trị', value: 'admin'   },
  ]

  return (
    <header className="sticky top-0 z-40 bg-[var(--bg)] border-b border-[var(--border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          {/* Logo */}
          <button
            onClick={() => setPage('explore')}
            className="font-serif text-xl tracking-tight hover:text-[var(--accent)] transition-colors"
          >
            Sàn NFT
          </button>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-6">
            {navItems.map(item => (
              <button
                key={item.value}
                onClick={() => setPage(item.value)}
                className={`text-sm transition-colors ${
                  page === item.value
                    ? 'text-[var(--fg)] font-medium border-b border-[var(--fg)] pb-0.5'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right controls */}
          <div className="flex items-center gap-2">
            {/* Dark mode toggle */}
            <button
              onClick={() => setDark(!dark)}
              className="p-2 rounded-sm hover:bg-[var(--border)] transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* Wallet */}
            {!address ? (
              <button
                onClick={connect}
                disabled={isConnecting}
                className="btn-primary text-xs px-3 h-9 min-h-0"
              >
                <Wallet size={14} />
                {isConnecting ? 'Đang kết nối…' : 'Kết nối Wallet'}
              </button>
            ) : wrongChain ? (
              <button onClick={switchChain} className="btn-danger text-xs px-3 h-9 min-h-0">
                Chuyển sang Sepolia
              </button>
            ) : (
              <span className="address-pill hidden sm:inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                {shortAddr(address)}
              </span>
            )}

            {/* Mobile menu */}
            <button
              className="md:hidden p-2 min-h-[44px] min-w-[44px] flex items-center justify-center"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Menu"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile nav */}
      {menuOpen && (
        <div className="md:hidden border-t border-[var(--border)] bg-[var(--bg)] animate-fade-in">
          {navItems.map(item => (
            <button
              key={item.value}
              onClick={() => { setPage(item.value); setMenuOpen(false) }}
              className={`w-full text-left px-4 py-3 text-sm border-b border-[var(--border)] ${
                page === item.value ? 'font-medium' : 'text-[var(--fg-muted)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Wrong network banner */}
      {wrongChain && (
        <div className="bg-[var(--accent)] text-white text-xs text-center py-1.5 px-4">
          Bạn đang ở sai mạng. Vui lòng chuyển sang{' '}
          <button onClick={switchChain} className="underline font-medium">Sepolia testnet</button>.
        </div>
      )}

      {/* No MetaMask banner */}
      {error === 'no-metamask' && (
        <div className="bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 text-xs text-center py-1.5 px-4 border-t border-amber-200 dark:border-amber-800">
          MetaMask chưa được cài đặt.{' '}
          <a href="https://metamask.io" target="_blank" rel="noreferrer" className="underline">
            Tải MetaMask
          </a>
        </div>
      )}
    </header>
  )
}
