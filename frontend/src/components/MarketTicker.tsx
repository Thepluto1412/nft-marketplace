import { useEffect, useRef, useState } from 'react'
import { dataSource, type MarketStats } from '../data'
import { getCurrentLang, translateFor, useI18n } from '../i18n'
import { formatEth, formatLot } from '../lib/format'

export default function MarketTicker() {
  const { t, formatNumber } = useI18n()
  const [stats, setStats] = useState<MarketStats | null>(null)
  const [livePhrase, setLivePhrase] = useState('')
  const lastEventKeyRef = useRef<string | null>(null)

  useEffect(() => {
    let mounted = true

    const loadStats = async () => {
      try {
        const [nextStats, recent] = await Promise.all([
          dataSource.getStats(),
          dataSource.getActivity({ limit: 1 }).catch(() => []),
        ])
        if (!mounted) return

        // Thông báo live có ngữ cảnh khi có event mới sau lần tải đầu (§8b)
        const latest = recent[0]
        if (latest) {
          const evtKey = `${latest.txHash}:${latest.logIndex}`
          if (lastEventKeyRef.current !== null && lastEventKeyRef.current !== evtKey) {
            const lot = formatLot(latest.tokenId)
            const activeLang = getCurrentLang()
            if (latest.type === 'sale' && latest.priceWei !== undefined) {
              setLivePhrase(
                translateFor(activeLang, 'nav.tickerLiveSale', {
                  lot,
                  price: formatEth(latest.priceWei),
                }),
              )
            } else if (latest.type === 'list' && latest.priceWei !== undefined) {
              setLivePhrase(
                translateFor(activeLang, 'nav.tickerLiveList', {
                  lot,
                  price: formatEth(latest.priceWei),
                }),
              )
            } else if (latest.type === 'cancel') {
              setLivePhrase(translateFor(activeLang, 'nav.tickerLiveCancel', { lot }))
            } else if (latest.type === 'mint') {
              setLivePhrase(translateFor(activeLang, 'nav.tickerLiveMint', { lot }))
            }
          }
          lastEventKeyRef.current = evtKey
        }

        setStats(nextStats)
      } catch {
        // Nếu lỗi đọc RPC, giữ nguyên giá trị hiện có hoặc '—'
      }
    }

    void loadStats()
    const unsub = dataSource.subscribe(() => {
      void loadStats()
    })

    return () => {
      mounted = false
      unsub()
    }
  }, [])

  return (
    <section
      aria-label={t('nav.tickerAria')}
      className="w-full min-h-[32px] bg-[var(--panel)] border-b border-[var(--hairline)] text-xs overflow-hidden"
    >
      {/* Một vùng aria-live ngữ cảnh duy nhất cho cập nhật on-chain (§8b) */}
      <div role="status" aria-atomic="true" className="sr-only">
        {livePhrase}
      </div>

      <div
        tabIndex={0}
        aria-label={t('nav.tickerBarAria')}
        className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 flex flex-nowrap items-center divide-x divide-[var(--hairline)] overflow-x-auto no-scrollbar"
      >
        <div
          title={t('nav.tickerListedTitle')}
          className="flex items-center gap-1.5 pr-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">{t('nav.tickerListed')}</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? formatNumber(stats.activeListings) : '—'}
          </span>
        </div>

        <div
          title={
            stats?.floorWei != null
              ? t('nav.tickerFloorTitle', { wei: stats.floorWei.toString() })
              : t('nav.tickerFloorEmptyTitle')
          }
          className="flex items-center gap-1.5 px-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">{t('nav.tickerFloor')}</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats?.floorWei != null ? `${formatEth(stats.floorWei)} ETH` : '—'}
          </span>
        </div>

        <div
          title={
            stats
              ? t('nav.tickerVolumeTitle', {
                  count: formatNumber(stats.salesCount),
                  wei: stats.volumeWei.toString(),
                })
              : t('nav.tickerVolumeEmptyTitle')
          }
          className="flex items-center gap-1.5 pl-3 py-1.5 whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--muted)]">{t('nav.tickerVolume')}</span>
          <span className="tabular font-mono font-medium text-[var(--text)]">
            {stats ? `${formatEth(stats.volumeWei)} ETH` : '—'}
          </span>
        </div>
      </div>
    </section>
  )
}
