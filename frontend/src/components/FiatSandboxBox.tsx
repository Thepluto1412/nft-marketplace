import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CreditCard, Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { DATA_SOURCE_MODE } from '../data'
import {
  FIAT_PROVIDER_LABELS,
  FIAT_STATUS_BADGE,
  createFiatOrder,
  estimateVnd,
  formatVnd,
  getMyFiatOrder,
  type FiatOrder,
  type FiatProvider,
} from '../lib/fiatApi'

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
  const [error, setError] = useState<string | null>(null)
  const [returnedOrder, setReturnedOrder] = useState<FiatOrder | null>(null)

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
  const hasAnyProvider = vnpayEnabled || momoEnabled
  if (!hasAnyProvider && !returnedOrder && !returnResult) return null

  const vndPerEth = config?.fiatSandbox?.vndPerEth ?? 80_000_000
  const estimatedVnd = estimateVnd(priceWei, vndPerEth)
  const isSelfSeller = Boolean(
    user?.kind === 'wallet' && user.address?.toLowerCase() === seller.toLowerCase(),
  )

  const handlePay = async (provider: FiatProvider) => {
    if (busyProvider || disabled) return
    setError(null)
    setBusyProvider(provider)
    try {
      const res = await createFiatOrder({
        tokenId,
        provider,
        recipientAddress: user?.kind === 'wallet' ? undefined : recipientInput.trim(),
      })
      window.location.assign(res.payUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo đơn thanh toán thử nghiệm.')
      setBusyProvider(null)
    }
  }

  return (
    <div className="panel-surface p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-[var(--text)]">
          <CreditCard size={15} className="text-[var(--accent)]" aria-hidden="true" />
          <span>Thanh toán VND (môi trường thử nghiệm)</span>
        </div>
        <span className="tabular font-mono font-semibold text-[var(--text)]">
          ≈ {formatVnd(estimatedVnd)}
        </span>
      </div>

      <p className="text-[var(--muted)] leading-relaxed">
        Tỷ giá tham khảo: {vndPerEth.toLocaleString('vi-VN')} ₫ / ETH (tối thiểu 10.000 ₫). Chỉ
        dùng cổng thử nghiệm (sandbox), không trừ tiền thật. Hệ thống hiện chưa tự ký giao dịch mua
        bằng ví nóng trên Sepolia.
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
              Đăng nhập để thử thanh toán VND
            </Link>
          ) : isSelfSeller ? (
            <p className="text-[var(--muted)]">Bạn là người bán tác phẩm này.</p>
          ) : (
            <div className="space-y-2.5">
              {user?.kind !== 'wallet' && (
                <div className="space-y-1">
                  <label
                    htmlFor="fiat-recipient"
                    className="block font-medium text-[var(--text)]"
                  >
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
                {vnpayEnabled && (
                  <button
                    type="button"
                    disabled={
                      disabled ||
                      busyProvider !== null ||
                      (user?.kind !== 'wallet' && !recipientInput.trim())
                    }
                    onClick={() => void handlePay('vnpay')}
                    className="btn-secondary flex-1"
                  >
                    {busyProvider === 'vnpay' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{FIAT_PROVIDER_LABELS.vnpay}</span>
                  </button>
                )}
                {momoEnabled && (
                  <button
                    type="button"
                    disabled={
                      disabled ||
                      busyProvider !== null ||
                      (user?.kind !== 'wallet' && !recipientInput.trim())
                    }
                    onClick={() => void handlePay('momo')}
                    className="btn-secondary flex-1"
                  >
                    {busyProvider === 'momo' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{FIAT_PROVIDER_LABELS.momo}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
