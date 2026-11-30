import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { formatEther } from 'ethers'
import { ShieldAlert, Pause, Play, Percent, Landmark, ExternalLink, RefreshCw } from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { dataSource, type AdminEvent } from '../data'
import { getWriteMarketContract } from '../chain/contracts'
import { decodeErrorText } from '../chain/errors'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'
import { formatFeePercent } from '../lib/fee'
import { formatEthExact } from '../lib/format'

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
  const { signer, address } = useWallet()
  const { showToast, updateToast } = useToast()
  const { owner, feeBps, feePercent, paused, refresh } = useMarketplaceConfig()

  const [accFees, setAccFees] = useState<bigint>(0n)
  const [loadingAccFees, setLoadingAccFees] = useState(false)
  const [newFeeBps, setNewFeeBps] = useState('')
  const [adminEvents, setAdminEvents] = useState<AdminEvent[]>([])

  const [isTogglingPause, setIsTogglingPause] = useState(false)
  const [isSettingFee, setIsSettingFee] = useState(false)
  const [isWithdrawing, setIsWithdrawing] = useState(false)

  const isOwner = Boolean(
    address && owner && address.toLowerCase() === owner.toLowerCase()
  )

  const loadAdminData = useCallback(async () => {
    setLoadingAccFees(true)
    try {
      const [stats, evts] = await Promise.all([
        dataSource.getStats(),
        dataSource.getAdminEvents(10),
      ])
      setAccFees(stats.accumulatedFeesWei)
      setAdminEvents(evts)
    } catch {
      // Ignored
    } finally {
      setLoadingAccFees(false)
    }
  }, [])

  useEffect(() => {
    document.title = "Quản trị sàn — Atelier d'Art"
    if (isOwner) {
      loadAdminData()
    }
  }, [isOwner, loadAdminData])

  // Tạm dừng hoặc mở lại sàn
  const handleTogglePause = async () => {
    if (!signer) return
    setIsTogglingPause(true)
    const actionName = paused ? 'Mở lại sàn' : 'Tạm dừng sàn'
    const toastId = showToast('signing', `${actionName}…`, 'Vui lòng xác nhận giao dịch trên MetaMask.')

    try {
      const mkt = getWriteMarketContract(signer)
      const tx = paused ? await mkt.unpause() : await mkt.pause()

      updateToast(toastId, 'pending', `Đang xử lý ${actionName.toLowerCase()}…`, `Chờ khối ${ACTIVE_NETWORK.name} xác nhận.`, tx.hash)
      await tx.wait(1)
      updateToast(toastId, 'success', `${actionName} thành công`, 'Trạng thái sàn đã được cập nhật.', tx.hash)

      await refresh()
      loadAdminData()
    } catch (e) {
      updateToast(toastId, 'error', `${actionName} thất bại`, decodeErrorText(e))
    } finally {
      setIsTogglingPause(false)
    }
  }

  // Điều chỉnh phí sàn
  const handleSetFee = async () => {
    if (!signer || !newFeeBps) return
    const bps = BigInt(newFeeBps)
    if (bps > 1000n) {
      alert('Mức phí tối đa được phép trong hợp đồng là 10% (1000 bps).')
      return
    }

    setIsSettingFee(true)
    const toastId = showToast('signing', 'Cập nhật phí sàn…', 'Vui lòng xác nhận giao dịch đổi phí trong ví.')

    try {
      const mkt = getWriteMarketContract(signer)
      const tx = await mkt.setFee(bps)

      updateToast(toastId, 'pending', 'Đang lưu mức phí mới…', `Chờ xác nhận giao dịch trên ${ACTIVE_NETWORK.name}.`, tx.hash)
      await tx.wait(1)
      updateToast(toastId, 'success', 'Cập nhật phí thành công', `Phí sàn mới: ${formatFeePercent(bps)} (${bps} bps).`, tx.hash)

      setNewFeeBps('')
      await refresh()
      loadAdminData()
    } catch (e) {
      updateToast(toastId, 'error', 'Đổi phí thất bại', decodeErrorText(e))
    } finally {
      setIsSettingFee(false)
    }
  }

  // Rút phí sàn tích lũy
  const handleWithdrawFees = async () => {
    if (!signer) return
    setIsWithdrawing(true)
    const toastId = showToast('signing', 'Rút phí sàn tích lũy…', 'Vui lòng ký giao dịch rút phí.')

    try {
      const mkt = getWriteMarketContract(signer)
      const tx = await mkt.withdrawFees()

      updateToast(toastId, 'pending', 'Đang chuyển phí sàn về ví owner…', 'Giao dịch đang được khai thác.', tx.hash)
      await tx.wait(1)
      updateToast(toastId, 'success', 'Rút phí thành công', 'Phí sàn tích lũy đã chuyển về ví cá nhân.', tx.hash)

      await refresh()
      loadAdminData()
    } catch (e) {
      updateToast(toastId, 'error', 'Rút phí thất bại', decodeErrorText(e))
    } finally {
      setIsWithdrawing(false)
    }
  }

  // Kiểm tra phân quyền truy cập
  if (!address || !isOwner) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-8 space-y-3">
          <ShieldAlert size={36} className="mx-auto text-[var(--warn)]" />
          <h2 className="font-serif text-2xl text-[var(--text)]">Khu vực giới hạn quyền hạn</h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Trang này chỉ dành riêng cho ví chủ sở hữu hợp đồng (Contract Owner: {owner ? `${owner.slice(0, 6)}...${owner.slice(-4)}` : 'Đang tải...'}).
          </p>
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
          <h1 className="font-serif text-2xl text-[var(--text)]">Bảng điều khiển quản trị sàn</h1>
          <p className="text-xs text-[var(--muted)] font-mono mt-1">
            Chủ sở hữu hợp đồng (Owner): {address}
          </p>
        </div>
        <button
          onClick={loadAdminData}
          disabled={loadingAccFees}
          className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
        >
          <RefreshCw size={12} className={loadingAccFees ? 'animate-spin' : ''} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* DẢI 3 KHỐI THAO TÁC QUẢN TRỊ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. Công tắc tạm dừng sàn khẩn cấp */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className={paused ? 'text-[var(--warn)]' : 'text-[var(--up)]'} />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">Khóa khẩn cấp (Emergency Pause)</h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Khi tạm dừng, mọi thao tác mua và đăng bán mới trên toàn sàn sẽ bị khóa.
          </p>
          <div className="pt-1">
            <span className={`badge ${paused ? 'badge-warn' : 'badge-up'} mb-3`}>
              Trạng thái: {paused ? 'Đang tạm dừng' : 'Đang hoạt động bình thường'}
            </span>
            <button
              onClick={handleTogglePause}
              disabled={isTogglingPause}
              className={`w-full text-xs py-2.5 rounded font-medium transition-colors ${
                paused
                  ? 'btn-primary'
                  : 'btn-danger'
              }`}
            >
              {isTogglingPause ? (
                <span>Đang gửi lệnh...</span>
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
          </div>
        </div>

        {/* 2. Điều chỉnh mức phí sàn */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Percent size={16} className="text-[var(--accent)]" />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">Tỷ lệ phí sàn (Fee Bps)</h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Phí hiện hành đọc từ hợp đồng: <strong className="text-[var(--text)]">{feePercent}</strong> ({feeBps !== null ? `${String(feeBps)} bps` : '—'}). Tối đa cho phép: 10% (1000 bps).
          </p>
          <div className="space-y-2 pt-1">
            <input
              type="number"
              placeholder="Nhập bps (0 – 1000)"
              value={newFeeBps}
              onChange={(e) => setNewFeeBps(e.target.value)}
              className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              onClick={handleSetFee}
              disabled={isSettingFee || !newFeeBps}
              className="btn-primary w-full text-xs py-2.5"
            >
              {isSettingFee ? 'Đang lưu...' : 'Lưu mức phí mới'}
            </button>
          </div>
        </div>

        {/* 3. Phí sàn tích lũy & Rút quỹ */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Landmark size={16} className="text-[var(--up)]" />
            <h2 className="font-medium text-xs text-[var(--text)] uppercase tracking-wider">Phí sàn tích lũy</h2>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Khoản phí sàn ({feePercent}) được trích lại từ các giao dịch mua thành công trên sàn:
          </p>
          <div className="pt-1 space-y-3">
            <p className="tabular font-mono text-2xl font-bold text-[var(--text)]">
              {formatEther(accFees)} <span className="text-xs font-normal text-[var(--muted)]">ETH</span>
            </p>
            <button
              onClick={handleWithdrawFees}
              disabled={accFees === 0n || isWithdrawing}
              className="btn-primary w-full text-xs py-2.5"
            >
              {isWithdrawing ? 'Đang rút...' : 'Rút toàn bộ phí về ví Owner'}
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================
          NHẬT KÝ SỰ KIỆN QUẢN TRỊ ON-CHAIN
          ========================================================= */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
        <h2 className="font-serif text-lg text-[var(--text)]">Nhật ký sự kiện quản trị on-chain</h2>
        {adminEvents.length === 0 ? (
          <p className="text-xs text-[var(--muted)] py-4 text-center">
            Chưa có sự kiện quản trị nào được ghi nhận trong các khối đã đồng bộ.
          </p>
        ) : (
          <div className="divide-y divide-[var(--line)] text-xs">
            {adminEvents.map((evt, idx) => {
              const href = txLink(evt.txHash)
              return (
                <div key={`${evt.txHash}-${evt.logIndex}-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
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
