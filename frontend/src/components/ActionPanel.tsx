import { useEffect, useState, useCallback } from 'react'
import { parseEther } from 'ethers'
import { Wallet, ExternalLink, Check, Loader2 } from 'lucide-react'
import { dataSource, type NftItem } from '../data'
import {
  getMarketAddress,
  getMyNftAddress,
  getWriteMarketContract,
  getWriteNftContract,
} from '../chain/contracts'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { splitFee } from '../lib/fee'
import { formatEth, formatEthExact, shortAddr } from '../lib/format'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useTx } from '../hooks/useTx'
import TxStatusBanner from './TxStatusBanner'
import ModalDialog from './ModalDialog'

interface ActionPanelProps {
  token: NftItem
  onSuccess?: () => void
  /** Tăng số này để mở hộp thoại mua bằng phím tắt (phím B trên Bàn giao dịch) */
  buyTrigger?: number
}

export default function ActionPanel({ token, onSuccess, buyTrigger = 0 }: ActionPanelProps) {
  const { address, signer, balanceWei, isWrongNetwork, connect, switchNetwork } = useWallet()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()
  const { setCelebrationLot } = useToast()
  const tx = useTx()

  const [buyOpen, setBuyOpen] = useState(false)
  const [freshToken, setFreshToken] = useState<NftItem>(token)
  const [cancelOpen, setCancelOpen] = useState(false)

  // Dialog Niêm yết / Đổi giá 2 bước
  const [listMode, setListMode] = useState<'list' | 'relist' | null>(null)
  const [listStep, setListStep] = useState<'cancel' | 'approve' | 'price'>('approve')
  const [checkingApproval, setCheckingApproval] = useState(false)
  const [alreadyApproved, setAlreadyApproved] = useState(false)
  const [approveAll, setApproveAll] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  const [priceError, setPriceError] = useState<string | null>(null)

  const hasInjected = Boolean(getInjectedEthereum())

  // BẮT BUỘC: reset trạng thái giao dịch khi đổi NFT đang chọn
  useEffect(() => {
    tx.reset()
    setBuyOpen(false)
    setCancelOpen(false)
    setListMode(null)
    setFreshToken(token)
  }, [token.tokenId, tx.reset])

  // Đồng bộ freshToken khi prop token cập nhật từ DataSource
  useEffect(() => {
    setFreshToken(token)
  }, [token])

  const openBuyDialog = useCallback(async () => {
    tx.reset()
    setFreshToken(token)
    setBuyOpen(true)
    try {
      const latest = await dataSource.getNft(token.tokenId)
      if (latest) setFreshToken(latest)
    } catch {
      // Nếu lỗi mạng khi làm mới trước khi mở, giữ token hiện tại và để preflight kiểm tra
    }
  }, [token, tx.reset])

  // Hỗ trợ phím tắt B từ Bàn giao dịch
  useEffect(() => {
    if (buyTrigger <= 0) return
    const isActive = token.listing?.status === 'active'
    const isSeller = Boolean(
      address && token.listing && address.toLowerCase() === token.listing.seller.toLowerCase(),
    )
    const insufficient = Boolean(
      balanceWei !== null && token.listing && balanceWei < token.listing.priceWei,
    )
    if (address && !isWrongNetwork && !paused && isActive && !isSeller && !insufficient) {
      void openBuyDialog()
    }
  }, [buyTrigger])

  const listing = token.listing
  const isOwner = Boolean(address && token.owner.toLowerCase() === address.toLowerCase())
  const isSeller = Boolean(
    address && listing && listing.seller.toLowerCase() === address.toLowerCase(),
  )
  const isActive = listing?.status === 'active'
  const isInvalid = listing?.status === 'stale' || listing?.status === 'unapproved'
  const insufficientBalance = Boolean(
    balanceWei !== null && listing && balanceWei < listing.priceWei,
  )

  const activeBuyListing = freshToken.listing
  const buyFeeSplit =
    activeBuyListing && feeBps !== null ? splitFee(activeBuyListing.priceWei, feeBps) : null

  const balanceAfterBuy =
    balanceWei !== null && activeBuyListing ? balanceWei - activeBuyListing.priceWei : null

  // 1. Mua ngay
  const handleConfirmBuy = async () => {
    if (!signer || !activeBuyListing || activeBuyListing.status !== 'active') return
    if (isWrongNetwork || paused) return
    if (balanceWei !== null && balanceWei < activeBuyListing.priceWei) return

    const mkt = getWriteMarketContract(signer)
    await tx.run(
      {
        contract: mkt,
        method: 'buyItem',
        args: [getMyNftAddress(), BigInt(token.tokenId)],
        overrides: { value: activeBuyListing.priceWei },
      },
      {
        signingTitle: `Mua ${token.lot}`,
        pendingTitle: `Đang mua ${token.lot}…`,
        successTitle: `Đã mua ${token.lot}`,
        successMessage: 'Quyền sở hữu đã được chuyển vào ví của bạn.',
        invalidateTokenId: token.tokenId,
        onConfirmed: () => {
          setBuyOpen(false)
          setCelebrationLot(token.lot)
          onSuccess?.()
        },
      },
    )
  }

  // 2. Hủy niêm yết (hoặc Hủy niêm yết cũ)
  const handleConfirmCancel = async () => {
    if (!signer || isWrongNetwork) return
    const mkt = getWriteMarketContract(signer)
    await tx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(token.tokenId)],
      },
      {
        signingTitle: `Hủy niêm yết ${token.lot}`,
        pendingTitle: `Đang hủy niêm yết ${token.lot}…`,
        successTitle: `Đã hủy niêm yết ${token.lot}`,
        invalidateTokenId: token.tokenId,
        onConfirmed: () => {
          setCancelOpen(false)
          onSuccess?.()
        },
      },
    )
  }

  // 3. Mở dialog Niêm yết hoặc Đổi giá
  const checkApprovalForListing = async () => {
    if (!address) return
    setCheckingApproval(true)
    try {
      const approved = await dataSource.isApprovedForMarket(token.tokenId, address)
      setAlreadyApproved(approved)
      if (approved) setListStep('price')
    } catch {
      setAlreadyApproved(false)
    } finally {
      setCheckingApproval(false)
    }
  }

  const openListDialog = async (mode: 'list' | 'relist') => {
    tx.reset()
    setListMode(mode)
    setPriceInput('')
    setPriceError(null)
    setApproveAll(false)
    setAlreadyApproved(false)

    if (mode === 'relist') {
      setListStep('cancel')
    } else {
      setListStep('approve')
      await checkApprovalForListing()
    }
  }

  const handleRelistCancelStep = async () => {
    if (!signer || isWrongNetwork) return
    const mkt = getWriteMarketContract(signer)
    const res = await tx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(token.tokenId)],
      },
      {
        signingTitle: `Bước 1: Hủy niêm yết ${token.lot}`,
        pendingTitle: `Đang hủy niêm yết cũ…`,
        successTitle: `Đã hủy niêm yết cũ`,
        skipRefresh: true,
      },
    )
    if (res.ok) {
      tx.reset()
      setListStep('approve')
      await checkApprovalForListing()
    }
  }

  const handleApproveStep = async () => {
    if (!signer || isWrongNetwork || paused) return
    const nft = getWriteNftContract(signer)
    const res = await tx.run(
      approveAll
        ? {
            contract: nft,
            method: 'setApprovalForAll',
            args: [getMarketAddress(), true],
          }
        : {
            contract: nft,
            method: 'approve',
            args: [getMarketAddress(), BigInt(token.tokenId)],
          },
      {
        signingTitle: 'Cho phép sàn chuyển NFT',
        pendingTitle: 'Đang xác nhận quyền cho sàn…',
        successTitle: 'Đã cho phép sàn chuyển NFT',
        skipRefresh: true,
      },
    )
    if (res.ok) {
      tx.reset()
      setAlreadyApproved(true)
      setListStep('price')
    }
  }

  const parsePriceWei = (raw: string): bigint | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
      const val = parseEther(trimmed)
      return val > 0n ? val : null
    } catch {
      return null
    }
  }

  const previewPriceWei = parsePriceWei(priceInput)
  const previewFeeSplit =
    previewPriceWei !== null && feeBps !== null ? splitFee(previewPriceWei, feeBps) : null

  const handleListPriceStep = async () => {
    if (!signer || isWrongNetwork || paused) return
    const wei = parsePriceWei(priceInput)
    if (!wei) {
      setPriceError('Nhập giá ETH hợp lệ lớn hơn 0 (tối đa 18 chữ số thập phân).')
      return
    }
    setPriceError(null)
    const mkt = getWriteMarketContract(signer)
    await tx.run(
      {
        contract: mkt,
        method: 'listItem',
        args: [getMyNftAddress(), BigInt(token.tokenId), wei],
      },
      {
        signingTitle: `Niêm yết ${token.lot}`,
        pendingTitle: `Đang niêm yết ${token.lot}…`,
        successTitle: `Đã niêm yết ${token.lot}`,
        invalidateTokenId: token.tokenId,
        onConfirmed: () => {
          setListMode(null)
          onSuccess?.()
        },
      },
    )
  }

  // =========================================================
  // RENDER NÚT HÀNH ĐỘNG THEO BẢNG §7.3
  // =========================================================
  const renderPrimaryControl = () => {
    // 1. Listing không hợp lệ (stale / unapproved)
    if (isInvalid && listing) {
      const reasonText =
        listing.status === 'stale'
          ? 'Niêm yết không hợp lệ: NFT đã rời ví người bán'
          : 'Niêm yết không hợp lệ: người bán đã thu hồi quyền sàn'

      return (
        <div className="space-y-2">
          <button
            type="button"
            disabled
            className="btn-secondary w-full py-2.5 text-xs text-[var(--warn)]"
          >
            {reasonText}
          </button>
          {isSeller && (
            isWrongNetwork ? (
              <button
                type="button"
                onClick={() => switchNetwork()}
                className="btn-warn w-full py-2.5"
              >
                Chuyển sang {ACTIVE_NETWORK.name}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  tx.reset()
                  setCancelOpen(true)
                }}
                className="btn-danger w-full py-2.5"
              >
                Hủy niêm yết cũ
              </button>
            )
          )}
        </div>
      )
    }

    // 2. Đang niêm yết hợp lệ (active)
    if (isActive && listing) {
      if (!address) {
        if (!hasInjected) {
          return (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="btn-primary w-full py-2.5"
            >
              <span>Cài MetaMask để mua</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          )
        }
        return (
          <button type="button" onClick={connect} className="btn-primary w-full py-2.5">
            <Wallet size={15} aria-hidden="true" />
            <span>Nối ví để mua</span>
          </button>
        )
      }

      if (isWrongNetwork) {
        return (
          <button type="button" onClick={() => switchNetwork()} className="btn-warn w-full py-2.5">
            Chuyển sang {ACTIVE_NETWORK.name}
          </button>
        )
      }

      if (isSeller) {
        return (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                tx.reset()
                setCancelOpen(true)
              }}
              className="btn-danger py-2.5"
            >
              Hủy niêm yết
            </button>
            <button
              type="button"
              disabled={Boolean(paused)}
              title={paused ? 'Sàn đang tạm dừng — không thể niêm yết lại' : undefined}
              onClick={() => void openListDialog('relist')}
              className="btn-secondary py-2.5"
            >
              Đổi giá
            </button>
          </div>
        )
      }

      if (paused) {
        return (
          <button type="button" disabled className="btn-primary w-full py-2.5">
            Sàn đang tạm dừng
          </button>
        )
      }

      if (insufficientBalance) {
        return (
          <button type="button" disabled className="btn-primary w-full py-2.5">
            Số dư không đủ
          </button>
        )
      }

      return (
        <button
          type="button"
          onClick={() => void openBuyDialog()}
          disabled={tx.isBusy}
          className="btn-primary w-full py-2.5 relative overflow-hidden"
        >
          <span>Mua ngay · {formatEth(listing.priceWei)} ETH</span>
        </button>
      )
    }

    // 3. Chưa được niêm yết
    if (isOwner) {
      if (isWrongNetwork) {
        return (
          <button type="button" onClick={() => switchNetwork()} className="btn-warn w-full py-2.5">
            Chuyển sang {ACTIVE_NETWORK.name}
          </button>
        )
      }
      if (paused) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            Sàn đang tạm dừng
          </button>
        )
      }
      return (
        <button
          type="button"
          onClick={() => void openListDialog('list')}
          className="btn-primary w-full py-2.5"
        >
          Niêm yết
        </button>
      )
    }

    return (
      <p className="text-xs text-[var(--muted)] text-center py-2 border border-[var(--line)] rounded-[6px] bg-[var(--raised)]">
        Chưa được niêm yết
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {renderPrimaryControl()}

      {/* Trạng thái giao dịch tại chỗ (§7.1 + aria-live) */}
      {!buyOpen && !cancelOpen && !listMode && <TxStatusBanner state={tx.state} />}

      {/* =========================================================
          DIALOG XÁC NHẬN MUA (§7.3: giá, phí, số dư sau — KHÔNG ước tính gas)
          ========================================================= */}
      <ModalDialog
        open={buyOpen && Boolean(activeBuyListing)}
        onClose={() => {
          if (!tx.isBusy) {
            tx.reset()
            setBuyOpen(false)
          }
        }}
        disableClose={tx.isBusy}
        title="Xác nhận mua ngay"
        subtitle={token.lot}
      >
        {activeBuyListing && (
          <div className="space-y-4">
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-2.5 text-xs">
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Tác phẩm</span>
                <span className="font-medium text-[var(--text)] truncate">
                  {freshToken.meta?.name || token.lot}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Người bán</span>
                <span className="tabular font-mono text-[var(--text)]">
                  {shortAddr(activeBuyListing.seller)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Giá thanh toán</span>
                <span
                  className="tabular font-mono font-semibold text-[var(--text)]"
                  title={`${activeBuyListing.priceWei.toString()} wei`}
                >
                  {formatEth(activeBuyListing.priceWei)} ETH
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Phí sàn ({feePercent})</span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {buyFeeSplit ? `${formatEthExact(buyFeeSplit.feeWei)} ETH` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Người bán nhận</span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {buyFeeSplit ? `${formatEthExact(buyFeeSplit.sellerWei)} ETH` : '—'}
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--line)] flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">Số dư sau mua (trước gas)</span>
                <span className="tabular font-mono font-medium text-[var(--text)]">
                  {balanceAfterBuy !== null
                    ? balanceAfterBuy >= 0n
                      ? `${formatEth(balanceAfterBuy)} ETH`
                      : 'Không đủ số dư'
                    : '—'}
                </span>
              </div>
            </div>

            {activeBuyListing.status !== 'active' && (
              <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]">
                Trạng thái niêm yết vừa thay đổi và không còn hợp lệ để mua.
              </div>
            )}

            <TxStatusBanner state={tx.state} />

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (!tx.isBusy) {
                    tx.reset()
                    setBuyOpen(false)
                  }
                }}
                disabled={tx.isBusy}
                className="btn-secondary flex-1"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBuy()}
                disabled={
                  tx.isBusy ||
                  Boolean(paused) ||
                  isWrongNetwork ||
                  activeBuyListing.status !== 'active' ||
                  (balanceWei !== null && balanceWei < activeBuyListing.priceWei)
                }
                className="btn-primary flex-1 relative overflow-hidden"
              >
                {tx.isBusy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>
                      {tx.state.status === 'preflight'
                        ? 'Đang kiểm tra…'
                        : tx.state.status === 'awaiting_signature'
                        ? 'Chờ ký ví…'
                        : 'Đang xác nhận…'}
                    </span>
                    {tx.state.status === 'pending' && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--on-accent)]/20 overflow-hidden"
                      >
                        <span className="block h-full w-1/3 bg-[var(--on-accent)] anim-indeterminate" />
                      </span>
                    )}
                  </>
                ) : (
                  <span>Xác nhận mua</span>
                )}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* =========================================================
          DIALOG XÁC NHẬN HỦY NIÊM YẾT
          ========================================================= */}
      <ModalDialog
        open={cancelOpen}
        onClose={() => {
          if (!tx.isBusy) {
            tx.reset()
            setCancelOpen(false)
          }
        }}
        disableClose={tx.isBusy}
        title={isInvalid ? 'Hủy niêm yết cũ' : 'Hủy niêm yết'}
        subtitle={token.lot}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            Giao dịch này sẽ gọi <code className="text-[var(--text)]">cancelListing</code> để gỡ{' '}
            <strong className="text-[var(--text)]">{token.lot}</strong> khỏi bảng giao dịch.
          </p>

          <TxStatusBanner state={tx.state} />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!tx.isBusy) {
                  tx.reset()
                  setCancelOpen(false)
                }
              }}
              disabled={tx.isBusy}
              className="btn-secondary flex-1"
            >
              Giữ lại
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCancel()}
              disabled={tx.isBusy || isWrongNetwork}
              className="btn-danger flex-1"
            >
              {tx.isBusy ? 'Đang xử lý…' : 'Hủy niêm yết'}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* =========================================================
          DIALOG NIÊM YẾT / ĐỔI GIÁ 2 BƯỚC
          ========================================================= */}
      <ModalDialog
        open={listMode !== null}
        onClose={() => {
          if (!tx.isBusy) {
            tx.reset()
            setListMode(null)
          }
        }}
        disableClose={tx.isBusy}
        title={listMode === 'relist' ? 'Đổi giá niêm yết' : 'Niêm yết tác phẩm'}
        subtitle={token.lot}
      >
        <div className="space-y-4 text-xs">
          {listMode === 'relist' && (
            <p className="text-[var(--muted)] leading-relaxed">
              Hợp đồng không có hàm sửa giá trực tiếp. Quy trình gồm 2 bước: Hủy niêm yết hiện tại, sau đó Niêm yết lại với giá mới.
            </p>
          )}

          {/* Tiến trình các bước */}
          <div className="space-y-2 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3">
            {listMode === 'relist' && (
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold ${
                    listStep !== 'cancel'
                      ? 'bg-[var(--up)] text-[var(--on-accent)]'
                      : 'bg-[var(--accent)] text-[var(--on-accent)]'
                  }`}
                >
                  {listStep !== 'cancel' ? <Check size={12} /> : '1'}
                </span>
                <span className="text-[var(--text)] font-medium">Hủy niêm yết hiện tại</span>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold ${
                  listStep === 'price'
                    ? 'bg-[var(--up)] text-[var(--on-accent)]'
                    : listStep === 'approve'
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'bg-[var(--panel)] text-[var(--muted)] border border-[var(--line)]'
                }`}
              >
                {listStep === 'price' ? <Check size={12} /> : listMode === 'relist' ? '2' : '1'}
              </span>
              <span className="text-[var(--text)] font-medium">
                {checkingApproval
                  ? 'Đang kiểm tra quyền chuyển NFT…'
                  : alreadyApproved
                  ? 'Đã cho phép sàn chuyển NFT'
                  : 'Cho phép sàn chuyển NFT'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold ${
                  listStep === 'price'
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'bg-[var(--panel)] text-[var(--muted)] border border-[var(--line)]'
                }`}
              >
                {listMode === 'relist' ? '3' : '2'}
              </span>
              <span className="text-[var(--text)] font-medium">Đặt giá và niêm yết</span>
            </div>
          </div>

          {listStep === 'approve' && (
            <label className="flex items-center gap-2 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={approveAll}
                onChange={(e) => setApproveAll(e.target.checked)}
                className="rounded border-[var(--line)] bg-[var(--raised)]"
              />
              <span>Cho phép mọi NFT của tôi trên sàn này</span>
            </label>
          )}

          {listStep === 'price' && (
            <div className="space-y-2">
              <label htmlFor="action-panel-price" className="block font-medium text-[var(--text)]">
                Giá niêm yết (ETH)
              </label>
              <input
                id="action-panel-price"
                type="text"
                inputMode="decimal"
                placeholder="0.005"
                value={priceInput}
                onChange={(e) => {
                  setPriceInput(e.target.value)
                  if (priceError) setPriceError(null)
                }}
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
              />
              {previewFeeSplit ? (
                <p className="text-[var(--muted)] tabular font-mono">
                  Bạn sẽ nhận {formatEthExact(previewFeeSplit.sellerWei)} ETH sau phí sàn {feePercent}.
                </p>
              ) : null}
              {priceError && <p className="text-[var(--down)]">{priceError}</p>}
            </div>
          )}

          <TxStatusBanner state={tx.state} />

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (!tx.isBusy) {
                  tx.reset()
                  setListMode(null)
                }
              }}
              disabled={tx.isBusy}
              className="btn-secondary flex-1"
            >
              Hủy bỏ
            </button>

            {listStep === 'cancel' ? (
              <button
                type="button"
                onClick={() => void handleRelistCancelStep()}
                disabled={tx.isBusy || isWrongNetwork}
                className="btn-danger flex-1"
              >
                {tx.isBusy ? 'Đang hủy…' : 'Hủy niêm yết cũ'}
              </button>
            ) : listStep === 'approve' ? (
              <button
                type="button"
                onClick={() => void handleApproveStep()}
                disabled={tx.isBusy || checkingApproval || Boolean(paused) || isWrongNetwork}
                className="btn-primary flex-1"
              >
                {checkingApproval
                  ? 'Đang kiểm tra…'
                  : tx.isBusy
                  ? 'Đang cấp quyền…'
                  : 'Cho phép sàn'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleListPriceStep()}
                disabled={tx.isBusy || Boolean(paused) || isWrongNetwork || !priceInput.trim()}
                className="btn-primary flex-1"
              >
                {tx.isBusy ? 'Đang niêm yết…' : 'Niêm yết'}
              </button>
            )}
          </div>
        </div>
      </ModalDialog>
    </div>
  )
}
