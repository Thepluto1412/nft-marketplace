import { useState, useEffect, useCallback } from 'react'
import { decodeErrorText } from '../chain/errors'
import { dataSource } from '../data'
import { formatFeePercent } from '../lib/fee'

export interface MarketplaceConfigState {
  owner: string
  feeBps: bigint | null
  feePercent: string
  paused: boolean
  accumulatedFeesWei: bigint | null
  error: string | null
}

export function useMarketplaceConfig() {
  const [config, setConfig] = useState<MarketplaceConfigState>({
    owner: '',
    feeBps: null,
    feePercent: '—',
    paused: false,
    accumulatedFeesWei: null,
    error: null,
  })
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async (force = true) => {
    setLoading(true)
    try {
      if (force) {
        await dataSource.refresh()
      }
      const stats = await dataSource.getStats()
      setConfig({
        owner: stats.owner,
        feeBps: BigInt(stats.feeBps),
        feePercent: formatFeePercent(stats.feeBps),
        paused: stats.paused,
        accumulatedFeesWei: stats.accumulatedFeesWei,
        error: null,
      })
    } catch (err) {
      setConfig({
        owner: '',
        feeBps: null,
        feePercent: '—',
        paused: false,
        accumulatedFeesWei: null,
        error: decodeErrorText(err),
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh(false)
    const unsubscribe = dataSource.subscribe(() => {
      refresh(false)
    })
    return unsubscribe
  }, [refresh])

  return { ...config, loading, refresh }
}
