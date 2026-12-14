import { useEffect, useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { parseEther } from 'ethers'
import {
  ShieldAlert,
  Users,
  BadgeCheck,
  CreditCard,
  ShoppingBag,
  Pause,
  Play,
  Percent,
  Landmark,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  CheckCircle2,
  PauseCircle,
  AlertCircle,
  Wallet,
  FileCode2,
  Loader2,
} from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useAuth } from '../context/AuthContext'
import { useTx } from '../hooks/useTx'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE, dataSource, type AdminEvent } from '../data'
import { getWriteMarketContract } from '../chain/contracts'
import { decodeErrorText } from '../chain/errors'
import { ACTIVE_NETWORK, addrLink, txLink } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { formatFeePercent, splitFee } from '../lib/fee'
import { formatEthExact, shortAddr, timeAgo } from '../lib/format'
import { copyText } from '../lib/clipboard'
import TxStatusBanner from '../components/TxStatusBanner'
import ModalDialog from '../components/ModalDialog'
import Banner from '../components/Banner'

const PREVIEW_SALE_WEI = parseEther('0.01')
const IS_CONTRACTS_VERIFIED = import.meta.env.VITE_CONTRACTS_VERIFIED === 'true'

function validateFeeBps(raw: string): { bps: bigint | null; error: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { bps: null, error: 'Vui lòng nhập mức phí (0 – 1000 bps).' }
  }
  if (!/^\d+$/.test(trimmed)) {
    return { bps: null, error: 'Mức phí phải là số nguyên không âm (0 – 1000 bps).' }
  }
  const bps = BigInt(trimmed)
  if (bps > 1000n) {
    return { bps: null, error: 'Phí tối đa được phép là 1000 bps (10%).' }
  }
  return { bps, error: null }
}

function AdminEventBadge({ name }: { name: AdminEvent['name'] }) {
  if (name === 'FeeUpdated') {
    return (
      <span className="badge badge-accent shrink-0">
        <Percent size={12} aria-hidden="true" />
        <span>Đổi phí</span>
      </span>
    )
  }
  if (name === 'FeesWithdrawn') {
    return (
      <span className="badge badge-up shrink-0">
        <Landmark size={12} aria-hidden="true" />
        <span>Rút phí</span>
      </span>
    )
  }
  if (name === 'Paused') {
    return (
      <span className="badge badge-warn shrink-0">
        <Pause size={12} aria-hidden="true" />
        <span>Tạm dừng</span>
      </span>
    )
  }
  return (
    <span className="badge badge-up shrink-0">
      <Play size={12} aria-hidden="true" />
      <span>Mở lại</span>
    </span>
  )
}

function describeAdminEvent(evt: AdminEvent): string {
  if (evt.name === 'FeeUpdated' && evt.newFeeBps !== undefined) {
    return `Cập nhật phí sàn thành ${formatFeePercent(evt.newFeeBps)} (${evt.newFeeBps} bps)`
  }
  if (evt.name === 'FeesWithdrawn' && evt.amountWei !== undefined) {
    const recipient = evt.to ? ` về ${shortAddr(evt.to)}` : ''
    return `Rút ${formatEthExact(evt.amountWei)} ETH phí sàn${recipient}`
  }
  if (evt.name === 'Paused') {
    return evt.account ? `Tạm dừng sàn bởi ${shortAddr(evt.account)}` : 'Tạm dừng sàn'
  }
  if (evt.name === 'Unpaused') {
    return evt.account ? `Mở lại sàn bởi ${shortAddr(evt.account)}` : 'Mở lại sàn'
  }
  return evt.name
}

export default function Admin() {
  const { status: authStatus, user: authUser, logout } = useAuth()
  const navigate = useNavigate()
  const [modLogoutBusy, setModLogoutBusy] = useState(false)
  const [modLogoutError, setModLogoutError] = useState<string | null>(null)
  const {
    signer,
    address,
    isWrongNetwork,
    isConnecting,
    kycRequired,
    connect,
    switchNetwork,
  } = useWallet()
  const {
    owner,
    feeBps,
    feePercent,
    paused,
    accumulatedFeesWei,
    loading: configLoading,
    error: configError,
    refresh,
  } = useMarketplaceConfig()
  const { config: runtimeConfig } = useRuntimeConfig()
  const isVerified = runtimeConfig ? runtimeConfig.contractsVerified : IS_CONTRACTS_VERIFIED

  const pauseTx = useTx()
  const feeTx = useTx()
  const withdrawFeesTx = useTx()

  const [feeInput, setFeeInput] = useState('')
  const [feeDirty, setFeeDirty] = useState(false)
  const [feeSubmitAttempted, setFeeSubmitAttempted] = useState(false)
  const [pauseModalOpen, setPauseModalOpen] = useState(false)

  const [adminEvents, setAdminEvents] = useState<AdminEvent[]>([])
  const [loadingEvents, setLoadingEvents] = useState(true)
  const [eventsError, setEventsError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const hasInjected = Boolean(getInjectedEthereum())
  const isOwner = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase(),
  )
  const canOperate = isOwner && Boolean(signer) && !isWrongNetwork

  const loadAdminEvents = useCallback(async () => {
    setLoadingEvents(true)
    setEventsError(null)
    try {
      const evts = await dataSource.getAdminEvents(25)
      setAdminEvents(evts)
    } catch (err) {
      setEventsError(decodeErrorText(err))
    } finally {
      setLoadingEvents(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Quản trị — Atalier'
    void loadAdminEvents()
    const unsub = dataSource.subscribe(() => {
      void loadAdminEvents()
    })
    return unsub
  }, [loadAdminEvents])

  // Đồng bộ giá trị ban đầu từ chuỗi vào ô nhập & thanh trượt khi chưa chỉnh sửa
  useEffect(() => {
    if (feeBps !== null && !feeDirty) {
      setFeeInput(String(feeBps))
    }
  }, [feeBps, feeDirty])

  const copyAddress = (key: string, value: string) => {
    if (!value) return
    void copyText(value).then((ok) => {
      if (!ok) return
      setCopiedKey(key)
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 1800)
    })
  }

  const handleModLogout = async () => {
    setModLogoutError(null)
    setModLogoutBusy(true)
    try {
      await logout()
      navigate('/login?next=/admin/moderation')
    } catch (err) {
      setModLogoutError(err instanceof Error ? err.message : 'Không thể đăng xuất.')
    } finally {
      setModLogoutBusy(false)
    }
  }

  const feeValidation = validateFeeBps(feeInput)
  const isOverLimit =
    /^\d+$/.test(feeInput.trim()) && BigInt(feeInput.trim()) > 1000n
  const visibleFeeError =
    isOverLimit || feeDirty || feeSubmitAttempted ? feeValidation.error : null

  const sliderValue =
    feeValidation.bps !== null
      ? Number(feeValidation.bps)
      : isOverLimit
      ? 1000
      : feeBps !== null
      ? Number(feeBps)
      : 0

  const previewBps = feeValidation.bps ?? feeBps
  const previewSplit =
    previewBps !== null ? splitFee(PREVIEW_SALE_WEI, previewBps) : null

  // 1. Cập nhật phí sàn
  const handleSetFee = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeeSubmitAttempted(true)
    if (!canOperate || !signer) return

    const check = validateFeeBps(feeInput)
    if (check.bps === null) return

    const targetBps = check.bps
    const mkt = getWriteMarketContract(signer)
    await feeTx.run(
      {
        contract: mkt,
        method: 'setFee',
        args: [targetBps],
      },
      {
        signingTitle: 'Cập nhật phí sàn',
        pendingTitle: 'Đang cập nhật phí sàn…',
        successTitle: 'Đã cập nhật phí sàn',
        successMessage: `Mức phí mới: ${formatFeePercent(targetBps)} (${String(targetBps)} bps).`,
        onConfirmed: async () => {
          setFeeDirty(false)
          setFeeSubmitAttempted(false)
          setFeeInput(String(targetBps))
          await refresh(false)
          await loadAdminEvents()
        },
      },
    )
  }

  // 2. Rút phí tích lũy
  const handleWithdrawFees = async () => {
    if (
      !canOperate ||
      !signer ||
      accumulatedFeesWei === null ||
      accumulatedFeesWei === 0n
    ) {
      return
    }
    const amountToWithdraw = accumulatedFeesWei
    const mkt = getWriteMarketContract(signer)

    await withdrawFeesTx.run(
      {
        contract: mkt,
        method: 'withdrawFees',
        args: [],
      },
      {
        signingTitle: 'Rút phí về ví owner',
        pendingTitle: 'Đang rút phí sàn về ví owner…',
        successTitle: `Đã rút ${formatEthExact(amountToWithdraw)} ETH phí sàn`,
        successMessage: 'Toàn bộ phí tích lũy đã được chuyển về ví chủ sàn.',
        onConfirmed: async () => {
          await refresh(false)
          await loadAdminEvents()
        },
      },
    )
  }

  // 3. Tạm dừng / Mở lại sàn (qua ModalDialog xác nhận)
  const handleConfirmTogglePause = async () => {
    if (!canOperate || !signer || paused === null) return
    const nextPaused = !paused
    const mkt = getWriteMarketContract(signer)

    await pauseTx.run(
      {
        contract: mkt,
        method: nextPaused ? 'pause' : 'unpause',
        args: [],
      },
      {
        signingTitle: nextPaused ? 'Tạm dừng sàn' : 'Mở lại sàn',
        pendingTitle: nextPaused ? 'Đang tạm dừng sàn…' : 'Đang mở lại sàn…',
        successTitle: nextPaused ? 'Đã tạm dừng sàn' : 'Đã mở lại sàn',
        successMessage: nextPaused
          ? 'Đã khóa chức năng niêm yết và mua; hủy niêm yết và rút tiền vẫn hoạt động.'
          : 'Hoạt động niêm yết và mua bán trên sàn đã được mở lại.',
        onConfirmed: async () => {
          setPauseModalOpen(false)
          await refresh(false)
          await loadAdminEvents()
        },
      },
    )
  }

  const myNftAddr = ACTIVE_NETWORK.myNftAddress
  const marketAddr = ACTIVE_NETWORK.marketAddress

  const contractRows = [
    { key: 'mynft', label: 'Hợp đồng MyNFT', value: myNftAddr },
    { key: 'market', label: 'Hợp đồng Marketplace', value: marketAddr },
    { key: 'owner', label: 'Chủ sàn (owner)', value: owner ?? '' },
  ]

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6 text-left">
      {/* Đầu trang */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="space-y-1">
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">
            Quản trị sàn
          </h1>
          <p className="text-xs text-[var(--muted)]">
            Thông số vận hành đọc trực tiếp từ hợp đồng Marketplace trên {ACTIVE_NETWORK.name}.
          </p>
          <p className="text-xs text-[var(--muted)] leading-relaxed max-w-2xl">
            Trang này có hai loại quyền. Quyền đổi phí, rút phí và tạm dừng sàn đi theo ví đang chọn trong MetaMask; hợp đồng tự kiểm tra, ví khác bấm sẽ bị từ chối. Quyền kiểm duyệt nội dung đi theo tài khoản đăng nhập; máy chủ chỉ mở cho tài khoản đăng nhập bằng ví chủ sàn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {address && isWrongNetwork && (
            <button
              type="button"
              onClick={() => switchNetwork()}
              className="btn-warn"
            >
              Chuyển sang {ACTIVE_NETWORK.name}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void refresh(true).then(loadAdminEvents)
            }}
            disabled={configLoading || loadingEvents}
            className="btn-secondary"
          >
            <RefreshCw
              size={14}
              className={configLoading || loadingEvents ? 'animate-spin' : ''}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {DATA_SOURCE_MODE === 'api' &&
        authStatus === 'authenticated' &&
        authUser?.isAdmin &&
        !authUser.twoFactorEnabled && (
          <Banner
            variant="warning"
            action={
              <Link to="/account?tab=bao-mat" className="btn-secondary">
                Bật ở trang Tài khoản
              </Link>
            }
          >
            Tài khoản quản trị chưa bật xác thực hai lớp. Ai dùng được ví chủ sàn là vào được Giám sát an ninh, Quản lý người dùng và Kiểm duyệt nội dung.
          </Banner>
        )}

      {DATA_SOURCE_MODE === 'api' &&
        (authStatus === 'authenticated' && authUser?.isAdmin ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <Link
              to="/admin/moderation"
              className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
            >
              <div className="font-semibold text-sm text-[var(--text)]">Kiểm duyệt nội dung</div>
              <p className="text-xs text-[var(--muted)]">
                Báo cáo NFT vi phạm, yêu cầu hỗ trợ và NFT đã ẩn. Bạn đang đăng nhập bằng ví chủ sàn.
              </p>
            </Link>
            <Link
              to="/admin/security"
              className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                <ShieldAlert size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>Giám sát an ninh</span>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Xem tấn công bị phát hiện theo thời gian thực, đổi chế độ IDS/IPS, chặn hoặc bỏ chặn IP.
              </p>
            </Link>
            <Link
              to="/admin/users"
              className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                <Users size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>Quản lý người dùng</span>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Xem danh sách tài khoản, khóa hoặc mở khóa tài khoản vi phạm, xóa tài khoản và rà soát quyền truy cập.
              </p>
            </Link>
            {kycRequired && (
              <Link
                to="/admin/kyc"
                className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
              >
                <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                  <BadgeCheck size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <span>Xác minh KYC</span>
                </div>
                <p className="text-xs text-[var(--muted)]">
                  Duyệt hồ sơ xác minh độ tuổi (18+) của ví, từ chối hoặc thu hồi khi cần.
                </p>
              </Link>
            )}
            <Link
              to="/admin/fiat-orders"
              className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                <CreditCard size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>Đơn VND (thử nghiệm)</span>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Theo dõi đơn thanh toán VNPay / MoMo sandbox và đánh dấu hoàn tiền khi giao NFT không thành công.
              </p>
            </Link>
            <Link
              to="/admin/shop-orders"
              className="block panel-surface p-4 space-y-1 hover:border-[var(--edge)] transition-colors duration-180"
            >
              <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text)]">
                <ShoppingBag size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>Đơn Cửa hàng VND</span>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Đối soát chuyển khoản VietQR / SePay, xác nhận nhận tiền thủ công và đánh dấu hoàn tiền cho đơn Cửa hàng VND.
              </p>
            </Link>
          </div>
        ) : (
          <div className="panel-surface p-4 space-y-2">
            <div className="font-semibold text-sm text-[var(--text)]">Kiểm duyệt nội dung</div>
            {authStatus === 'loading' ? (
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Đang kiểm tra đăng nhập…
              </p>
            ) : authStatus === 'anonymous' ? (
              <>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Báo cáo NFT vi phạm, yêu cầu hỗ trợ và NFT đã ẩn. Cần đăng nhập bằng ví chủ sàn.
                </p>
                <Link to="/login?next=/admin/moderation" className="btn-secondary">
                  Đăng nhập bằng ví chủ sàn
                </Link>
              </>
            ) : authStatus === 'unavailable' || !authUser ? (
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Máy chủ chưa bật tính năng đăng nhập.
              </p>
            ) : (
              <>
                {authUser.kind === 'password' ? (
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Bạn đang đăng nhập bằng tài khoản mật khẩu{' '}
                    <span className="font-medium text-[var(--text)]">
                      {authUser.username ?? ''}
                    </span>
                    . Kiểm duyệt cần đăng nhập bằng ví chủ sàn, vì mật khẩu không chứng minh được bạn giữ ví đó.
                  </p>
                ) : (
                  <p className="text-xs text-[var(--muted)] leading-relaxed">
                    Bạn đang đăng nhập bằng ví{' '}
                    <span className="tabular font-mono text-[var(--text)]">
                      {shortAddr(authUser.address ?? '')}
                    </span>
                    , không phải ví chủ sàn. Kiểm duyệt cần đăng nhập bằng ví chủ sàn.
                  </p>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={modLogoutBusy}
                  onClick={() => void handleModLogout()}
                >
                  {modLogoutBusy ? (
                    <>
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      <span>Đang đăng xuất…</span>
                    </>
                  ) : (
                    <span>Đăng xuất để đăng nhập bằng ví chủ sàn</span>
                  )}
                </button>
                {modLogoutError && (
                  <p role="alert" className="text-xs text-[var(--down)]">
                    {modLogoutError}
                  </p>
                )}
              </>
            )}
          </div>
        ))}

      {/* Ghi chú chế độ chỉ đọc khi không phải owner */}
      {!isOwner && (
        <div
          role="status"
          className="panel-surface px-4 py-3 border-[var(--warn-border)] bg-[var(--warn-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5 text-[var(--warn)] min-w-0">
            <ShieldAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-medium text-[var(--text)]">
                Chế độ chỉ đọc: chỉ ví chủ sàn (
                <span className="tabular font-mono" title={owner ?? undefined}>
                  {owner ? shortAddr(owner) : configError ? 'không đọc được' : 'đang đọc…'}
                </span>
                ) thao tác được.
              </p>
              {owner && (
                <p className="text-[var(--muted)] break-all">
                  Địa chỉ owner trên chuỗi:{' '}
                  <span className="tabular font-mono text-[var(--text)]">{owner}</span>
                </p>
              )}
            </div>
          </div>

          {!address && (
            <div className="shrink-0">
              {hasInjected ? (
                <button
                  type="button"
                  onClick={connect}
                  disabled={isConnecting}
                  className="btn-primary"
                >
                  <Wallet size={14} aria-hidden="true" />
                  <span>{isConnecting ? 'Đang nối…' : 'Nối ví'}</span>
                </button>
              ) : (
                <a
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary"
                >
                  <span>Cài MetaMask</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Lỗi đọc cấu hình */}
      {configError && (
        <div
          role="alert"
          className="panel-surface p-4 border-[var(--down-border)] bg-[var(--down-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--down)]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>Không đọc được cấu hình sàn từ chuỗi: {configError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh(true)}
            className="btn-secondary shrink-0"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* 4 Thẻ quản trị chính */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Thẻ Phí sàn */}
        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Percent size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                Phí sàn
              </h2>
            </div>
            <div className="tabular font-mono text-sm font-semibold text-[var(--text)]">
              {feeBps !== null ? `${feePercent} (${String(feeBps)} bps)` : '—'}
            </div>
          </div>

          <form onSubmit={(e) => void handleSetFee(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="fee-bps-input"
                className="block text-xs font-medium text-[var(--text)]"
              >
                Mức phí mới (bps, 0–1000)
              </label>

              <div className="flex items-center gap-3">
                <input
                  id="fee-bps-input"
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  disabled={!canOperate || feeTx.isBusy}
                  value={feeInput}
                  aria-describedby={visibleFeeError ? 'fee-bps-error' : 'fee-bps-helper'}
                  aria-invalid={Boolean(visibleFeeError)}
                  onChange={(e) => {
                    setFeeInput(e.target.value)
                    setFeeDirty(true)
                  }}
                  className="w-28 h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs tabular font-mono text-[var(--text)] focus:border-[var(--accent)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-180"
                />

                <input
                  id="fee-bps-slider"
                  type="range"
                  min={0}
                  max={1000}
                  step={1}
                  disabled={!canOperate || feeTx.isBusy}
                  value={sliderValue}
                  aria-label="Thanh trượt mức phí sàn tính theo bps"
                  onChange={(e) => {
                    setFeeInput(e.target.value)
                    setFeeDirty(true)
                  }}
                  className="flex-1 accent-[var(--accent)] h-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                />

                <span className="tabular font-mono text-xs text-[var(--muted)] w-14 text-right shrink-0">
                  {previewBps !== null ? formatFeePercent(previewBps) : '—'}
                </span>
              </div>

              {visibleFeeError ? (
                <p id="fee-bps-error" role="alert" className="text-xs text-[var(--down)]">
                  {visibleFeeError}
                </p>
              ) : (
                <p id="fee-bps-helper" className="text-xs text-[var(--muted)]">
                  100 bps tương đương 1%; mức tối đa hợp đồng cho phép là 1000 bps (10%).
                </p>
              )}
            </div>

            {/* Xem trước tách phí với 0.01 ETH */}
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] px-3 py-2.5 text-xs text-[var(--muted)]">
              {previewSplit ? (
                <p>
                  Bán <span className="tabular font-mono text-[var(--text)]">0.01 ETH</span> → phí{' '}
                  <span className="tabular font-mono text-[var(--text)]">
                    {formatEthExact(previewSplit.feeWei)} ETH
                  </span>
                  , người bán nhận{' '}
                  <span className="tabular font-mono text-[var(--up)]">
                    {formatEthExact(previewSplit.sellerWei)} ETH
                  </span>
                </p>
              ) : (
                <p>Bán 0.01 ETH → phí —, người bán nhận —</p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                !canOperate ||
                feeTx.isBusy ||
                feeValidation.bps === null ||
                (feeBps !== null && feeValidation.bps === feeBps)
              }
              className="btn-primary w-full"
            >
              {feeTx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang cập nhật…</span>
                </>
              ) : (
                <span>Cập nhật phí sàn</span>
              )}
            </button>

            {!isOwner && (
              <p className="text-xs text-[var(--muted)]">
                Chỉ ví chủ sàn mới cập nhật được phí sàn.
              </p>
            )}

            <TxStatusBanner state={feeTx.state} />
          </form>
        </section>

        {/* 2. Thẻ Phí tích lũy */}
        <section className="panel-surface p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Landmark size={16} className="text-[var(--up)]" aria-hidden="true" />
              <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                Phí tích lũy
              </h2>
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Tổng phí sàn trích từ các giao dịch bán thành công, tính theo mức phí tại thời điểm mỗi giao dịch, đang chờ chủ sàn rút.
            </p>

            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-4">
              <div className="text-xs text-[var(--muted)]">Số dư phí có thể rút</div>
              <div
                className="tabular font-mono text-2xl font-bold text-[var(--text)] mt-1"
                title={
                  accumulatedFeesWei !== null
                    ? `${accumulatedFeesWei.toString()} wei`
                    : undefined
                }
              >
                {accumulatedFeesWei !== null ? formatEthExact(accumulatedFeesWei) : '—'}{' '}
                <span className="text-xs font-normal text-[var(--muted)]">ETH</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleWithdrawFees()}
              disabled={
                !canOperate ||
                withdrawFeesTx.isBusy ||
                accumulatedFeesWei === null ||
                accumulatedFeesWei === 0n
              }
              title={
                accumulatedFeesWei === 0n
                  ? 'Chưa có phí tích lũy để rút'
                  : !isOwner
                  ? 'Chỉ ví chủ sàn thao tác được'
                  : undefined
              }
              className="btn-primary w-full"
            >
              {withdrawFeesTx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang rút phí…</span>
                </>
              ) : (
                <span>Rút phí về ví owner</span>
              )}
            </button>

            {accumulatedFeesWei === 0n && (
              <p className="text-xs text-[var(--muted)]">
                Chưa có phí tích lũy để rút (số dư hiện tại bằng 0 ETH).
              </p>
            )}
            {accumulatedFeesWei !== 0n && !isOwner && (
              <p className="text-xs text-[var(--muted)]">
                Chỉ ví chủ sàn mới rút được phí tích lũy.
              </p>
            )}

            <TxStatusBanner state={withdrawFeesTx.state} />
          </div>
        </section>

        {/* 3. Thẻ Trạng thái sàn */}
        <section className="panel-surface p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  size={16}
                  className={paused ? 'text-[var(--warn)]' : 'text-[var(--up)]'}
                  aria-hidden="true"
                />
                <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                  Trạng thái sàn
                </h2>
              </div>

              {paused === null ? (
                <span className="badge">—</span>
              ) : paused ? (
                <span className="badge badge-warn">
                  <PauseCircle size={12} aria-hidden="true" />
                  <span>Đang tạm dừng</span>
                </span>
              ) : (
                <span className="badge badge-up">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>Đang hoạt động</span>
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Khi tạm dừng, chỉ chức năng <strong className="text-[var(--text)]">niêm yết</strong> và{' '}
              <strong className="text-[var(--text)]">mua</strong> bị khóa. Hủy niêm yết, rút tiền bán
              và rút phí sàn vẫn hoạt động bình thường.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                pauseTx.reset()
                setPauseModalOpen(true)
              }}
              disabled={!canOperate || pauseTx.isBusy || paused === null}
              className={`w-full ${paused ? 'btn-primary' : 'btn-danger'}`}
            >
              {paused ? (
                <>
                  <Play size={14} aria-hidden="true" />
                  <span>Mở lại sàn</span>
                </>
              ) : (
                <>
                  <Pause size={14} aria-hidden="true" />
                  <span>Tạm dừng sàn</span>
                </>
              )}
            </button>

            {!isOwner && (
              <p className="text-xs text-[var(--muted)]">
                Chỉ ví chủ sàn mới thay đổi được trạng thái tạm dừng.
              </p>
            )}

            {!pauseModalOpen && <TxStatusBanner state={pauseTx.state} />}
          </div>
        </section>

        {/* 4. Thẻ Contract */}
        <section className="panel-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCode2 size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-sans font-semibold text-base text-[var(--text)]">
                Contract
              </h2>
            </div>

            {isVerified && (
              <span className="badge badge-up">
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>Mã nguồn đã verify</span>
              </span>
            )}
          </div>

          <div className="divide-y divide-[var(--line)] text-xs">
            {contractRows.map((row) => {
              const explorerUrl = row.value ? addrLink(row.value) : null
              const isCopied = copiedKey === row.key
              return (
                <div
                  key={row.key}
                  className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[var(--muted)]">{row.label}</div>
                    <div
                      className="tabular font-mono text-[var(--text)] break-all"
                      title={row.value || undefined}
                    >
                      {row.value || '—'}
                    </div>
                  </div>

                  {row.value && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyAddress(row.key, row.value)}
                        aria-label={`Sao chép ${row.label}`}
                        className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                      >
                        {isCopied ? (
                          <>
                            <Check size={12} className="text-[var(--up)]" aria-hidden="true" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} aria-hidden="true" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>

                      {explorerUrl && (
                        <a
                          href={explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs text-[var(--accent)]"
                        >
                          <span>Explorer</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* Nhật ký quản trị */}
      <section className="panel-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-sans font-semibold text-base text-[var(--text)]">
              Nhật ký quản trị
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Các sự kiện FeeUpdated, FeesWithdrawn, Paused và Unpaused trên hợp đồng Marketplace.
            </p>
          </div>
        </div>

        {loadingEvents && adminEvents.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
            ))}
          </div>
        ) : eventsError ? (
          <div className="p-8 text-center space-y-3 text-xs text-[var(--down)]">
            <AlertCircle size={20} className="mx-auto" aria-hidden="true" />
            <p>Không đọc được nhật ký quản trị: {eventsError}</p>
            <button
              type="button"
              onClick={() => void loadAdminEvents()}
              className="btn-secondary"
            >
              Thử lại
            </button>
          </div>
        ) : adminEvents.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--muted)]">
            Chưa ghi nhận sự kiện quản trị nào từ khối triển khai tới nay.
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)] text-xs">
            {adminEvents.map((evt) => {
              const href = txLink(evt.txHash)
              return (
                <div
                  key={`${evt.txHash}-${evt.logIndex}`}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[var(--raised)] transition-colors duration-180"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <AdminEventBadge name={evt.name} />
                    <span className="text-[var(--text)]">{describeAdminEvent(evt)}</span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-[var(--muted)]">
                    <span
                      className="tabular font-mono"
                      title={
                        evt.timestamp
                          ? new Date(evt.timestamp * 1000).toLocaleString('vi-VN')
                          : undefined
                      }
                    >
                      {evt.timestamp ? timeAgo(evt.timestamp) : `Khối #${evt.blockNumber}`}
                    </span>

                    <span className="tabular font-mono text-[var(--muted)]">
                      #{evt.blockNumber}
                    </span>

                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="tabular font-mono inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                      >
                        <span>{shortAddr(evt.txHash)}</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      <span title={evt.txHash} className="tabular font-mono">
                        {shortAddr(evt.txHash)}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Hộp thoại xác nhận Tạm dừng / Mở lại sàn */}
      <ModalDialog
        open={pauseModalOpen && paused !== null}
        onClose={() => {
          if (!pauseTx.isBusy) {
            pauseTx.reset()
            setPauseModalOpen(false)
          }
        }}
        disableClose={pauseTx.isBusy}
        title={paused ? 'Xác nhận mở lại sàn' : 'Xác nhận tạm dừng sàn'}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          {paused ? (
            <p className="text-[var(--muted)] leading-relaxed">
              Mở lại toàn bộ hoạt động niêm yết và mua bán NFT trên hợp đồng Marketplace.
            </p>
          ) : (
            <div className="space-y-2.5 text-[var(--muted)] leading-relaxed">
              <p>
                Khi tạm dừng sàn, hợp đồng chỉ khóa thao tác{' '}
                <strong className="text-[var(--text)]">niêm yết</strong> và{' '}
                <strong className="text-[var(--text)]">mua</strong>.
              </p>
              <p>
                Các chức năng <strong className="text-[var(--text)]">hủy niêm yết</strong>,{' '}
                <strong className="text-[var(--text)]">rút tiền bán</strong> và{' '}
                <strong className="text-[var(--text)]">rút phí sàn</strong> vẫn hoạt động bình thường.
              </p>
            </div>
          )}

          <TxStatusBanner state={pauseTx.state} />

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (!pauseTx.isBusy) {
                  pauseTx.reset()
                  setPauseModalOpen(false)
                }
              }}
              disabled={pauseTx.isBusy}
              className="btn-secondary flex-1"
            >
              Giữ nguyên
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmTogglePause()}
              disabled={pauseTx.isBusy || !canOperate}
              className={`flex-1 ${paused ? 'btn-primary' : 'btn-danger'}`}
            >
              {pauseTx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang xử lý…</span>
                </>
              ) : paused ? (
                <span>Mở lại sàn</span>
              ) : (
                <span>Tạm dừng sàn</span>
              )}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
