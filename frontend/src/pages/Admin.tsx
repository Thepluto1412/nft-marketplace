import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'ethers'
import { ShieldAlert, Pause, Play, Percent, Landmark, ExternalLink, RefreshCw } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { dataSource, type AdminEvent } from '../data'
import { getWriteMarketContract } from '../chain/contracts'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'
import { formatFeePercent } from '../lib/fee'
import { formatEthExact, shortAddr } from '../lib/format'
import TxStatusBanner from '../components/TxStatusBanner'

function describeAdminEvent(evt: AdminEvent): string {
  if (evt.name === 'FeeUpdated' && evt.newFeeBps !== undefined) {
    return `Cập nhật phí sàn thành ${formatFeePercent(evt.newFeeBps)} (${evt.newFeeBps} bps)`
  }
  if (evt.name === 'Paused') return 'Tạm dừng hoạt động sàn giao dịch'
  if (evt.name === 'Unpaused') return 'Mở lại hoạt động sàn giao dịch'
  if (evt.name === 'FeesWithdrawn' && evt.amountWei !== undefined) {
    return `Rút ${formatEthExact(evt.amountWei)} ETH phí sàn về ví chủ sở hữu`
  }
  return evt.name
}

export default function Admin() {
  const { signer, address, isWrongNetwork, switchNetwork } = useWallet()
  const {
    owner,
    feeBps,
    feePercent,
    paused,
    accumulatedFeesWei,
    error: configError,
    refresh,
  } = useMarketplaceConfig()

  const pauseTx = useTx()
  const feeTx = useTx()
  const withdrawFeesTx = useTx()

  const [loadingEvents, setLoadingEvents] = useState(false)
  const [newFeeBps, setNewFeeBps] = useState('')
  const [feeInputError, setFeeInputError] = useState<string | null>(null)
  const [adminEvents, setAdminEvents] = useState<AdminEvent[]>([])

  const isOwner = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase(),
  )

  const loadAdminData = useCallback(async () => {
    setLoadingEvents(true)
    try {
      const evts = await dataSource.getAdminEvents(10)
      setAdminEvents(evts)
    } catch {
      // Lỗi đọc log quản trị không làm mất trạng thái config
    } finally {
      setLoadingEvents(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Quản trị sàn — Atelier'
    if (isOwner) {
      void loadAdminData()
    }
  }, [isOwner, loadAdminData])

  // Tạm dừng hoặc mở lại sàn
  const handleTogglePause = async () => {
    if (!signer || isWrongNetwork || paused === null) return
    const actionName = paused ? 'Mở lại sàn' : 'Tạm dừng sàn'
    const mkt = getWriteMarketContract(signer)

    await pauseTx.run(
      {
        contract: mkt,
        method: paused ? 'unpause' : 'pause',
        args: [],
      },
      {
        signingTitle: `${actionName}…`,
        pendingTitle: `Đang xử lý ${actionName.toLowerCase()}…`,
        successTitle: `${actionName} thành công`,
        successMessage: 'Trạng thái sàn đã được cập nhật.',
        onConfirmed: async () => {
          await refresh(false)
          await loadAdminData()
        },
      },
    )
  }

  // Điều chỉnh phí sàn
  const handleSetFee = async () => {
    if (!signer || isWrongNetwork) return
    const trimmed = newFeeBps.trim()
    if (!trimmed || !/^\d+$/.test(trimmed)) {
      setFeeInputError('Vui lòng nhập số nguyên không âm (0 – 1000 bps).')
      return
    }
    const bps = BigInt(trimmed)
    if (bps > 1000n) {
      setFeeInputError('Phí tối đa được phép là 1000 bps (10%).')
      return
    }
    setFeeInputError(null)

    const mkt = getWriteMarketContract(signer)
    await feeTx.run(
      {
        contract: mkt,
        method: 'setFee',
        args: [bps],
      },
      {
        signingTitle: 'Cập nhật phí sàn…',
        pendingTitle: 'Đang lưu mức phí mới…',
        successTitle: 'Cập nhật phí thành công',
        successMessage: `Phí sàn mới: ${formatFeePercent(bps)} (${bps} bps).`,
        onConfirmed: async () => {
          setNewFeeBps('')
          await refresh(false)
          await loadAdminData()
        },
      },
    )
  }

  // Rút phí sàn tích lũy
  const handleWithdrawFees = async () => {
    if (!signer || isWrongNetwork || !accumulatedFeesWei || accumulatedFeesWei === 0n) return
    const mkt = getWriteMarketContract(signer)

    await withdrawFeesTx.run(
      {
        contract: mkt,
        method: 'withdrawFees',
        args: [],
      },
      {
        signingTitle: 'Rút phí sàn tích lũy…',
        pendingTitle: 'Đang chuyển phí sàn về ví owner…',
        successTitle: 'Rút phí thành công',
        successMessage: 'Phí sàn tích lũy đã chuyển về ví cá nhân.',
        onConfirmed: async () => {
          await refresh(false)
          await loadAdminData()
        },
      },
    )
  }

  // Kiểm tra phân quyền truy cập
  if (!address || !isOwner) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-8 space-y-3">
          <ShieldAlert size={36} className="mx-auto text-[var(--warn)]" />
          <h2 className="font-sans font-semibold text-2xl text-[var(--text)]">Khu vực giới hạn quyền hạn</h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Trang này chỉ dành riêng cho ví chủ sở hữu hợp đồng (Contract Owner:{' '}
            {owner ? shortAddr(owner) : configError ? 'Không đọc được' : 'Đang tải...'}).
          </p>
          {configError && (
            <p className="text-xs text-[var(--down)]">{configError}</p>
          )}
          <div className="pt-2">
            <Link to="/" className="btn-secondary text-xs">
              Quay lại thị trường
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div>
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">Bảng điều khiển quản trị sàn</h1>
          <p className="text-xs text-[var(--muted)] font-mono mt-1">
            Chủ sở hữu hợp đồng (Owner): {address}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isWrongNetwork && (
            <button
              onClick={() => switchNetwork()}
              className="btn-primary text-xs py-1.5 px-3 bg-[var(--warn)] text-black"
            >
              Chuyển mạng ({ACTIVE_NETWORK.name})
            </button>
          )}
          <button
            onClick={() => {
              void refresh(true).then(loadAdminData)
            }}
            disabled={loadingEvents}
            className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={12} className={loadingEvents ? 'animate-spin' : ''} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {configError && (
        <div className="p-3 bg-[rgba(255,123,123,0.12)] border border-[rgba(255,123,123,0.3)] rounded text-xs text-[var(--down)]">
          Không đọc được cấu hình sàn từ chuỗi: {configError}
        </div>
      )}

      {/* DẢI 3 KHỐI THAO TÁC QUẢN TRỊ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. Công tắc tạm dừng sàn khẩn cấp */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className={paused ? 'text-[var(--warn)]' : 'text-[var(--up)]'} />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">
              Khóa khẩn cấp (Emergency Pause)
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Khi tạm dừng, mọi thao tác mua và đăng bán mới trên toàn sàn sẽ bị khóa.
          </p>
          <div className="pt-1 space-y-3">
            <span className={`badge ${paused === null ? '' : paused ? 'badge-warn' : 'badge-up'}`}>
              Trạng thái:{' '}
              {paused === null
                ? '—'
                : paused
                ? 'Đang tạm dừng'
                : 'Đang hoạt động bình thường'}
            </span>
            <button
              onClick={handleTogglePause}
              disabled={pauseTx.isBusy || isWrongNetwork || paused === null}
              className={`w-full text-xs py-2.5 rounded font-medium transition-colors ${
                paused ? 'btn-primary' : 'btn-danger'
              }`}
            >
              {pauseTx.isBusy ? (
                <span>Đang gửi lệnh...</span>
              ) : isWrongNetwork ? (
                <span>Sai mạng — Chuyển sang {ACTIVE_NETWORK.name}</span>
              ) : paused ? (
                <>
                  <Play size={13} /> Mở lại sàn hoạt động
                </>
              ) : (
                <>
                  <Pause size={13} /> Tạm dừng sàn ngay
                </>
              )}
            </button>
            <TxStatusBanner state={pauseTx.state} />
          </div>
        </div>

        {/* 2. Điều chỉnh mức phí sàn */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Percent size={16} className="text-[var(--accent)]" />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">
              Tỷ lệ phí sàn (Fee Bps)
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Phí hiện hành đọc từ hợp đồng:{' '}
            <strong className="text-[var(--text)]">{feePercent}</strong> (
            {feeBps !== null ? `${String(feeBps)} bps` : '—'}). Tối đa cho phép: 10% (1000 bps).
          </p>
          <div className="space-y-2 pt-1">
            <input
              type="number"
              placeholder="Nhập bps (0 – 1000)"
              value={newFeeBps}
              onChange={(e) => {
                setNewFeeBps(e.target.value)
                if (feeInputError) setFeeInputError(null)
              }}
              className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            {feeInputError && (
              <p className="text-xs text-[var(--down)]">{feeInputError}</p>
            )}
            <button
              onClick={handleSetFee}
              disabled={feeTx.isBusy || isWrongNetwork || !newFeeBps.trim()}
              className="btn-primary w-full text-xs py-2.5"
            >
              {feeTx.isBusy
                ? 'Đang lưu...'
                : isWrongNetwork
                ? `Sai mạng — Chuyển sang ${ACTIVE_NETWORK.name}`
                : 'Lưu mức phí mới'}
            </button>
            <TxStatusBanner state={feeTx.state} />
          </div>
        </div>

        {/* 3. Phí sàn tích lũy & Rút quỹ */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Landmark size={16} className="text-[var(--up)]" />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">
              Phí sàn tích lũy
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Khoản phí sàn ({feePercent}) được trích lại từ các giao dịch mua thành công trên sàn:
          </p>
          <div className="pt-1 space-y-3">
            <p className="tabular font-mono text-2xl font-bold text-[var(--text)]">
              {accumulatedFeesWei !== null ? formatEther(accumulatedFeesWei) : '—'}{' '}
              <span className="text-xs font-normal text-[var(--muted)]">ETH</span>
            </p>
            <button
              onClick={handleWithdrawFees}
              disabled={
                !accumulatedFeesWei ||
                accumulatedFeesWei === 0n ||
                withdrawFeesTx.isBusy ||
                isWrongNetwork
              }
              className="btn-primary w-full text-xs py-2.5"
            >
              {withdrawFeesTx.isBusy
                ? 'Đang rút...'
                : isWrongNetwork
                ? `Sai mạng — Chuyển sang ${ACTIVE_NETWORK.name}`
                : 'Rút toàn bộ phí về ví Owner'}
            </button>
            <TxStatusBanner state={withdrawFeesTx.state} />
          </div>
        </div>
      </div>

      {/* =========================================================
          NHẬT KÝ SỰ KIỆN QUẢN TRỊ ON-CHAIN
          ========================================================= */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
        <h2 className="font-sans font-semibold text-lg text-[var(--text)]">Nhật ký sự kiện quản trị on-chain</h2>
        {adminEvents.length === 0 ? (
          <p className="text-xs text-[var(--muted)] py-4 text-center">
            Chưa có sự kiện quản trị nào được ghi nhận trong các khối đã đồng bộ.
          </p>
        ) : (
          <div className="divide-y divide-[var(--line)] text-xs">
            {adminEvents.map((evt, idx) => {
              const href = txLink(evt.txHash)
              return (
                <div
                  key={`${evt.txHash}-${evt.logIndex}-${idx}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="badge badge-accent text-[10px]">{evt.name}</span>
                    <span className="text-[var(--text)]">{describeAdminEvent(evt)}</span>
                  </div>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="tabular font-mono text-[11px] text-[var(--muted)] hover:text-[var(--accent)] shrink-0 flex items-center gap-1"
                    >
                      <span>Khối {evt.blockNumber}</span>
                      <ExternalLink size={10} />
                    </a>
                  ) : (
                    <span className="tabular font-mono text-[11px] text-[var(--muted)] shrink-0">
                      Khối {evt.blockNumber}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
