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
  simulateMyFiatOrder,
  type FiatOrder,
  type FiatProvider,
} from '../lib/fiatApi'
import ModalDialog from './ModalDialog'
import RealBankQrCard from './RealBankQrCard'
import SimulatedQrCard from './SimulatedQrCard'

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
  const [simOrder, setSimOrder] = useState<FiatOrder | null>(null)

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
      .catch(() => {
        // Không làm ồn nếu đơn thuộc tài khoản khác hoặc đã xóa.
      })
    return () => {
      active = false
    }
  }, [returnOrderId, authStatus])

  if (DATA_SOURCE_MODE !== 'api' || config?.features.fiatSandbox === false) return null

  const vnpayEnabled = Boolean(config?.fiatSandbox?.vnpay)
  const momoEnabled = Boolean(config?.fiatSandbox?.momo)
  const bankTransferEnabled = Boolean(config?.fiatSandbox?.bankTransfer)
  const vndPerEth = config?.fiatSandbox?.vndPerEth ?? 80_000_000

  useEffect(() => {
    if (!simOrder || simOrder.provider !== 'bank_transfer' || simOrder.status !== 'pending') {
      return
    }
    let cancelled = false
    const id = window.setInterval(() => {
      void getMyFiatOrder(simOrder.id)
        .then((latest) => {
          if (cancelled) return
          setSimOrder(latest)
          if (latest.status !== 'pending') {
            setReturnedOrder(latest)
          }
        })
        .catch(() => {})
    }, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [simOrder?.id, simOrder?.provider, simOrder?.status])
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
      setSimOrder(res.order)
      setBusyProvider(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo đơn thanh toán thử nghiệm.')
      setBusyProvider(null)
    }
  }

  const handleSimulateOutcome = async (outcome: 'paid' | 'failed') => {
    if (!simOrder || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const updated = await simulateMyFiatOrder(simOrder.id, outcome)
      setSimOrder(updated)
      setReturnedOrder(updated)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể xử lý đơn thử nghiệm.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleCancelSim = async () => {
    if (!simOrder || modalBusy) return
    setModalError(null)
    setModalBusy(true)
    try {
      const updated = await cancelMyFiatOrder(simOrder.id)
      setSimOrder(updated)
      setReturnedOrder(updated)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể hủy đơn.')
    } finally {
      setModalBusy(false)
    }
  }

  const handleRefreshBankOrder = async () => {
    if (!simOrder || modalBusy) return
    setModalBusy(true)
    setModalError(null)
    try {
      const latest = await getMyFiatOrder(simOrder.id)
      setSimOrder(latest)
      if (latest.status !== 'pending') setReturnedOrder(latest)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái đơn.')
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
          <span>Thanh toán VND (đa phương thức thử nghiệm)</span>
        </div>
        <span className="tabular font-mono font-semibold text-[var(--text)]">
          ≈ {formatVnd(estimatedVnd)}
        </span>
      </div>

      <p className="text-[var(--muted)] leading-relaxed">
        Tỷ giá tham khảo: {vndPerEth.toLocaleString('vi-VN')} ₫ / ETH (tối thiểu 10.000 ₫). Không
        trừ tiền thật; hệ thống hiện chưa tự ký giao dịch mua bằng ví nóng trên Sepolia. Muốn mua
        vật phẩm VND không cần ví/KYC, hãy xem{' '}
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

      {authStatus !== 'authenticated' ? (
        <Link to={`/login?next=/item/${tokenId}`} className="btn-secondary w-full justify-center">
          Đăng nhập để thử thanh toán VND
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {bankTransferEnabled && (
              <button
                type="button"
                disabled={disabled || busyProvider !== null || missingRecipient}
                onClick={() => void handlePay('bank_transfer')}
                className="btn-primary w-full sm:col-span-2"
              >
                {busyProvider === 'bank_transfer' ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode size={14} aria-hidden="true" />
                )}
                <span>Chuyển khoản ngân hàng (VietQR thật)</span>
              </button>
            )}
            {vnpayEnabled && (
              <button
                type="button"
                disabled={disabled || busyProvider !== null || missingRecipient}
                onClick={() => void handlePay('vnpay')}
                className="btn-secondary w-full"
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
                className="btn-secondary w-full"
              >
                {busyProvider === 'momo' ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Wallet size={14} aria-hidden="true" />
                )}
                <span>{FIAT_PROVIDER_LABELS.momo}</span>
              </button>
            )}
            <button
              type="button"
              disabled={disabled || busyProvider !== null || missingRecipient}
              onClick={() => void handlePay('demo_vietqr')}
              className="btn-secondary w-full"
            >
              {busyProvider === 'demo_vietqr' ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <QrCode size={14} aria-hidden="true" />
              )}
              <span>VietQR (mô phỏng 0 ₫)</span>
            </button>
            <button
              type="button"
              disabled={disabled || busyProvider !== null || missingRecipient}
              onClick={() => void handlePay('demo')}
              className="btn-secondary w-full"
            >
              {busyProvider === 'demo' ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard size={14} aria-hidden="true" />
              )}
              <span>Thử nhanh (mô phỏng 0 ₫)</span>
            </button>
          </div>
        </div>
      )}

      <ModalDialog
        open={Boolean(simOrder)}
        onClose={() => {
          if (!modalBusy) {
            setSimOrder(null)
            setModalError(null)
          }
        }}
        disableClose={modalBusy}
        title={simOrder ? `Đơn quy đổi VND ${simOrder.id}` : 'Thanh toán VND thử nghiệm'}
      >
        {simOrder && (
          <div className="space-y-3 text-xs">
            {modalError && (
              <div
                role="alert"
                className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
              >
                {modalError}
              </div>
            )}

            <div className="p-3 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--text)]">
                  {simOrder.lot} · {FIAT_PROVIDER_LABELS[simOrder.provider]}
                </span>
                <span className={FIAT_STATUS_BADGE[simOrder.status].className}>
                  {FIAT_STATUS_BADGE[simOrder.status].label}
                </span>
              </div>
              <p className="text-[var(--muted)]">
                Số tiền:{' '}
                <strong className="tabular font-mono text-[var(--text)]">
                  {formatVnd(simOrder.amountVnd)}
                </strong>
              </p>
              {simOrder.statusNote && (
                <p className="text-[var(--muted)] leading-relaxed">{simOrder.statusNote}</p>
              )}
            </div>

            {simOrder.status === 'pending' &&
              simOrder.provider === 'bank_transfer' &&
              simOrder.bankTransfer && (
                <>
                  <RealBankQrCard
                    amountVnd={simOrder.amountVnd}
                    bankTransfer={simOrder.bankTransfer}
                    expiresAt={simOrder.expiresAt}
                    checking={modalBusy}
                    onRefresh={() => void handleRefreshBankOrder()}
                  />
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => void handleCancelSim()}
                    className="btn-secondary w-full"
                  >
                    Hủy đơn
                  </button>
                </>
              )}

            {simOrder.status === 'pending' && simOrder.provider === 'demo_vietqr' && (
              <SimulatedQrCard orderId={simOrder.id} amountVnd={simOrder.amountVnd} />
            )}

            {simOrder.status === 'pending' && simOrder.provider !== 'bank_transfer' && (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() => void handleSimulateOutcome('paid')}
                  className="btn-primary w-full"
                >
                  {modalBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>Giả lập đã thanh toán thành công</span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => void handleSimulateOutcome('failed')}
                    className="btn-danger flex-1"
                  >
                    Giả lập thất bại
                  </button>
                  <button
                    type="button"
                    disabled={modalBusy}
                    onClick={() => void handleCancelSim()}
                    className="btn-secondary flex-1"
                  >
                    Hủy đơn
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  )
}
