import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, ExternalLink, Loader2 } from 'lucide-react'
import { dataSource, type NftItem } from '../data'
import { getMyNftAddress, getWriteMarketContract } from '../chain/contracts'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { splitFee } from '../lib/fee'
import { formatEth, formatEthExact, shortAddr } from '../lib/format'
import { SUSPENDED_LABEL, SUSPENDED_NOTE } from '../lib/walletLockApi'
import { UNVERIFIED_LABEL, UNVERIFIED_NOTE, UNVERIFIED_SELF_NOTE } from '../lib/kycApi'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useTradeGate } from '../hooks/useTradeGate'
import { useTx } from '../hooks/useTx'
import TxStatusBanner from './TxStatusBanner'
import ModalDialog from './ModalDialog'
import ListingModal from './ListingModal'

interface ActionPanelProps {
  token: NftItem
  onSuccess?: () => void
  /** Tăng số này để mở hộp thoại mua bằng phím tắt (phím B trên Bàn giao dịch) */
  buyTrigger?: number
}

export default function ActionPanel({ token, onSuccess, buyTrigger = 0 }: ActionPanelProps) {
  const { address, signer, balanceWei, isWrongNetwork, connect, switchNetwork } = useWallet()
  const gate = useTradeGate()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()
  const { setCelebrationLot } = useToast()
  const tx = useTx()

  const [buyOpen, setBuyOpen] = useState(false)
  const [freshToken, setFreshToken] = useState<NftItem>(token)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [listMode, setListMode] = useState<'list' | 'relist' | null>(null)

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
    if (
      address &&
      !isWrongNetwork &&
      !paused &&
      !gate.blocked &&
      !token.hidden &&
      isActive &&
      !isSeller &&
      !insufficient
    ) {
      void openBuyDialog()
    }
  }, [buyTrigger])

  const listing = token.listing
  const isOwner = Boolean(address && token.owner.toLowerCase() === address.toLowerCase())
  const isSeller = Boolean(
    address && listing && listing.seller.toLowerCase() === address.toLowerCase(),
  )
  const isActive = listing?.status === 'active'
  const isSuspended = listing?.status === 'suspended'
  const isUnverified = listing?.status === 'unverified'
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
    if (isWrongNetwork || paused || gate.blocked || token.hidden) return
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
  const openListDialog = (mode: 'list' | 'relist') => {
    tx.reset()
    setListMode(mode)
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

    // 1b. Listing tạm ngừng bán (người bán bị khóa ví)
    if (isSuspended && listing) {
      return (
        <div className="space-y-2">
          <div className="w-full p-3 rounded-[6px] border border-[var(--warn-border)] bg-[var(--warn-soft)] text-xs text-[var(--warn)] space-y-1">
            <div className="font-semibold">{SUSPENDED_LABEL}</div>
            <p className="leading-relaxed">{SUSPENDED_NOTE}</p>
          </div>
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
                Hủy niêm yết
              </button>
            )
          )}
        </div>
      )
    }

    // 1c. Listing chờ xác minh KYC
    if (isUnverified && listing) {
      return (
        <div className="space-y-2">
          <div className="w-full p-3 rounded-[6px] border border-[var(--warn-border)] bg-[var(--warn-soft)] text-xs text-[var(--warn)] space-y-1">
            <div className="font-semibold">{UNVERIFIED_LABEL}</div>
            <p className="leading-relaxed">
              {isSeller ? UNVERIFIED_SELF_NOTE : UNVERIFIED_NOTE}
            </p>
          </div>
          {isSeller && (
            <div className="flex flex-wrap gap-2">
              <Link to="/account" className="btn-primary flex-1 py-2.5">
                Xác minh ngay
              </Link>
              {isWrongNetwork ? (
                <button
                  type="button"
                  onClick={() => switchNetwork()}
                  className="btn-warn flex-1 py-2.5"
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
                  className="btn-danger flex-1 py-2.5"
                >
                  Hủy niêm yết
                </button>
              )}
            </div>
          )}
        </div>
      )
    }

    // 2. Đang niêm yết hợp lệ (active)
    if (isActive && listing) {
      if (token.hidden && !isSeller) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            NFT đã bị ẩn: không mua được trên Atelier
          </button>
        )
      }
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
          <div className="space-y-2">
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
                disabled={Boolean(paused || token.hidden || gate.blocked)}
                title={
                  gate.blocked
                    ? (gate.note ?? undefined)
                    : token.hidden
                    ? 'NFT đã bị ẩn: không niêm yết lại được'
                    : paused
                    ? 'Sàn đang tạm dừng: không thể niêm yết lại'
                    : undefined
                }
                onClick={() => void openListDialog('relist')}
                className="btn-secondary py-2.5"
              >
                Đổi giá
              </button>
            </div>
            {gate.blocked && gate.note && (
              <p className="text-xs text-[var(--down)] leading-relaxed">{gate.note}</p>
            )}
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

      if (gate.blocked) {
        return (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled
              title={gate.note ?? undefined}
              className="btn-primary w-full py-2.5 relative overflow-hidden"
            >
              <span>Mua ngay · {formatEth(listing.priceWei)} ETH</span>
            </button>
            {gate.note && (
              <p className="text-xs text-[var(--down)] leading-relaxed">{gate.note}</p>
            )}
          </div>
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
      if (token.hidden) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            NFT đã bị ẩn: không niêm yết được trên Atelier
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
      if (paused) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            Sàn đang tạm dừng
          </button>
        )
      }
      return (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => void openListDialog('list')}
            disabled={gate.blocked}
            title={gate.blocked ? (gate.note ?? undefined) : undefined}
            className="btn-primary w-full py-2.5"
          >
            Niêm yết
          </button>
          {gate.blocked && gate.note && (
            <p className="text-xs text-[var(--down)] leading-relaxed">{gate.note}</p>
          )}
        </div>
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
                  gate.blocked ||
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
            <strong className="text-[var(--text)]">{token.lot}</strong> sẽ được gỡ khỏi bàn giao dịch. NFT vẫn nằm trong ví của bạn và bạn có thể niêm yết lại bất cứ lúc nào.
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
          DIALOG NIÊM YẾT / ĐỔI GIÁ 2 BƯỚC (dùng chung ListingModal)
          ========================================================= */}
      <ListingModal
        open={listMode !== null}
        token={token}
        mode={listMode ?? 'list'}
        onClose={() => setListMode(null)}
        onSuccess={onSuccess}
      />
    </div>
  )
}
