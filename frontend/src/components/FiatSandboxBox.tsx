import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CreditCard, Loader2, QrCode, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import {
  FIAT_PROVIDER_LABELS,
  FIAT_STATUS_BADGE,
  cancelMyFiatOrder,
  createFiatOrder,
  estimateVnd,
  formatVnd,
  getMyFiatOrder,
  type FiatOrder,
  type FiatProvider,
} from '../lib/fiatApi'
import ModalDialog from './ModalDialog'
import RealBankQrCard from './RealBankQrCard'

interface Props {
  tokenId: number
  priceWei: bigint
  seller: string
  disabled?: boolean
}

export default function FiatSandboxBox({ tokenId, priceWei, seller, disabled = false }: Props) {
  const { status: authStatus, user } = useAuth()
  const { address } = useWallet()
  const { config } = useRuntimeConfig()
  const [searchParams] = useSearchParams()

  const [recipientInput, setRecipientInput] = useState('')
  const [busyProvider, setBusyProvider] = useState<FiatProvider | null>(null)
  const [modalBusy, setModalBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)
  const [returnedOrder, setReturnedOrder] = useState<FiatOrder | null>(null)
  const [bankOrder, setBankOrder] = useState<FiatOrder | null>(null)

  const returnOrderId = searchParams.get('fiatOrder')
  const returnResult = searchParams.get('fiatResult')

  useEffect(() => {
    if (!address || recipientInput) return
    setRecipientInput(address)
  }, [address, recipientInput])

  useEffect(() => {
    if (!returnOrderId || authStatus !== 'authenticated') return
    let active = true
    void getMyFiatOrder(returnOrderId)
      .then((order) => {
        if (active) setReturnedOrder(order)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [returnOrderId, authStatus])

  useEffect(() => {
    if (!bankOrder || bankOrder.provider !== 'bank_transfer' || bankOrder.status !== 'pending') {
      return
    }
    let cancelled = false
    const id = window.setInterval(() => {
      void getMyFiatOrder(bankOrder.id)
        .then((latest) => {
          if (cancelled) return
          setBankOrder(latest)
          if (latest.status !== 'pending') setReturnedOrder(latest)
        })
        .catch(() => {})
    }, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [bankOrder?.id, bankOrder?.provider, bankOrder?.status])

  if (DATA_SOURCE_MODE !== 'api' || config?.features.fiatSandbox === false) return null

  const vnpayEnabled = Boolean(config?.fiatSandbox?.vnpay)
  const momoEnabled = Boolean(config?.fiatSandbox?.momo)
  const bankTransferEnabled = Boolean(config?.fiatSandbox?.bankTransfer)
  const hasAnyProvider = bankTransferEnabled || vnpayEnabled || momoEnabled
  if (!hasAnyProvider && !returnedOrder && !returnResult) return null

  const vndPerEth = config?.fiatSandbox?.vndPerEth ?? 80_000_000
  const estimatedVnd = estimateVnd(priceWei, vndPerEth)
  const isSelfSeller = Boolean(
    user?.kind === 'wallet' && user.address?.toLowerCase() === seller.toLowerCase(),
  )

  const handlePay = async (provider: FiatProvider) => {
    if (busyProvider || disabled) return
    setError(null)
    setModalError(null)
    setBusyProvider(provider)
    try {
      const res = await createFiatOrder({
        tokenId,
        provider,
        recipientAddress: user?.kind === 'wallet' ? undefined : recipientInput.trim(),
      })
      if (res.payUrl) {
        window.location.assign(res.payUrl)
        return
      }
      setBankOrder(res.order)
      setBusyProvider(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo đơn thanh toán VND.')
      setBusyProvider(null)
    }
  }

  const handleRefreshBankOrder = async () => {
    if (!bankOrder || modalBusy) return
    setModalBusy(true)
    setModalError(null)
    try {
      const latest = await getMyFiatOrder(bankOrder.id)
      setBankOrder(latest)
      if (latest.status !== 'pending') setReturnedOrder(latest)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái đơn.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleCancelOrder = async () => {
    if (!bankOrder || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const updated = await cancelMyFiatOrder(bankOrder.id)
      setBankOrder(updated)
      setReturnedOrder(updated)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể hủy đơn.')
    } finally {
      setModalBusy(false)
    }
  }

  const missingRecipient = user?.kind !== 'wallet' && !recipientInput.trim()

  return (
    <div className="panel-surface p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--text)]">
          <CreditCard size={15} className="text-[var(--accent)]" aria-hidden="true" />
          <span>Thanh toán VND</span>
        </div>
        <span className="tabular font-mono font-semibold text-[var(--text)]">
          ≈ {formatVnd(estimatedVnd)}
        </span>
      </div>

      <p className="text-[var(--muted)] leading-relaxed">
        Tỷ giá quy đổi: {vndPerEth.toLocaleString('vi-VN')} ₫ / ETH (tối thiểu 10.000 ₫). Hệ thống
        hiện chưa tự ký giao dịch chuyển NFT bằng ví nóng trên Sepolia. Xem thêm vật phẩm giao ngay
        tại{' '}
        <Link to="/shop" className="text-[var(--accent)] hover:underline">
          Cửa hàng VND
        </Link>
        .
      </p>

      {returnResult === 'invalid' && (
        <div
          role="alert"
          className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
        >
          Chữ ký phản hồi từ cổng thanh toán không hợp lệ nên kết quả không được tin cậy.
        </div>
      )}

      {returnedOrder && (
        <div className="p-2.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[var(--text)]">{returnedOrder.id}</span>
            <span className={FIAT_STATUS_BADGE[returnedOrder.status].className}>
              {FIAT_STATUS_BADGE[returnedOrder.status].label}
            </span>
          </div>
          {returnedOrder.statusNote && (
            <p className="text-[var(--muted)] leading-relaxed">{returnedOrder.statusNote}</p>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
        >
          {error}
        </div>
      )}

      {hasAnyProvider && (
        <>
          {authStatus !== 'authenticated' ? (
            <Link
              to={`/login?next=/item/${tokenId}`}
              className="btn-secondary w-full justify-center"
            >
              Đăng nhập để thanh toán VND
            </Link>
          ) : isSelfSeller ? (
            <p className="text-[var(--muted)]">Bạn là người bán tác phẩm này.</p>
          ) : (
            <div className="space-y-2.5">
              {user?.kind !== 'wallet' && (
                <div className="space-y-1">
                  <label htmlFor="fiat-recipient" className="block font-medium text-[var(--text)]">
                    Địa chỉ ví Sepolia nhận NFT (đã xác minh KYC 18+ nếu bật)
                  </label>
                  <input
                    id="fiat-recipient"
                    type="text"
                    placeholder="0x..."
                    value={recipientInput}
                    disabled={busyProvider !== null || disabled}
                    onChange={(e) => setRecipientInput(e.target.value)}
                    className="w-full h-9 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] font-mono text-xs text-[var(--text)]"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                {bankTransferEnabled && (
                  <button
                    type="button"
                    disabled={disabled || busyProvider !== null || missingRecipient}
                    onClick={() => void handlePay('bank_transfer')}
                    className="btn-primary flex-1"
                  >
                    {busyProvider === 'bank_transfer' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <QrCode size={14} aria-hidden="true" />
                    )}
                    <span>Chuyển khoản VietQR</span>
                  </button>
                )}
                {vnpayEnabled && (
                  <button
                    type="button"
                    disabled={disabled || busyProvider !== null || missingRecipient}
                    onClick={() => void handlePay('vnpay')}
                    className="btn-secondary flex-1"
                  >
                    {busyProvider === 'vnpay' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <CreditCard size={14} aria-hidden="true" />
                    )}
                    <span>{FIAT_PROVIDER_LABELS.vnpay}</span>
                  </button>
                )}
                {momoEnabled && (
                  <button
                    type="button"
                    disabled={disabled || busyProvider !== null || missingRecipient}
                    onClick={() => void handlePay('momo')}
                    className="btn-secondary flex-1"
                  >
                    {busyProvider === 'momo' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Wallet size={14} aria-hidden="true" />
                    )}
                    <span>{FIAT_PROVIDER_LABELS.momo}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <ModalDialog
        open={Boolean(bankOrder)}
        onClose={() => {
          if (!modalBusy) {
            setBankOrder(null)
            setModalError(null)
          }
        }}
        disableClose={modalBusy}
        maxWidthClass="max-w-2xl max-h-[92vh] overflow-y-auto"
        title="Chuyển khoản ngân hàng"
      >
        {bankOrder && (
          <div className="space-y-4 text-xs">
            {modalError && (
              <div
                role="alert"
                className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
              >
                {modalError}
              </div>
            )}

            {bankOrder.status === 'pending' && bankOrder.bankTransfer ? (
              <>
                <RealBankQrCard
                  amountVnd={bankOrder.amountVnd}
                  bankTransfer={bankOrder.bankTransfer}
                  expiresAt={bankOrder.expiresAt}
                  checking={modalBusy}
                  onRefresh={() => void handleRefreshBankOrder()}
                />
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() => void handleCancelOrder()}
                  className="btn-secondary w-full"
                >
                  Hủy đơn
                </button>
              </>
            ) : (
              <div className="p-3.5 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)]">
                    {bankOrder.lot} · {bankOrder.id}
                  </span>
                  <span className={FIAT_STATUS_BADGE[bankOrder.status].className}>
                    {FIAT_STATUS_BADGE[bankOrder.status].label}
                  </span>
                </div>
                {bankOrder.statusNote && (
                  <p className="text-[var(--muted)] leading-relaxed">{bankOrder.statusNote}</p>
                )}
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  )
}
