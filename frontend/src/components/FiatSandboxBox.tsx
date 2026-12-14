import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CreditCard, Loader2, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useI18n, type I18nKey } from '../i18n'
import { errorText } from '../lib/errorText'
import { DATA_SOURCE_MODE } from '../data'
import {
  FIAT_STATUS_BADGE,
  cancelMyFiatOrder,
  createFiatOrder,
  estimateVnd,
  getMyFiatOrder,
  type FiatOrder,
  type FiatOrderStatus,
  type FiatProvider,
} from '../lib/fiatApi'
import ModalDialog from './ModalDialog'
import RealBankQrCard from './RealBankQrCard'

const FIAT_STATUS_KEYS: Record<FiatOrderStatus, I18nKey> = {
  pending: 'nft.fiatStatus_pending',
  paid_processing: 'nft.fiatStatus_paid_processing',
  awaiting_settlement: 'nft.fiatStatus_awaiting_settlement',
  refund_required: 'nft.fiatStatus_refund_required',
  refunded: 'nft.fiatStatus_refunded',
  completed: 'nft.fiatStatus_completed',
  failed: 'nft.fiatStatus_failed',
  cancelled: 'nft.fiatStatus_cancelled',
}

interface Props {
  tokenId: number
  priceWei: bigint
  seller: string
  disabled?: boolean
}

export default function FiatSandboxBox({ tokenId, priceWei, seller, disabled = false }: Props) {
  const { t, formatVnd } = useI18n()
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
  // Đơn NFT không nhận chuyển khoản ngân hàng (tiền thật) vì NFT không được giao tự động;
  // chuyển khoản chỉ dùng ở Cửa hàng VND.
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
      setError(errorText(err, t, 'nft.fiatCreateOrderFailed'))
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
      setModalError(errorText(err, t, 'nft.fiatCheckOrderFailed'))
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
      setModalError(errorText(err, t, 'nft.fiatCancelOrderFailed'))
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
          <span>{t('nft.fiatHeading')}</span>
        </div>
        <span className="tabular font-mono font-semibold text-[var(--text)]">
          ≈ {formatVnd(estimatedVnd)}
        </span>
      </div>

      <p className="text-[var(--muted)] leading-relaxed">
        {t('nft.fiatRateNotePrefix', {
          rate: formatVnd(vndPerEth),
          min: formatVnd(10_000),
        })}{' '}
        <Link to="/shop" className="text-[var(--accent)] hover:underline">
          {t('nft.fiatShopLink')}
        </Link>
        .
      </p>

      {returnResult === 'invalid' && (
        <div
          role="alert"
          className="p-2.5 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
        >
          {t('nft.fiatReturnInvalidDetailed')}
        </div>
      )}

      {returnedOrder && (
        <div className="p-2.5 rounded-[6px] bg-[var(--raised)] border border-[var(--line)] space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[var(--text)]">{returnedOrder.id}</span>
            <span className={FIAT_STATUS_BADGE[returnedOrder.status].className}>
              {t(FIAT_STATUS_KEYS[returnedOrder.status])}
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
              {t('nft.fiatLoginBtn')}
            </Link>
          ) : isSelfSeller ? (
            <p className="text-[var(--muted)]">{t('nft.fiatSelfSellerNote')}</p>
          ) : (
            <div className="space-y-2.5">
              {user?.kind !== 'wallet' && (
                <div className="space-y-1">
                  <label htmlFor="fiat-recipient" className="block font-medium text-[var(--text)]">
                    {t('nft.fiatRecipientLabel')}
                  </label>
                  <input
                    id="fiat-recipient"
                    type="text"
                    placeholder={t('nft.fiatBoxRecipientPlaceholder')}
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
                    disabled={disabled || busyProvider !== null || missingRecipient}
                    onClick={() => void handlePay('vnpay')}
                    className="btn-secondary flex-1"
                  >
                    {busyProvider === 'vnpay' ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <CreditCard size={14} aria-hidden="true" />
                    )}
                    <span>{t('nft.fiatProviderVnpay')}</span>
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
                    <span>{t('nft.fiatProviderMomo')}</span>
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
        title={t('nft.fiatBankModalTitle')}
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
                  {t('nft.fiatBoxCancelOrder')}
                </button>
              </>
            ) : (
              <div className="p-3.5 rounded-[8px] bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)]">
                    {bankOrder.lot} · {bankOrder.id}
                  </span>
                  <span className={FIAT_STATUS_BADGE[bankOrder.status].className}>
                    {t(FIAT_STATUS_KEYS[bankOrder.status])}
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
