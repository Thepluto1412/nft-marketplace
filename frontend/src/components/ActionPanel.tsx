import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, ExternalLink, Loader2 } from 'lucide-react'
import { dataSource, type NftItem } from '../data'
import { getMyNftAddress, getWriteMarketContract } from '../chain/contracts'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { splitFee } from '../lib/fee'
import { formatEth, formatEthExact, shortAddr } from '../lib/format'
import { useI18n } from '../i18n'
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
  const { t } = useI18n()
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
        signingTitle: t('nft.txBuySigningTitle', { lot: token.lot }),
        pendingTitle: t('nft.txBuyPendingTitle', { lot: token.lot }),
        successTitle: t('nft.txBuySuccessTitle', { lot: token.lot }),
        successMessage: t('nft.txBuySuccessMsg'),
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
        signingTitle: t('nft.txCancelSigningTitle', { lot: token.lot }),
        pendingTitle: t('nft.txCancelPendingTitle', { lot: token.lot }),
        successTitle: t('nft.actionCancelSuccessTitle', { lot: token.lot }),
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
          ? t('nft.actionInvalidStaleBtn')
          : t('nft.actionInvalidUnapprovedBtn')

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
                {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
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
                {t('nft.actionCancelStaleBtn')}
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
            <div className="font-semibold">{t('nft.suspendedLabel')}</div>
            <p className="leading-relaxed">{t('nft.suspendedNote')}</p>
          </div>
          {isSeller && (
            isWrongNetwork ? (
              <button
                type="button"
                onClick={() => switchNetwork()}
                className="btn-warn w-full py-2.5"
              >
                {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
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
                {t('nft.actionCancelListing')}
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
            <div className="font-semibold">{t('nft.unverifiedLabel')}</div>
            <p className="leading-relaxed">
              {isSeller ? t('nft.unverifiedSelfNote') : t('nft.unverifiedNote')}
            </p>
          </div>
          {isSeller && (
            <div className="flex flex-wrap gap-2">
              <Link to="/account?tab=xac-minh" className="btn-primary flex-1 py-2.5">
                {t('common.bannerKycVerifyNow')}
              </Link>
              {isWrongNetwork ? (
                <button
                  type="button"
                  onClick={() => switchNetwork()}
                  className="btn-warn flex-1 py-2.5"
                >
                  {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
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
                  {t('nft.actionCancelListing')}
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
            {t('nft.actionHiddenBuyDisabled')}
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
              <span>{t('nft.actionInstallMetaMaskToBuy')}</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          )
        }
        return (
          <button type="button" onClick={connect} className="btn-primary w-full py-2.5">
            <Wallet size={15} aria-hidden="true" />
            <span>{t('nft.actionConnectToBuy')}</span>
          </button>
        )
      }

      if (isWrongNetwork) {
        return (
          <button type="button" onClick={() => switchNetwork()} className="btn-warn w-full py-2.5">
            {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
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
                {t('nft.actionCancelListing')}
              </button>
              <button
                type="button"
                disabled={Boolean(paused || token.hidden || gate.blocked)}
                title={
                  gate.blocked
                    ? (gate.note ?? undefined)
                    : token.hidden
                    ? t('nft.actionHiddenRelistTitle')
                    : paused
                    ? t('nft.actionPausedRelistTitle')
                    : undefined
                }
                onClick={() => void openListDialog('relist')}
                className="btn-secondary py-2.5"
              >
                {t('nft.listingRelistBtn')}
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
            {t('nft.actionPausedBtn')}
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
              <span>{t('nft.actionBuyFor', { price: formatEth(listing.priceWei) })}</span>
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
            {t('nft.actionInsufficientBalanceBtn')}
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
          <span>{t('nft.actionBuyFor', { price: formatEth(listing.priceWei) })}</span>
        </button>
      )
    }

    // 3. Chưa được niêm yết
    if (isOwner) {
      if (token.hidden) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            {t('nft.actionHiddenListDisabled')}
          </button>
        )
      }
      if (isWrongNetwork) {
        return (
          <button type="button" onClick={() => switchNetwork()} className="btn-warn w-full py-2.5">
            {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
          </button>
        )
      }
      if (paused) {
        return (
          <button type="button" disabled className="btn-secondary w-full py-2.5">
            {t('nft.actionPausedBtn')}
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
            {t('nft.mineListBtn')}
          </button>
          {gate.blocked && gate.note && (
            <p className="text-xs text-[var(--down)] leading-relaxed">{gate.note}</p>
          )}
        </div>
      )
    }

    return (
      <p className="text-xs text-[var(--muted)] text-center py-2 border border-[var(--line)] rounded-[6px] bg-[var(--raised)]">
        {t('nft.actionUnlistedLabel')}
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
        title={t('nft.actionBuyDialogTitle')}
        subtitle={token.lot}
      >
        {activeBuyListing && (
          <div className="space-y-4">
            <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-2.5 text-xs">
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">{t('nft.actionBuyItemLabel')}</span>
                <span className="font-medium text-[var(--text)] truncate">
                  {freshToken.meta?.name || token.lot}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">{t('nft.detailSellerLabel')}</span>
                <span className="tabular font-mono text-[var(--text)]">
                  {shortAddr(activeBuyListing.seller)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">{t('nft.actionBuyPaymentPrice')}</span>
                <span
                  className="tabular font-mono font-semibold text-[var(--text)]"
                  title={`${activeBuyListing.priceWei.toString()} wei`}
                >
                  {formatEth(activeBuyListing.priceWei)} ETH
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">
                  {t('nft.actionBuyFeeWithPct', { percent: feePercent })}
                </span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {buyFeeSplit ? `${formatEthExact(buyFeeSplit.feeWei)} ETH` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">{t('nft.actionBuySellerReceives')}</span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {buyFeeSplit ? `${formatEthExact(buyFeeSplit.sellerWei)} ETH` : '—'}
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--line)] flex justify-between items-center gap-2">
                <span className="text-[var(--muted)]">{t('nft.actionBuyBalanceAfter')}</span>
                <span className="tabular font-mono font-medium text-[var(--text)]">
                  {balanceAfterBuy !== null
                    ? balanceAfterBuy >= 0n
                      ? `${formatEth(balanceAfterBuy)} ETH`
                      : t('nft.actionInsufficientBalanceShort')
                    : '—'}
                </span>
              </div>
            </div>

            {activeBuyListing.status !== 'active' && (
              <div className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]">
                {t('nft.actionBuyListingChangedWarn')}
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
                {t('nft.listingCancelBtn')}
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
                        ? t('nft.listingTxPreflight')
                        : tx.state.status === 'awaiting_signature'
                        ? t('nft.actionTxAwaitingSign')
                        : t('nft.listingTxPending')}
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
                  <span>{t('nft.actionBuyConfirmShort')}</span>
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
        title={isInvalid ? t('nft.actionCancelStaleBtn') : t('nft.actionCancelListing')}
        subtitle={token.lot}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--muted)] leading-relaxed">
            <strong className="text-[var(--text)]">{token.lot}</strong>
            {t('nft.actionCancelDialogBodySuffix')}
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
              {t('nft.actionKeepListingBtn')}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCancel()}
              disabled={tx.isBusy || isWrongNetwork}
              className="btn-danger flex-1"
            >
              {tx.isBusy ? t('nft.actionProcessing') : t('nft.actionCancelListing')}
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
