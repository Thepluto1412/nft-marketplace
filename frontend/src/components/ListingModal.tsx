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
  error: string | null
} {
  const trimmed = raw.trim()
  if (!trimmed) {
    return {
      wei: null,
      error: requireNonEmpty ? 'Vui lòng nhập giá niêm yết bằng ETH.' : null,
    }
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return {
      wei: null,
      error: 'Giá ETH chỉ được chứa chữ số và một dấu chấm thập phân (ví dụ: 0.005).',
    }
  }
  const frac = trimmed.split('.')[1]
  if (frac && frac.length > 18) {
    return {
      wei: null,
      error: 'Giá ETH tối đa 18 chữ số thập phân.',
    }
  }
  try {
    const val = parseEther(trimmed)
    if (val <= 0n) {
      return {
        wei: null,
        error: 'Giá niêm yết phải lớn hơn 0 ETH.',
      }
    }
    return { wei: val, error: null }
  } catch {
    return {
      wei: null,
      error: 'Giá ETH không hợp lệ.',
    }
  }
}

function activeTxStepLabel(state: TxState): string {
  if (state.status === 'preflight') return 'Đang kiểm tra…'
  if (state.status === 'awaiting_signature') return 'Chờ ký…'
  if (state.status === 'pending') return 'Đang xác nhận…'
  if (state.status === 'confirmed') return 'Xong'
  return ''
}

export default function ListingModal({
  open,
  token,
  mode,
  onClose,
  onSuccess,
}: ListingModalProps) {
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
  const [priceError, setPriceError] = useState<string | null>(null)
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
    setPriceError(null)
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

  const handleCancelOldStep = async () => {
    // Đổi giá: chỉ hủy khi giá mới đã hợp lệ và sàn không tạm dừng, để người dùng
    // không bị gỡ niêm yết rồi kẹt lại (listItem bị chặn khi pause).
    if (!signer || isWrongNetwork || blocked) return
    const check = validateEthPriceInput(priceInput, true)
    if (!check.wei) {
      setPriceError(check.error)
      return
    }
    setPriceError(null)
    const mkt = getWriteMarketContract(signer)
    const res = await tx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(token.tokenId)],
      },
      {
        signingTitle: `Hủy niêm yết ${token.lot}`,
        pendingTitle: `Đang hủy niêm yết ${token.lot}…`,
        successTitle: `Đã hủy niêm yết ${token.lot}`,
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
        signingTitle: 'Cho phép sàn chuyển NFT',
        pendingTitle: 'Đang xác nhận quyền chuyển NFT…',
        successTitle: 'Đã cho phép sàn chuyển NFT',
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
      setPriceError(check.error)
      return
    }
    setPriceError(null)
    const mkt = getWriteMarketContract(signer)
    await tx.run(
      {
        contract: mkt,
        method: 'listItem',
        args: [getMyNftAddress(), BigInt(token.tokenId), check.wei],
      },
      {
        signingTitle: `Niêm yết ${token.lot}`,
        pendingTitle: `Đang niêm yết ${token.lot}…`,
        successTitle: `Đã niêm yết ${token.lot}`,
        successMessage: `${token.lot} đã được mở bán với giá ${priceInput.trim()} ETH.`,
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
    ? 'Xong'
    : step === 'cancel'
    ? activeTxStepLabel(tx.state) || 'Chờ thực hiện'
    : 'Chờ thực hiện'

  const approveStatusText = approveDone
    ? 'Xong'
    : checkingApproval
    ? 'Đang kiểm tra…'
    : step === 'approve'
    ? activeTxStepLabel(tx.state) || 'Chờ thực hiện'
    : 'Chờ bước trước'

  const priceStatusText = priceDone
    ? 'Xong'
    : step === 'price'
    ? activeTxStepLabel(tx.state) || 'Chờ đặt giá'
    : 'Chờ bước trước'

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      disableClose={tx.isBusy}
      title={mode === 'relist' ? 'Đổi giá niêm yết' : 'Niêm yết tác phẩm'}
      subtitle={token.lot}
    >
      <div className="space-y-4 text-xs">
        {token.hidden ? (
          <>
            <p className="text-[var(--muted)] leading-relaxed">
              Atalier đã ẩn NFT này vì vi phạm quy định nội dung nên không cho niêm yết hay đổi giá trên giao diện. Bạn vẫn hủy được niêm yết hiện có.
            </p>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={handleClose} className="btn-secondary">
                Đóng
              </button>
            </div>
          </>
        ) : (
          <>
            {mode === 'relist' && (
              <p className="text-[var(--muted)] leading-relaxed">
                Hợp đồng không có hàm đổi giá trực tiếp. Nhập giá mới, sau đó bạn ký 2 giao dịch: hủy niêm yết hiện tại rồi niêm yết lại với giá mới.
              </p>
            )}

        {paused && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn)]"
          >
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Sàn đang tạm dừng: chức năng niêm yết bị khóa cho tới khi chủ sàn mở lại.
            </span>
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
          aria-label="Tiến trình niêm yết"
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
                  Hủy niêm yết hiện tại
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
                Cho phép sàn chuyển NFT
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
              <span className="text-[var(--text)] font-medium truncate">Đặt giá</span>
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
              Mặc định sàn chỉ được cấp quyền chuyển riêng{' '}
              <span className="tabular font-mono text-[var(--text)]">{token.lot}</span>.
            </p>
            <label className="flex items-center gap-2 text-[var(--text)] cursor-pointer py-1">
              <input
                type="checkbox"
                checked={approveAll}
                disabled={tx.isBusy || blocked}
                onChange={(e) => setApproveAll(e.target.checked)}
                className="rounded border-[var(--edge)] bg-[var(--raised)] accent-[var(--accent)] cursor-pointer"
              />
              <span>Cho phép mọi NFT của tôi</span>
            </label>
          </div>
        )}

        {/* Bước 2: Đặt giá + kiểm tra tại chỗ + xem trước sau phí */}
        {(step === 'price' || (mode === 'relist' && step === 'cancel')) && (
          <div className="space-y-2">
            <label htmlFor="listing-price-input" className="block font-medium text-[var(--text)]">
              {mode === 'relist' ? 'Giá mới (ETH)' : 'Giá niêm yết (ETH)'}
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
                  setPriceError(validateEthPriceInput(next, false).error)
                } else {
                  setPriceError(null)
                }
              }}
              onBlur={() => {
                if (priceInput.trim()) {
                  setPriceError(validateEthPriceInput(priceInput, false).error)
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
                  Bạn sẽ nhận{' '}
                  <span className="tabular font-mono font-medium text-[var(--text)]">
                    {formatEthExact(previewFeeSplit.sellerWei)} ETH
                  </span>{' '}
                  sau phí sàn{' '}
                  <span className="tabular font-mono text-[var(--text)]">{feePercent}</span>.
                </>
              ) : (
                <>
                  Phí sàn hiện tại:{' '}
                  <span className="tabular font-mono text-[var(--text)]">{feePercent}</span>. Nhập
                  giá để xem số ETH bạn thực nhận.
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
            Hủy bỏ
          </button>

          {isWrongNetwork ? (
            <button
              type="button"
              onClick={() => void switchNetwork()}
              className="btn-warn flex-1"
            >
              Chuyển sang {ACTIVE_NETWORK.name}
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
                  ? 'Sàn đang tạm dừng: không thể đổi giá'
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state) || 'Đang đổi giá…'}</span>
                </>
              ) : (
                <span>Đổi giá</span>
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
                  ? 'Sàn đang tạm dừng: không thể niêm yết'
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {checkingApproval ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang kiểm tra…</span>
                </>
              ) : tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state) || 'Đang cấp quyền…'}</span>
                </>
              ) : (
                <span>Cho phép sàn</span>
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
                  ? 'Sàn đang tạm dừng: không thể niêm yết'
                  : undefined
              }
              className="btn-primary flex-1"
            >
              {tx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{activeTxStepLabel(tx.state) || 'Đang niêm yết…'}</span>
                </>
              ) : (
                <span>Niêm yết</span>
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
