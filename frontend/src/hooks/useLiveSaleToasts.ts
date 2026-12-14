import { useEffect, useRef } from 'react'
import { useToast } from '../context/ToastContext'
import { useWallet } from '../context/WalletContext'
import { getCurrentLang, translateFor } from '../i18n'
import { dataSource } from '../data'
import { formatEth, formatLot } from '../lib/format'

const TOAST_WINDOW_MS = 10_000
const MAX_TOASTS_PER_WINDOW = 3
const MAX_EVENT_AGE_S = 300

export function useLiveSaleToasts(): void {
  const { showToast } = useToast()
  const { address } = useWallet()
  const addressRef = useRef(address)
  const timestampsRef = useRef<number[]>([])

  useEffect(() => {
    addressRef.current = address
  }, [address])

  useEffect(() => {
    const subscribeLive = dataSource.onLiveActivity?.bind(dataSource)
    if (!subscribeLive) return

    return subscribeLive((ev) => {
      if (ev.type !== 'sale') return
      // Sự kiện gửi bù sau khi kết nối lại: bỏ qua giao dịch cũ hơn 5 phút
      if (ev.timestamp !== undefined && Date.now() / 1000 - ev.timestamp > MAX_EVENT_AGE_S) return

      const walletLower = addressRef.current?.toLowerCase()
      if (
        walletLower &&
        (ev.from?.toLowerCase() === walletLower || ev.to?.toLowerCase() === walletLower)
      ) {
        return
      }

      const now = Date.now()
      const recent = timestampsRef.current.filter((ts) => now - ts < TOAST_WINDOW_MS)
      if (recent.length >= MAX_TOASTS_PER_WINDOW) {
        timestampsRef.current = recent
        return
      }
      recent.push(now)
      timestampsRef.current = recent

      const priceText = ev.priceWei !== undefined ? formatEth(ev.priceWei) : '0.0000'
      const activeLang = getCurrentLang()
      showToast(
        'neutral',
        translateFor(activeLang, 'common.toastJustSold', { lot: formatLot(ev.tokenId) }),
        translateFor(activeLang, 'common.toastPriceEth', { price: priceText }),
      )
    })
  }, [showToast])
}
