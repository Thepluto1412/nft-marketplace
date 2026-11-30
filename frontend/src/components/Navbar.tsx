import { useState } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { Wallet, Menu, X, Copy, Check, LogOut } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { ACTIVE_NETWORK } from '../chain/networks'
import { shortAddr } from '../lib/format'

export default function Navbar() {
  const {
    address,
    balanceEth,
    isWrongNetwork,
    connect,
    switchNetwork,
    disconnect,
    copyAddress,
    copied,
    isConnecting,
  } = useWallet()
  const { owner } = useMarketplaceConfig()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isOwner = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase()
  )

  const navLinks = [
    { to: '/',      label: 'Thị trường' },
    { to: '/mine',  label: 'Danh mục của tôi' },
    ...(isOwner ? [{ to: '/admin', label: 'Quản trị' }] : []),
    { to: '/about', label: 'Giới thiệu' },
  ]

  return (
    <header className="sticky top-0 z-40 h-14 bg-[var(--bg)] border-b border-[var(--line)]">
      <div className="w-full px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between">
        {/* Bên trái: Wordmark */}
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-2 group">
            <span className="w-7 h-7 flex items-center justify-center font-serif text-sm font-semibold border border-[var(--line)] bg-[var(--panel)] text-[var(--accent)] group-hover:border-[var(--accent)] transition-colors">
              A
            </span>
            <span className="font-serif text-lg tracking-tight text-[var(--text)] group-hover:text-[var(--accent)] transition-colors">
              Atelier d'Art
            </span>
          </Link>

          {/* Menu chính: Một dòng, sans viết thường tự nhiên */}
          <nav className="hidden md:flex items-center gap-6">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `text-sm font-sans transition-colors relative py-1.5 ${
                    isActive
                      ? 'text-[var(--text)] font-medium border-b-2 border-[var(--accent)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Bên phải: Số dư ETH, Chip Mạng & Ví */}
        <div className="flex items-center gap-3">
          {address ? (
            <div className="flex items-center gap-2">
              {/* Số dư ETH */}
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-[var(--panel)] border border-[var(--line)] rounded text-xs">
                <span className="text-[var(--muted)]">Số dư:</span>
                <span className="tabular font-mono text-[var(--text)] font-medium">{balanceEth ?? '—'} ETH</span>
              </div>

              {/* Chip Mạng */}
              {isWrongNetwork ? (
                <button
                  onClick={() => switchNetwork()}
                  className="px-2.5 py-1 bg-[rgba(245,194,107,0.15)] text-[var(--warn)] border border-[rgba(245,194,107,0.3)] rounded text-xs font-medium hover:bg-[rgba(245,194,107,0.25)] transition-colors"
                >
                  Sai mạng — Chuyển mạng ({ACTIVE_NETWORK.name})
                </button>
              ) : (
                <div className="hidden lg:flex items-center gap-1.5 px-2 py-1 bg-[var(--panel)] border border-[var(--line)] rounded text-xs text-[var(--muted)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--up)]" />
                  <span>{ACTIVE_NETWORK.name}</span>
                </div>
              )}

              {/* Chip Địa chỉ Ví & Nút Thao tác */}
              <div className="flex items-center bg-[var(--panel)] border border-[var(--line)] rounded overflow-hidden">
                <button
                  onClick={copyAddress}
                  title="Sao chép địa chỉ ví"
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-[var(--text)] hover:bg-[var(--raised)] transition-colors"
                >
                  <span className="tabular font-mono">{shortAddr(address)}</span>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--up)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--muted)]" />
                  )}
                </button>
                <div className="w-[1px] h-4 bg-[var(--line)]" />
                <button
                  onClick={disconnect}
                  title="Ngắt kết nối ví"
                  className="p-1.5 text-[var(--muted)] hover:text-[var(--down)] hover:bg-[var(--raised)] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={connect}
              disabled={isConnecting}
              className="btn-primary text-xs py-1.5 px-3 min-h-[36px]"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{isConnecting ? 'Đang kết nối...' : 'Kết nối ví'}</span>
            </button>
          )}

          {/* Nút Toggle Mobile Menu */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-1.5 text-[var(--muted)] hover:text-[var(--text)] border border-[var(--line)] bg-[var(--panel)] rounded"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Menu thả xuống trên thiết bị di động */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[var(--panel)] border-b border-[var(--line)] px-4 py-3 space-y-2">
          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block text-sm py-2 px-3 rounded transition-colors ${
                  isActive
                    ? 'bg-[var(--raised)] text-[var(--accent)] font-medium'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)]'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
          {address && (
            <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between text-xs text-[var(--muted)] px-3">
              <span>Số dư:</span>
              <span className="tabular font-mono text-[var(--text)]">{balanceEth ?? '—'} ETH</span>
            </div>
          )}
        </div>
      )}
    </header>
  )
}
