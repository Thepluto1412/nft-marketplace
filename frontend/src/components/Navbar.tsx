import { useState, useEffect, useRef } from 'react'
import { NavLink, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Wallet,
  Menu,
  X,
  Copy,
  Check,
  LogOut,
  Search,
  ChevronDown,
  ExternalLink,
  Briefcase,
  UserRound,
} from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { shortAddr } from '../lib/format'

function LanguageSwitch({ mobile = false }: { mobile?: boolean }) {
  const { lang, setLang } = useI18n()
  const btnBase = mobile
    ? 'min-h-[44px] min-w-[44px] px-3 text-xs font-mono font-medium transition-colors duration-180 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
    : 'h-full px-2 text-[11px] font-mono font-medium transition-colors duration-180 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'

  return (
    <div
      role="group"
      aria-label="Ngôn ngữ / Language"
      className={`inline-flex items-center rounded-[6px] border border-[var(--edge)] bg-[var(--panel)] overflow-hidden shrink-0 ${
        mobile ? 'h-[44px]' : 'h-9'
      }`}
    >
      <button
        type="button"
        aria-pressed={lang === 'vi'}
        aria-label="Tiếng Việt"
        onClick={() => setLang('vi')}
        className={`${btnBase} ${
          lang === 'vi'
            ? 'bg-[var(--raised)] text-[var(--text)] font-semibold'
            : 'text-[var(--muted)] hover:text-[var(--text)]'
        }`}
      >
        VI
      </button>
      <span className="w-px h-4 bg-[var(--hairline)]" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={lang === 'en'}
        aria-label="English"
        onClick={() => setLang('en')}
        className={`${btnBase} ${
          lang === 'en'
            ? 'bg-[var(--raised)] text-[var(--text)] font-semibold'
            : 'text-[var(--muted)] hover:text-[var(--text)]'
        }`}
      >
        EN
      </button>
    </div>
  )
}

export default function Navbar() {
  const { t } = useI18n()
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
  const { status: authStatus, user: authUser } = useAuth()
  const { owner } = useMarketplaceConfig()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [walletMenuOpen, setWalletMenuOpen] = useState(false)
  const [localSearch, setLocalSearch] = useState('')

  const searchInputRef = useRef<HTMLInputElement>(null)
  const walletMenuRef = useRef<HTMLDivElement>(null)

  const hasInjectedWallet = Boolean(getInjectedEthereum())
  const isOwner = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase(),
  )
  // "Quản trị" hiện khi ví đang chọn là chủ sàn (thao tác hợp đồng)
  // hoặc tài khoản đăng nhập là quản trị viên (kiểm duyệt)
  const showAdminLink = isOwner || Boolean(authUser?.isAdmin)
  const authLabel =
    authUser && authUser.kind !== 'wallet'
      ? (authUser.displayName || authUser.username || '')
      : authUser?.address
      ? shortAddr(authUser.address)
      : ''
  const authTitle =
    authUser?.kind === 'password'
      ? t('nav.accountTitlePassword', { username: authUser.username ?? '' })
      : authUser?.kind === 'oauth'
      ? t('nav.accountTitleOAuth', { name: authUser.displayName || authUser.username || '' })
      : authUser?.kind === 'wallet'
      ? t('nav.accountTitleWallet', { address: authUser.address ?? '' })
      : ''

  const isDeskRoute = location.pathname === '/'
  const searchValue = isDeskRoute ? (searchParams.get('q') ?? '') : localSearch

  const updateSearch = (nextVal: string) => {
    if (isDeskRoute) {
      const next = new URLSearchParams(searchParams)
      if (nextVal) {
        next.set('q', nextVal)
      } else {
        next.delete('q')
      }
      setSearchParams(next, { replace: true })
    } else {
      setLocalSearch(nextVal)
    }
  }

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isDeskRoute) {
      const trimmed = localSearch.trim()
      navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/')
    }
  }

  // Phím tắt toàn cục "/" focus ô tìm kiếm, "Esc" xóa tìm kiếm / đóng menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const isInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)

      if (e.key === '/' && !isInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
        return
      }

      if (e.key === 'Escape') {
        if (walletMenuOpen) {
          setWalletMenuOpen(false)
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false)
        }
        if (document.activeElement === searchInputRef.current) {
          if (searchValue) {
            updateSearch('')
          } else {
            searchInputRef.current?.blur()
          }
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // Đóng dropdown ví khi bấm ra ngoài
  useEffect(() => {
    if (!walletMenuOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (walletMenuRef.current && !walletMenuRef.current.contains(e.target as Node)) {
        setWalletMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [walletMenuOpen])

  const navLinks = [
    { to: '/', label: t('nav.gallery'), end: true },
    { to: '/shop', label: t('nav.vndShop'), end: false },
    { to: '/portfolio', label: t('nav.myNfts'), end: false },
    { to: '/activity', label: t('nav.activity'), end: false },
    { to: '/guide', label: t('nav.guide'), end: false },
    ...(showAdminLink ? [{ to: '/admin', label: t('nav.admin'), end: false }] : []),
  ]

  return (
    <header className="sticky top-0 z-40 h-14 bg-[var(--base)] border-b border-[var(--hairline)]">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-full flex items-center justify-between gap-3">
        {/* Trái: Wordmark + Điều hướng */}
        <div className="flex items-center gap-5 lg:gap-7 min-w-0">
          <Link
            to="/"
            className="flex items-center gap-2 shrink-0 group rounded px-1 py-1"
            aria-label={t('nav.homeAria')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <polygon points="8,1 15,8 8,15 1,8" fill="var(--accent)" />
            </svg>
            <span className="font-sans font-semibold text-base tracking-[-0.01em] text-[var(--text)] group-hover:text-[var(--accent)] transition-colors duration-180">
              Atalier
            </span>
          </Link>

          <nav aria-label={t('nav.mainNavAria')} className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `px-2.5 py-1.5 rounded-[6px] text-[13px] font-sans transition-colors duration-180 whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--text)] font-medium bg-[var(--raised)] border border-[var(--edge)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel)] border border-transparent'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Giữa/Phải: Tìm kiếm (/), Ngôn ngữ, Network pill, Nút ví */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-1 md:flex-initial justify-end min-w-0">
          {/* Ô tìm kiếm phím "/" */}
          <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-[220px] hidden sm:block">
            <Search
              size={14}
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchValue}
              onChange={(e) => updateSearch(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              aria-label={t('nav.searchAria')}
              className="w-full h-9 pl-8 pr-8 bg-[var(--panel)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
            />
            {searchValue ? (
              <button
                type="button"
                onClick={() => updateSearch('')}
                aria-label={t('nav.clearSearchAria')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)] p-0.5 transition-colors duration-180 cursor-pointer"
              >
                <X size={13} />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[var(--muted)] bg-[var(--raised)] px-1.5 py-0.5 rounded border border-[var(--hairline)] pointer-events-none"
              >
                /
              </kbd>
            )}
          </form>

          {/* Chuyển ngôn ngữ VI | EN (máy tính) */}
          <div className="hidden md:inline-flex">
            <LanguageSwitch />
          </div>

          {/* Network Pill */}
          {address && isWrongNetwork ? (
            <button
              type="button"
              onClick={() => switchNetwork()}
              className="h-9 px-2.5 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[rgb(245_194_107_/_0.2)] transition-colors duration-180 cursor-pointer whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-[var(--warn)] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {t('nav.switchToNetwork', { network: ACTIVE_NETWORK.name })}
              </span>
              <span className="sm:hidden">{t('nav.wrongNetworkShort')}</span>
            </button>
          ) : (
            <div
              title={t('nav.targetNetworkTitle', {
                network: ACTIVE_NETWORK.name,
                chainId: ACTIVE_NETWORK.chainId,
              })}
              className="hidden lg:inline-flex h-9 px-2.5 rounded-[6px] bg-[var(--panel)] border border-[var(--hairline)] text-xs text-[var(--text)] items-center gap-1.5 whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-[var(--up)] shrink-0" aria-hidden="true" />
              <span>{ACTIVE_NETWORK.name}</span>
            </div>
          )}

          {/* Tài khoản */}
          {authStatus === 'authenticated' && authUser ? (
            <Link
              to="/account"
              aria-label={t('nav.yourAccountAria')}
              title={authTitle}
              className="hidden sm:inline-flex h-9 px-2.5 rounded-[6px] bg-[var(--panel)] border border-[var(--edge)] hover:border-[var(--edge-hover)] text-xs text-[var(--text)] items-center gap-1.5 transition-colors duration-180 whitespace-nowrap"
            >
              <UserRound size={14} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className={authUser.kind === 'wallet' ? 'tabular font-mono' : ''}>
                {authLabel}
              </span>
            </Link>
          ) : authStatus === 'anonymous' ? (
            <Link
              to="/login"
              className="hidden sm:inline-flex btn-secondary text-xs h-9 px-3 whitespace-nowrap"
            >
              {t('nav.login')}
            </Link>
          ) : null}

          {/* Nút ví */}
          {!hasInjectedWallet && !address ? (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs h-9 px-3 whitespace-nowrap"
            >
              <span>{t('nav.installMetamask')}</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : address ? (
            <div className="relative" ref={walletMenuRef}>
              <button
                type="button"
                onClick={() => setWalletMenuOpen((o) => !o)}
                aria-expanded={walletMenuOpen}
                aria-haspopup="menu"
                title={t('nav.walletButtonTitle')}
                className="h-9 px-2.5 rounded-[6px] bg-[var(--panel)] border border-[var(--edge)] hover:border-[var(--edge-hover)] text-xs text-[var(--text)] inline-flex items-center gap-2 transition-colors duration-180 cursor-pointer"
              >
                <span className="tabular font-mono">{shortAddr(address)}</span>
                <ChevronDown size={13} className="text-[var(--muted)]" aria-hidden="true" />
              </button>

              {walletMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-60 bg-[var(--panel)] border border-[var(--hairline)] rounded-[10px] p-2 float-shadow z-50 space-y-1 anim-dialog-pop"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--hairline)]">
                    <div className="text-[11px] text-[var(--muted)]">{t('nav.walletBalance')}</div>
                    <div className="tabular font-mono text-sm font-semibold text-[var(--text)] mt-0.5">
                      {balanceEth ?? '—'} ETH
                    </div>
                  </div>

                  {authStatus === 'authenticated' && authUser && (
                    <div
                      className={`px-2.5 py-2 border-b border-[var(--hairline)] text-[11px] leading-relaxed ${
                        authUser.kind === 'wallet' &&
                        authUser.address?.toLowerCase() !== address.toLowerCase()
                          ? 'text-[var(--warn)]'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {authUser.kind === 'password' ? (
                        <>
                          {t('nav.walletNotePassword')}{' '}
                          <span className="text-[var(--text)]">{authUser.username}</span>.
                        </>
                      ) : authUser.address?.toLowerCase() === address.toLowerCase() ? (
                        t('nav.walletNoteSame')
                      ) : (
                        t('nav.walletNoteDifferent', { addr: shortAddr(authUser.address ?? '') })
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      copyAddress()
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] text-xs text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
                  >
                    <span>{copied ? t('nav.copiedAddress') : t('nav.copyAddress')}</span>
                    {copied ? (
                      <Check size={14} className="text-[var(--up)]" aria-hidden="true" />
                    ) : (
                      <Copy size={14} className="text-[var(--muted)]" aria-hidden="true" />
                    )}
                  </button>

                  <Link
                    to="/portfolio"
                    role="menuitem"
                    onClick={() => setWalletMenuOpen(false)}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] text-xs text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180"
                  >
                    <span>{t('nav.myNfts')}</span>
                    <Briefcase size={14} className="text-[var(--muted)]" aria-hidden="true" />
                  </Link>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWalletMenuOpen(false)
                      disconnect()
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] text-xs text-[var(--down)] hover:bg-[var(--down-soft)] transition-colors duration-180 cursor-pointer"
                  >
                    <span>{t('nav.disconnect')}</span>
                    <LogOut size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={connect}
              disabled={isConnecting}
              className="btn-primary text-xs h-9 px-3 whitespace-nowrap"
            >
              <Wallet size={14} aria-hidden="true" />
              <span>{isConnecting ? t('nav.connecting') : t('nav.connectWallet')}</span>
            </button>
          )}

          {/* Nút Menu Mobile */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] border border-[var(--edge)] bg-[var(--panel)] rounded-[6px] cursor-pointer"
            aria-label={mobileMenuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Menu thả xuống trên thiết bị di động */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[var(--panel)] border-b border-[var(--hairline)] px-4 py-3 space-y-2 float-shadow">
          <form onSubmit={handleSearchSubmit} className="relative sm:hidden pb-1">
            <Search
              size={14}
              aria-hidden="true"
              className="absolute left-2.5 top-[18px] -translate-y-1/2 text-[var(--muted)] pointer-events-none"
            />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => updateSearch(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              aria-label={t('nav.searchAria')}
              className="w-full h-10 pl-8 pr-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)]"
            />
          </form>

          {navLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block text-sm py-2.5 px-3 rounded-[6px] transition-colors ${
                  isActive
                    ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--edge)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)]'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}

          {authStatus === 'authenticated' && authUser ? (
            <Link
              to="/account"
              aria-label={t('nav.yourAccountAria')}
              title={authTitle}
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 text-sm py-2.5 px-3 rounded-[6px] text-[var(--text)] hover:bg-[var(--raised)] transition-colors"
            >
              <UserRound size={15} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className={authUser.kind === 'wallet' ? 'tabular font-mono' : ''}>
                {authLabel}
              </span>
            </Link>
          ) : authStatus === 'anonymous' ? (
            <Link
              to="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm py-2.5 px-3 rounded-[6px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors"
            >
              {t('nav.login')}
            </Link>
          ) : null}

          <div className="pt-2 border-t border-[var(--hairline)] flex items-center justify-between gap-2 text-xs text-[var(--muted)] px-1">
            <span>{t('nav.languageLabel')}</span>
            <LanguageSwitch mobile />
          </div>

          <div className="pt-2 border-t border-[var(--hairline)] flex items-center justify-between text-xs text-[var(--muted)] px-1">
            <span>{t('nav.networkLabel', { network: ACTIVE_NETWORK.name })}</span>
            {address && (
              <span className="tabular font-mono text-[var(--text)]">{balanceEth ?? '—'} ETH</span>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
