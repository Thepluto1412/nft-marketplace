import { useEffect, useState, useCallback } from 'react'
import { parseEther } from 'ethers'
import { Check, Loader2, AlertTriangle } from 'lucide-react'
import { dataSource, type NftItem } from '../data'
import {
  getMarketAddress,
  getMyNftAddress,
  getWriteMarketContract,
  getWriteNftContract,
} from '../chain/contracts'
import { ACTIVE_NETWORK } from '../chain/networks'
import { splitFee } from '../lib/fee'
import { formatEthExact } from '../lib/format'
import { useWallet } from '../context/WalletContext'
import { useI18n, type I18nKey, type TranslateFn } from '../i18n'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useTradeGate } from '../hooks/useTradeGate'
import { useTx, type TxState } from '../hooks/useTx'
import ModalDialog from './ModalDialog'
import TxStatusBanner from './TxStatusBanner'

export interface ListingModalProps {
  open: boolean
  token: NftItem | null
  mode: 'list' | 'relist'
  onClose: () => void
  onSuccess?: () => void
}

type ListingStep = 'cancel' | 'approve' | 'price'

function validateEthPriceInput(raw: string, requireNonEmpty: boolean): {
  wei: bigint | null
  errorKey: I18nKey | null
} {
  const trimmed = raw.trim()
  if (!trimmed) {
    return {
      wei: null,
      errorKey: requireNonEmpty ? 'nft.listingPriceRequired' : null,
    }
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return {
      wei: null,
      errorKey: 'nft.listingPriceFormatError',
    }
  }
  const frac = trimmed.split('.')[1]
  if (frac && frac.length > 18) {
    return {
      wei: null,
      errorKey: 'nft.listingPriceDecimalsError',
    }
  }
  try {
    const val = parseEther(trimmed)
    if (val <= 0n) {
      return {
        wei: null,
        errorKey: 'nft.listingPricePositiveError',
      }
    }
    return { wei: val, errorKey: null }
  } catch {
    return {
      wei: null,
      errorKey: 'nft.listingPriceInvalidError',
    }
  }
}

function activeTxStepLabel(state: TxState, t: TranslateFn): string {
  if (state.status === 'preflight') return t('nft.listingTxPreflight')
  if (state.status === 'awaiting_signature') return t('nft.listingTxSigning')
  if (state.status === 'pending') return t('nft.listingTxPending')
  if (state.status === 'confirmed') return t('nft.listingStepDone')
  return ''
}

export default function ListingModal({
  open,
  token,
  mode,
  onClose,
  onSuccess,
}: ListingModalProps) {
  const { t } = useI18n()
  const { address, signer, isWrongNetwork, switchNetwork } = useWallet()
  const gate = useTradeGate()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()
  const blocked = Boolean(paused || gate.blocked)
  const tx = useTx()

  const [step, setStep] = useState<ListingStep>('approve')
  const [checkingApproval, setCheckingApproval] = useState(false)
  const [alreadyApproved, setAlreadyApproved] = useState(false)
  const [approveAll, setApproveAll] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  const [priceErrorKey, setPriceErrorKey] = useState<I18nKey | null>(null)
  const [completedAll, setCompletedAll] = useState(false)

  const checkApproval = useCallback(
    async (tokenId: number) => {
      if (!address) return
      setCheckingApproval(true)
      try {
        const approved = await dataSource.isApprovedForMarket(tokenId, address)
        setAlreadyApproved(approved)
        if (approved) {
          setStep('price')
        }
      } catch {
        setAlreadyApproved(false)
      } finally {
        setCheckingApproval(false)
      }
    },
    [address],
  )

  // Giá trị boolean, không dùng thẳng token.hidden (một object mới sau mỗi lần tải lại)
  // để hiệu ứng dưới không chạy lại và xóa trạng thái giao dịch khi dữ liệu được làm mới.
  const tokenHidden = Boolean(token?.hidden)

  useEffect(() => {
    if (!open || !token) return
    tx.reset()
    setPriceInput('')
    setPriceErrorKey(null)
    setApproveAll(false)
    setAlreadyApproved(false)
    setCompletedAll(false)
    // Đặt bước đầu cả khi NFT bị ẩn: handleClose dựa vào step để biết người dùng có bỏ dở
    // việc đổi giá giữa chừng hay không (nếu step còn giá trị cũ sẽ tải lại dữ liệu vô ích).
    setStep(mode === 'relist' ? 'cancel' : 'approve')

    if (tokenHidden) return

    if (mode !== 'relist') {
      void checkApproval(token.tokenId)
    }
  }, [open, token?.tokenId, tokenHidden, mode, tx.reset, checkApproval])

  if (!token) return null

  const { wei: previewPriceWei } = validateEthPriceInput(priceInput, false)
  const previewFeeSplit =
    previewPriceWei !== null && feeBps !== null ? splitFee(previewPriceWei, feeBps) : null

  const handleClose = () => {
    if (tx.isBusy) return
    const cancelledMidRelist = mode === 'relist' && step !== 'cancel' && !completedAll
    tx.reset()
    onClose()
    if (cancelledMidRelist) {
      void dataSource.invalidateToken(token.tokenId).then(() => {
        onSuccess?.()
      })
    }
  }

  const priceError = priceErrorKey ? t(priceErrorKey) : null

  const handleCancelOldStep = async () => {
    // Đổi giá: chỉ hủy khi giá mới đã hợp lệ và sàn không tạm dừng, để người dùng
    // không bị gỡ niêm yết rồi kẹt lại (listItem bị chặn khi pause).
    if (!signer || isWrongNetwork || blocked) return
    const check = validateEthPriceInput(priceInput, true)
    if (!check.wei) {
      setPriceErrorKey(check.errorKey)
      return
    }
    setPriceErrorKey(null)
    const mkt = getWriteMarketContract(signer)
    const res = await tx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(token.tokenId)],
      },
      {
        signingTitle: t('nft.txCancelSigningTitle', { lot: token.lot }),
        pendingTitle: t('nft.txCancelPendingTitle', { lot: token.lot }),
        successTitle: t('nft.actionCancelSuccessTitle', { lot: token.lot }),
        skipRefresh: true,
      },
    )
    if (res.ok) {
      tx.reset()
      let approved = false
      try {
        approved = address ? await dataSource.isApprovedForMarket(token.tokenId, address) : false
      } catch {
        approved = false
      }
      setAlreadyApproved(approved)
      if (approved) {
        // Quyền vẫn còn: niêm yết lại ngay với giá đã nhập.
        setStep('price')
        await handleListPriceStep()
      } else {
        setStep('approve')
      }
    }
  }

  const handleApproveStep = async () => {
    if (!signer || isWrongNetwork || blocked) return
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
        signingTitle: t('nft.listingTxApproveSigning'),
        pendingTitle: t('nft.listingTxApprovePending'),
        successTitle: t('nft.listingTxApproveSuccess'),
        skipRefresh: true,
      },
    )
    if (res.ok) {
      tx.reset()
      setAlreadyApproved(true)
      setStep('price')
    }
  }

  const handleListPriceStep = async () => {
    if (!signer || isWrongNetwork || blocked) return
    const check = validateEthPriceInput(priceInput, true)
    if (!check.wei) {
      setPriceErrorKey(check.errorKey)
      return
    }
    setPriceErrorKey(null)
    const mkt = getWriteMarketContract(signer)
    await tx.run(
      {
        contract: mkt,
        method: 'listItem',
        args: [getMyNftAddress(), BigInt(token.tokenId), check.wei],
      },
      {
        signingTitle: t('nft.listingTitle', { lot: token.lot }),
        pendingTitle: t('nft.listingTxListPending', { lot: token.lot }),
        successTitle: t('nft.listingSuccessTitle', { lot: token.lot }),
        successMessage: t('nft.listingTxListSuccessMsg', {
          lot: token.lot,
          price: priceInput.trim(),
        }),
        invalidateTokenId: token.tokenId,
        onConfirmed: () => {
          setCompletedAll(true)
          onSuccess?.()
          onClose()
        },
      },
    )
  }

  // Trạng thái từng bước trên stepper
  const cancelDone = mode === 'relist' && step !== 'cancel'
  const approveDone = alreadyApproved || step === 'price' || completedAll
  const priceDone = completedAll

  const cancelStatusText = cancelDone
    ? t('nft.listingStepDone')
    : step === 'cancel'
    ? activeTxStepLabel(tx.state, t) || t('nft.listingStepWaiting')
    : t('nft.listingStepWaiting')

  const approveStatusText = approveDone
    ? t('nft.listingStepDone')
    : checkingApproval
    ? t('nft.listingTxPreflight')
    : step === 'approve'
    ? activeTxStepLabel(tx.state, t) || t('nft.listingStepWaiting')
    : t('nft.listingStepWaitingPrev')

  const priceStatusText = priceDone
    ? t('nft.listingStepDone')
    : step === 'price'
    ? activeTxStepLabel(tx.state, t) || t('nft.listingStepWaitingPrice')
    : t('nft.listingStepWaitingPrev')

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      disableClose={tx.isBusy}
      title={mode === 'relist' ? t('nft.listingRelistModalTitle') : t('nft.listingModalTitle')}
      subtitle={token.lot}
    >
      <div className="space-y-4 text-xs">
        {token.hidden ? (
          <>
            <p className="text-[var(--muted)] leading-relaxed">{t('nft.listingHiddenNotice')}</p>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={handleClose} className="btn-secondary">
                {t('common.close')}
              </button>
            </div>
          </>
        ) : (
          <>
            {mode === 'relist' && (
              <p className="text-[var(--muted)] leading-relaxed">
                {t('nft.listingRelistExplain')}
              </p>
            )}

        {paused && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)]"
          >
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('nft.listingPausedWarning')}</span>
          </div>
        )}

        {gate.blocked && gate.note && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)]"
          >
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{gate.note}</span>
          </div>
        )}

        {/* Stepper hiển thị trạng thái từng bước */}
        <ol
          aria-label={t('nft.listingStepperAria')}
          className="space-y-2.5 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3"
        >
          {mode === 'relist' && (
            <li className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 ${
                    cancelDone
                      ? 'bg-[var(--up)] text-[var(--on-accent)]'
                      : 'bg-[var(--accent)] text-[var(--on-accent)]'
                  }`}
                >
                  {cancelDone ? <Check size={12} /> : '1'}
                </span>
                <span className="text-[var(--text)] font-medium truncate">
                  {t('nft.listingStepCancelLabel')}
                </span>
              </div>
              <span
                className={`shrink-0 ${
                  cancelDone ? 'text-[var(--up)]' : 'text-[var(--muted)]'
                }`}
              >
                {cancelStatusText}
              </span>
            </li>
          )}

          <li className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 ${
                  approveDone
                    ? 'bg-[var(--up)] text-[var(--on-accent)]'
                    : step === 'approve'
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'bg-[var(--panel)] text-[var(--muted)] border border-[var(--line)]'
                }`}
              >
                {approveDone ? <Check size={12} /> : mode === 'relist' ? '2' : '1'}
              </span>
              <span className="text-[var(--text)] font-medium truncate">
                {t('nft.listingStepApproveLabel')}
              </span>
            </div>
            <span
              className={`shrink-0 ${
                approveDone
                  ? 'text-[var(--up)]'
                  : step === 'approve'
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--muted)]'
              }`}
            >
              {approveStatusText}
            </span>
          </li>

          <li className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 ${
                  priceDone
                    ? 'bg-[var(--up)] text-[var(--on-accent)]'
                    : step === 'price'
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'bg-[var(--panel)] text-[var(--muted)] border border-[var(--line)]'
                }`}
              >
                {priceDone ? <Check size={12} /> : mode === 'relist' ? '3' : '2'}
              </span>
              <span className="text-[var(--text)] font-medium truncate">
                {t('nft.listingStepPriceLabel')}
              </span>
            </div>
            <span
              className={`shrink-0 ${
                priceDone
                  ? 'text-[var(--up)]'
                  : step === 'price'
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--muted)]'
              }`}
            >
              {priceStatusText}
            </span>
          </li>
        </ol>

        {/* Bước 1: Tùy chọn setApprovalForAll */}
        {step === 'approve' && (
          <div className="space-y-2">
            <p className="text-[var(--muted)] leading-relaxed">
              {t('nft.listingApproveDefaultPrefix')}{' '}
              <span className="tabular font-mono text-[var(--text)]">{token.lot}</span>
              {t('nft.listingApproveDefaultSuffix')}
            </p>
            <label className="flex items-center gap-2 text-[var(--text)] cursor-pointer py-1">
              <input
                type="checkbox"
                checked={approveAll}
                disabled={tx.isBusy || blocked}
                onChange={(e) => setApproveAll(e.target.checked)}
                className="rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer"
              />
              <span>{t('nft.listingApproveAllLabel')}</span>
            </label>
          </div>
        )}

        {/* Bước 2: Đặt giá + kiểm tra tại chỗ + xem trước sau phí */}
        {(step === 'price' || (mode === 'relist' && step === 'cancel')) && (
          <div className="space-y-2">
            <label htmlFor="listing-price-input" className="block font-medium text-[var(--text)]">
              {mode === 'relist' ? t('nft.listingNewPriceLabel') : t('nft.listingSetPriceLabel')}
            </label>
            <input
              id="listing-price-input"
              type="text"
              inputMode="decimal"
              placeholder="0.005"
              value={priceInput}
              disabled={tx.isBusy || blocked}
              aria-invalid={Boolean(priceError)}
              aria-describedby={priceError ? 'listing-price-error' : 'listing-price-helper'}
              onChange={(e) => {
                const next = e.target.value
                setPriceInput(next)
                if (next.trim()) {
                  setPriceErrorKey(validateEthPriceInput(next, false).errorKey)
                } else {
                  setPriceErrorKey(null)
                }
              }}
              onBlur={() => {
                if (priceInput.trim()) {
                  setPriceErrorKey(validateEthPriceInput(priceInput, false).errorKey)
                }
              }}
              className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                priceError
                  ? 'border-[var(--down)] focus:border-[var(--down)]'
                  : 'border-[var(--edge)] focus:border-[var(--accent)]'
              }`}
            />

            {priceError && (
              <p id="listing-price-error" role="alert" className="text-[var(--down)]">
                {priceError}
              </p>
            )}

            <p id="listing-price-helper" className="text-[var(--muted)] leading-relaxed">
              {previewFeeSplit ? (
                <>
                  {t('nft.listingFeePreviewLead')}{' '}
                  <span className="tabular font-mono font-medium text-[var(--text)]">
                    {formatEthExact(previewFeeSplit.sellerWei)} ETH
                  </span>{' '}
                  {t('nft.listingFeePreviewMid')}{' '}
                  <span className="tabular font-mono text-[var(--text)]">{feePercent}</span>
                  {t('nft.listingFeePreviewEnd')}
                </>
              ) : (
                <>
                  {t('nft.listingFeeCurrentPrefix')}{' '}
                  <span className="tabular font-mono text-[var(--text)]">{feePercent}</span>
                  {t('nft.listingFeeCurrentSuffix')}
                </>
              )}
            </p>
          </div>
        )}

        <TxStatusBanner state={tx.state} />

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={handleClose}
            disabled={tx.isBusy}
            className="btn-secondary flex-1"
          >
            {t('nft.listingCancelBtn')}
          </button>

          {isWrongNetwork ? (
            <button
              type="button"
              onClick={() => void switchNetwork()}
              className="btn-warn flex-1"
            >
              {t('nft.actionSwitchNetwork', { network: ACTIVE_NETWORK.name })}
            </button>
          ) : step === 'cancel' ? (
            <button
              type="button"
              onClick={() => void handleCancelOldStep()}
              disabled={tx.isBusy || blocked || !priceInput.trim() || Boolean(priceError)}
              title={
                gate.blocked
                  ? (gate.note ?? undefined)
                  : paused
                  ? t('nft.listingPausedRelistTitle')
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state, t) || t('nft.listingRelistingBtn')}</span>
                </>
              ) : (
                <span>{t('nft.listingRelistBtn')}</span>
              )}
            </button>
          ) : step === 'approve' ? (
            <button
              type="button"
              onClick={() => void handleApproveStep()}
              disabled={tx.isBusy || checkingApproval || blocked}
              title={
                gate.blocked
                  ? (gate.note ?? undefined)
                  : paused
                  ? t('nft.listingPausedListTitle')
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {checkingApproval ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{t('nft.listingTxPreflight')}</span>
                </>
              ) : tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state, t) || t('nft.listingApprovingBtn')}</span>
                </>
              ) : (
                <span>{t('nft.listingApproveBtn')}</span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleListPriceStep()}
              disabled={
                tx.isBusy || blocked || !priceInput.trim() || Boolean(priceError)
              }
              title={
                gate.blocked
                  ? (gate.note ?? undefined)
                  : paused
                  ? t('nft.listingPausedListTitle')
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state, t) || t('nft.listingConfirmingBtn')}</span>
                </>
              ) : (
                <span>{t('nft.mineListBtn')}</span>
              )}
            </button>
          )}
        </div>
          </>
        )}
      </div>
    </ModalDialog>
  )
}
