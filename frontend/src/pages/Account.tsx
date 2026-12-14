import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Database,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useAuth, type AuthUser } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useI18n, type TranslateFn } from '../i18n'
import { errorText } from '../lib/errorText'
import { shortAddr } from '../lib/format'
import { getMyKyc, type KycStatus, type MyKyc } from '../lib/kycApi'
import { GitHubLogo, GoogleLogo } from '../components/OAuthButtons'
import ModalDialog from '../components/ModalDialog'
import TwoFactorSection from '../components/TwoFactorSection'
import KycSection from '../components/KycSection'
import EmailKycLevel1Section from '../components/EmailKycLevel1Section'
import OAuthLinksSection from '../components/OAuthLinksSection'
import FiatOrdersSection from '../components/FiatOrdersSection'
import ShopOrdersSection from '../components/ShopOrdersSection'

type AccountTab = 'bao-mat' | 'xac-minh' | 'don-hang' | 'du-lieu'

const TAB_IDS: ReadonlyArray<AccountTab> = ['bao-mat', 'xac-minh', 'don-hang', 'du-lieu']

const VALID_TABS = new Set<AccountTab>(TAB_IDS)

function isAccountTab(value: string | null): value is AccountTab {
  return value !== null && VALID_TABS.has(value as AccountTab)
}

function getTabLabel(tab: AccountTab, t: TranslateFn): string {
  switch (tab) {
    case 'bao-mat':
      return t('account.tabSecurityLogin')
    case 'xac-minh':
      return t('account.tabVerify')
    case 'don-hang':
      return t('account.tabOrders')
    case 'du-lieu':
      return t('account.tabDataAccount')
  }
}

function getOAuthPrimaryProvider(user: AuthUser): 'google' | 'github' | null {
  if (user.oauthProviders?.google?.linked) return 'google'
  if (user.oauthProviders?.github?.linked) return 'github'
  return null
}

function getOAuthTitle(user: AuthUser, t: TranslateFn): string {
  const names: string[] = []
  if (user.oauthProviders?.google?.linked) names.push('Google')
  if (user.oauthProviders?.github?.linked) names.push('GitHub')
  const providerLabel = names.length > 0 ? names.join(', ') : t('account.kindOAuthShort')
  const email =
    user.email ||
    user.oauthProviders?.google?.email ||
    user.oauthProviders?.github?.email ||
    null
  if (email) return `${providerLabel} · ${email}`
  if (user.displayName) return `${providerLabel} · ${user.displayName}`
  return user.username ? `${providerLabel} · ${user.username}` : providerLabel
}

function getAccountKindSubtitle(user: AuthUser, t: TranslateFn): string {
  if (user.kind === 'wallet') return t('account.kindWalletSub')
  if (user.kind === 'password') return t('account.kindPassword')
  const names: string[] = []
  if (user.oauthProviders?.google?.linked) names.push('Google')
  if (user.oauthProviders?.github?.linked) names.push('GitHub')
  return names.length > 0
    ? t('account.kindOAuthProviders', { providers: names.join(' / ') })
    : t('account.kindOAuthFallback')
}

function getKycBadge(status: KycStatus, t: TranslateFn): { label: string; className: string } {
  switch (status) {
    case 'approved':
      return { label: t('account.kycBadgeApproved'), className: 'badge badge-up' }
    case 'pending':
      return { label: t('account.kycBadgePending'), className: 'badge badge-warn' }
    case 'rejected':
      return { label: t('account.kycBadgeRejected'), className: 'badge badge-down' }
    default:
      return { label: t('account.kycBadgeNone'), className: 'badge badge-warn' }
  }
}

export default function Account() {
  const { t, formatDate } = useI18n()
  const { status, user, logout, deleteAccount } = useAuth()
  const { address, kycRequired } = useWallet()
  const { config } = useRuntimeConfig()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const [loggingOut, setLoggingOut] = useState(false)
  const [copiedWallet, setCopiedWallet] = useState(false)
  const [kycStatus, setKycStatus] = useState<KycStatus | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [xoaInput, setXoaInput] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)

  const tabButtonRefs = useRef<Record<AccountTab, HTMLButtonElement | null>>({
    'bao-mat': null,
    'xac-minh': null,
    'don-hang': null,
    'du-lieu': null,
  })
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    document.title = t('account.pageTitle')
  }, [t])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  // Tương thích liên kết cũ: ?oauth_linked, ?oauth_error, #oauth-links, #email-kyc, #kyc, #my-vnd-orders
  const rawTabParam = searchParams.get('tab')
  const hasOAuthReturn =
    Boolean(searchParams.get('oauth_linked')) || Boolean(searchParams.get('oauth_error'))

  let activeTab: AccountTab = 'bao-mat'
  if (hasOAuthReturn) {
    activeTab = 'bao-mat'
  } else if (isAccountTab(rawTabParam)) {
    activeTab = rawTabParam
  } else if (location.hash === '#email-kyc' || location.hash === '#kyc') {
    activeTab = 'xac-minh'
  } else if (location.hash === '#my-vnd-orders' || location.hash === '#fiat-orders') {
    activeTab = 'don-hang'
  } else if (location.hash === '#oauth-links') {
    activeTab = 'bao-mat'
  }

  // Tab đã mở thì giữ trong DOM, chỉ ẩn đi: chuyển tab không làm mất mã khôi phục 2FA đang hiện,
  // bước quét QR, mã OTP email đang chờ hay form KYC đang điền.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<AccountTab>>(() => new Set([activeTab]))
  if (!visitedTabs.has(activeTab)) {
    setVisitedTabs(new Set([...visitedTabs, activeTab]))
  }

  useEffect(() => {
    if (hasOAuthReturn) return
    if (isAccountTab(rawTabParam)) return
    let mapped: AccountTab | null = null
    if (location.hash === '#oauth-links') mapped = 'bao-mat'
    else if (location.hash === '#email-kyc' || location.hash === '#kyc') mapped = 'xac-minh'
    else if (location.hash === '#my-vnd-orders' || location.hash === '#fiat-orders')
      mapped = 'don-hang'
    if (mapped) {
      const next = new URLSearchParams(searchParams)
      next.set('tab', mapped)
      setSearchParams(next, { replace: true })
    }
  }, [hasOAuthReturn, location.hash, rawTabParam, searchParams, setSearchParams])

  const selectTab = useCallback(
    (nextTab: AccountTab, focusButton = false) => {
      // Không thêm mục lịch sử khi bấm lại tab đang mở; phím mũi tên thay mục hiện tại thay vì
      // thêm mục mới, để nút Back quay về trang trước chứ không lùi từng tab.
      if (nextTab !== activeTab) {
        const next = new URLSearchParams(searchParams)
        next.set('tab', nextTab)
        setSearchParams(next, { replace: focusButton })
      }
      if (focusButton) {
        window.requestAnimationFrame(() => {
          tabButtonRefs.current[nextTab]?.focus()
        })
      }
    },
    [activeTab, searchParams, setSearchParams],
  )

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null
    if (e.key === 'ArrowRight') {
      targetIndex = (index + 1) % TAB_IDS.length
    } else if (e.key === 'ArrowLeft') {
      targetIndex = (index - 1 + TAB_IDS.length) % TAB_IDS.length
    } else if (e.key === 'Home') {
      targetIndex = 0
    } else if (e.key === 'End') {
      targetIndex = TAB_IDS.length - 1
    }
    if (targetIndex !== null) {
      e.preventDefault()
      selectTab(TAB_IDS[targetIndex], true)
    }
  }

  const appliesKyc = Boolean(kycRequired && user?.kind === 'wallet')

  useEffect(() => {
    if (status !== 'authenticated' || !appliesKyc) {
      setKycStatus(null)
      return
    }
    let cancelled = false
    void getMyKyc()
      .then((data) => {
        if (!cancelled) setKycStatus(data.status)
      })
      .catch(() => {
        // Bỏ qua lỗi thoáng qua; KycSection sẽ hiển thị lỗi chi tiết ở tab Xác minh
      })
    return () => {
      cancelled = true
    }
  }, [status, appliesKyc, user?.id])

  const handleKycStatusChange = useCallback((nextKyc: MyKyc) => {
    setKycStatus(nextKyc.status)
  }, [])

  if (status === 'anonymous') {
    // Giữ cả tab và tham số (ví dụ ?tab=xac-minh) để đăng nhập xong quay về đúng chỗ.
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    )
  }

  const handleCopyWallet = async () => {
    if (!user?.address) return
    try {
      await navigator.clipboard.writeText(user.address)
      setCopiedWallet(true)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedWallet(false)
      }, 2000)
    } catch {
      // Trình duyệt chặn clipboard
    }
  }

  const handleLogout = async () => {
    setActionError(null)
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (err) {
      setActionError(errorText(err, t, 'account.logoutFailed'))
    } finally {
      setLoggingOut(false)
    }
  }

  const expectedBackendConfirm =
    user?.kind === 'wallet' ? (user.address ?? '') : (user?.username ?? '')
  const confirmWord = t('account.deleteConfirmWord')
  const xoaMatched = xoaInput.trim().toUpperCase() === confirmWord

  const handleDelete = async () => {
    if (!xoaMatched || !expectedBackendConfirm || deleting) return
    setModalError(null)
    setDeleting(true)
    try {
      await deleteAccount(expectedBackendConfirm)
      setDeleteOpen(false)
      navigate('/', { replace: true })
    } catch (err) {
      setModalError(errorText(err, t, 'account.deleteFailed'))
    } finally {
      setDeleting(false)
    }
  }

  const emailFeatureEnabled = config?.features.email !== false
  const walletMismatch =
    user?.kind === 'wallet' &&
    Boolean(address) &&
    Boolean(user.address) &&
    address!.toLowerCase() !== user.address!.toLowerCase()

  const todoItems: Array<{ id: string; text: string; actionLabel: string; tab: AccountTab }> = []
  if (user) {
    if (!user.twoFactorEnabled) {
      todoItems.push({
        id: '2fa',
        text: t('account.todo2faText'),
        actionLabel: t('account.todo2faAction'),
        tab: 'bao-mat',
      })
    }
    if (emailFeatureEnabled && !user.emailVerified) {
      todoItems.push({
        id: 'email',
        text: t('account.todoEmailText'),
        actionLabel: t('account.todoVerifyAction'),
        tab: 'xac-minh',
      })
    }
    if (appliesKyc && kycStatus !== null && kycStatus !== 'approved') {
      todoItems.push({
        id: 'kyc',
        text: t('account.todoKycText'),
        actionLabel:
          kycStatus === 'pending' ? t('account.todoKycViewAction') : t('account.todoVerifyAction'),
        tab: 'xac-minh',
      })
    }
  }

  const oauthIconProvider = user && user.kind === 'oauth' ? getOAuthPrimaryProvider(user) : null
  const kycBadgeInfo = appliesKyc && kycStatus ? getKycBadge(kycStatus, t) : null

  return (
    <div className="max-w-3xl mx-auto w-full px-3 sm:px-5 py-8 space-y-5 text-left">
      <header className="border-b border-[var(--line)] pb-4 space-y-1">
        <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
          {t('account.headingShort')}
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          {t('account.headerSubtitle')}
        </p>
      </header>

      {status === 'loading' ? (
        <section className="panel-surface p-5 space-y-3" aria-busy="true">
          <div className="h-6 w-1/2 skeleton-shimmer rounded-[6px]" />
          <div className="h-4 w-2/3 skeleton-shimmer rounded-[6px]" />
          <div className="h-8 w-full skeleton-shimmer rounded-[6px]" />
        </section>
      ) : status === 'unavailable' || !user ? (
        <section className="panel-surface p-5">
          <p className="text-sm text-[var(--muted)]">{t('account.loginDisabledNotice')}</p>
        </section>
      ) : (
        <>
          {actionError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]"
            >
              {actionError}
            </div>
          )}

          {/* 4.1 Thẻ tổng quan */}
          <section className="panel-surface p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2.5 min-w-0">
                {/* Dòng 1: Icon + tên hiển thị */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="w-9 h-9 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center shrink-0">
                    {user.kind === 'wallet' ? (
                      <Wallet size={18} className="text-[var(--accent)]" aria-hidden="true" />
                    ) : user.kind === 'password' ? (
                      <KeyRound size={18} className="text-[var(--accent)]" aria-hidden="true" />
                    ) : oauthIconProvider === 'github' ? (
                      <GitHubLogo size={18} />
                    ) : (
                      <GoogleLogo size={18} />
                    )}
                  </div>

                  {user.kind === 'wallet' ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="font-mono tabular text-base font-semibold text-[var(--text)]"
                        title={user.address ?? undefined}
                      >
                        {shortAddr(user.address ?? '')}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyWallet()}
                        className="btn-secondary py-1 px-2.5 min-h-[28px] text-xs"
                        aria-label={t('account.copyWalletAria')}
                      >
                        {copiedWallet ? (
                          <>
                            <Check size={13} className="text-[var(--up)]" aria-hidden="true" />
                            <span className="text-[var(--up)]">{t('common.copiedShort')}</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} aria-hidden="true" />
                            <span>{t('common.copy')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <span className="font-sans text-base font-semibold text-[var(--text)] break-all">
                      {user.kind === 'password' ? user.username : getOAuthTitle(user, t)}
                    </span>
                  )}

                  {user.isAdmin && (
                    <span className="badge badge-accent">{t('account.adminBadge')}</span>
                  )}
                </div>

                {/* Dòng 2: Loại tài khoản · Tham gia */}
                <p className="text-xs text-[var(--muted)]">
                  {getAccountKindSubtitle(user, t)} · {t('account.joinedLabel')}{' '}
                  <span className="tabular font-mono">
                    {formatDate(user.createdAt, {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: 'numeric',
                      month: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </p>

                {/* Hàng nhãn trạng thái */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => selectTab('bao-mat')}
                    className={`${
                      user.twoFactorEnabled ? 'badge badge-up' : 'badge badge-warn'
                    } cursor-pointer hover:opacity-90 transition-opacity`}
                  >
                    {user.twoFactorEnabled ? t('account.badge2faOn') : t('account.badge2faOff')}
                  </button>

                  {emailFeatureEnabled && (
                    <button
                      type="button"
                      onClick={() => selectTab('xac-minh')}
                      className={`${
                        user.emailVerified ? 'badge badge-up' : 'badge badge-warn'
                      } cursor-pointer hover:opacity-90 transition-opacity`}
                    >
                      {user.emailVerified
                        ? t('account.badgeEmailVerified')
                        : t('account.badgeEmailUnverified')}
                    </button>
                  )}

                  {kycBadgeInfo && (
                    <button
                      type="button"
                      onClick={() => selectTab('xac-minh')}
                      className={`${kycBadgeInfo.className} cursor-pointer hover:opacity-90 transition-opacity`}
                    >
                      {kycBadgeInfo.label}
                    </button>
                  )}
                </div>
              </div>

              {/* Bên phải: chỉ có nút Đăng xuất */}
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={loggingOut}
                  className="btn-secondary w-full sm:w-auto"
                >
                  {loggingOut ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut size={14} aria-hidden="true" />
                  )}
                  <span>{loggingOut ? t('account.loggingOutBtn') : t('account.logoutBtn')}</span>
                </button>
              </div>
            </div>

            {/* Cảnh báo khi ví MetaMask đang chọn khác ví đăng nhập */}
            {walletMismatch && address && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
              >
                <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  {t('account.walletMismatchPrefix')}
                  <span className="font-mono tabular">{shortAddr(address)}</span>
                  {t('account.walletMismatchSuffix')}
                </p>
              </div>
            )}
          </section>

          {/* 4.2 Thẻ Việc nên làm */}
          {todoItems.length > 0 && (
            <section className="panel-surface p-4 space-y-3">
              <h2 className="font-sans font-semibold text-sm text-[var(--text)]">
                {t('account.todoHeading')}
              </h2>
              <ul className="divide-y divide-[var(--line)]">
                {todoItems.slice(0, 3).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs"
                  >
                    <span className="text-[var(--text)] leading-relaxed">{item.text}</span>
                    <button
                      type="button"
                      onClick={() => selectTab(item.tab)}
                      className="btn-secondary py-1 px-3 min-h-[30px] text-xs shrink-0"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 4.3 Thanh tab + nội dung */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label={t('account.tablistAria')}
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[var(--raised)] p-1 rounded-[8px] border border-[var(--line)]"
            >
              {TAB_IDS.map((tabId, index) => {
                const selected = activeTab === tabId
                const Icon =
                  tabId === 'bao-mat'
                    ? Shield
                    : tabId === 'xac-minh'
                      ? ShieldCheck
                      : tabId === 'don-hang'
                        ? ShoppingBag
                        : Database
                return (
                  <button
                    key={tabId}
                    ref={(el) => {
                      tabButtonRefs.current[tabId] = el
                    }}
                    type="button"
                    role="tab"
                    id={`account-tab-${tabId}`}
                    aria-selected={selected}
                    aria-controls={`account-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectTab(tabId)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-180 cursor-pointer ${
                      selected
                        ? 'bg-[var(--panel)] text-[var(--text)] border border-[var(--edge)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)] border border-transparent'
                    }`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{getTabLabel(tabId, t)}</span>
                  </button>
                )
              })}
            </div>

            <div
              role="tabpanel"
              id="account-panel-bao-mat"
              aria-labelledby="account-tab-bao-mat"
              hidden={activeTab !== 'bao-mat'}
              className="space-y-5"
            >
              {visitedTabs.has('bao-mat') && (
                <>
                    <OAuthLinksSection />
                    <TwoFactorSection />
                </>
              )}
            </div>

            <div
              role="tabpanel"
              id="account-panel-xac-minh"
              aria-labelledby="account-tab-xac-minh"
              hidden={activeTab !== 'xac-minh'}
              className="space-y-5"
            >
              {visitedTabs.has('xac-minh') && (
                <>
                    {emailFeatureEnabled && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] px-1">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] font-mono">
                            1
                          </span>
                          <span>{t('account.verifyLevel1Heading')}</span>
                        </div>
                        <EmailKycLevel1Section />
                      </div>
                    )}
    
                    {kycRequired && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] px-1">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] font-mono">
                            2
                          </span>
                          <span>{t('account.verifyLevel2Heading')}</span>
                        </div>
                        <KycSection onStatusChange={handleKycStatusChange} />
                      </div>
                    )}
                </>
              )}
            </div>

            <div
              role="tabpanel"
              id="account-panel-don-hang"
              aria-labelledby="account-tab-don-hang"
              hidden={activeTab !== 'don-hang'}
              className="space-y-5"
            >
              {visitedTabs.has('don-hang') && (
                <>
                    <ShopOrdersSection />
                    <FiatOrdersSection />
                </>
              )}
            </div>

            <div
              role="tabpanel"
              id="account-panel-du-lieu"
              aria-labelledby="account-tab-du-lieu"
              hidden={activeTab !== 'du-lieu'}
              className="space-y-5"
            >
              {visitedTabs.has('du-lieu') && (
                <>
                    <section className="panel-surface p-5 space-y-4 text-xs">
                      <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                        {t('account.dataLegalHeading')}
                      </h2>
    
                      <p className="text-[var(--muted)] leading-relaxed">
                        {t('account.consentAcceptedPrefix', {
                          terms: user.consent.terms,
                          privacy: user.consent.privacy,
                        })}
                        <span className="tabular font-mono text-[var(--text)]">
                          {formatDate(user.consent.at)}
                        </span>
                        .
                      </p>
    
                      <div className="flex flex-wrap gap-4 pt-1">
                        <Link to="/privacy" className="text-[var(--accent)] hover:underline">
                          {t('account.viewPrivacyLink')}
                        </Link>
                        <Link to="/support" className="text-[var(--accent)] hover:underline">
                          {t('account.supportCenterLink')}
                        </Link>
                        {user.isAdmin && (
                          <Link to="/admin/moderation" className="text-[var(--accent)] hover:underline">
                            {t('account.moderationLink')}
                          </Link>
                        )}
                      </div>
                    </section>
    
                    <section className="panel-surface p-5 border border-[var(--down-border)] space-y-3 text-xs">
                      <div className="flex items-center gap-2">
                        <Trash2 size={16} className="text-[var(--down)] shrink-0" aria-hidden="true" />
                        <h2 className="font-sans font-semibold text-base text-[var(--down)]">
                          {t('account.dangerZoneHeading')}
                        </h2>
                      </div>
    
                      <div className="space-y-1.5">
                        <h3 className="font-medium text-sm text-[var(--text)]">
                          {t('account.deleteAccountTitle')}
                        </h3>
                        <p className="text-[var(--muted)] leading-relaxed">
                          {t('account.deleteAccountDesc')}
                        </p>
                        <p className="text-[var(--warn)] leading-relaxed">
                          {t('account.deleteAccountShopWarn')}
                        </p>
                      </div>
    
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setXoaInput('')
                            setModalError(null)
                            setDeleteOpen(true)
                          }}
                          className="btn-danger"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span>{t('account.deleteAccountOpenBtn')}</span>
                        </button>
                      </div>
                    </section>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <ModalDialog
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        disableClose={deleting}
        title={t('account.deleteAccountTitle')}
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            {t('account.deleteAccountModalBody')}
          </p>

          {modalError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {modalError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="delete-confirm-xoa" className="block font-medium text-[var(--text)]">
              {t('account.deleteConfirmPrefix')}
              <span className="font-mono text-[var(--down)]">{confirmWord}</span>
              {t('account.deleteConfirmSuffix')}
            </label>
            <input
              id="delete-confirm-xoa"
              data-autofocus
              type="text"
              autoComplete="off"
              placeholder={confirmWord}
              value={xoaInput}
              disabled={deleting}
              onChange={(e) => setXoaInput(e.target.value)}
              className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] focus:border-[var(--down)] transition-colors duration-180"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              className="btn-secondary flex-1"
            >
              {t('account.deleteCancelBtn')}
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={!xoaMatched || deleting}
              className="btn-danger flex-1"
            >
              {deleting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{t('account.deletingAccountBtn')}</span>
                </>
              ) : (
                <span>{t('account.deleteConfirmBtn')}</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
