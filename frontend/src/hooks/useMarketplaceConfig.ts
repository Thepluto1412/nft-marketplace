import { useState, useEffect, useCallback } from 'react'
import { decodeErrorText } from '../chain/errors'
import { dataSource } from '../data'
import { formatFeePercent } from '../lib/fee'

export interface MarketplaceConfigState {
  owner: string | null
  feeBps: bigint | null
  feePercent: string
  paused: boolean | null
  accumulatedFeesWei: bigint | null
  accumulatedFees: bigint | null
  error: string | null
}

export type MarketConfigState = MarketplaceConfigState

export function useMarketplaceConfig() {
  const [config, setConfig] = useState<MarketplaceConfigState>({
    owner: null,
    feeBps: null,
    feePercent: '—',
    paused: null,
    accumulatedFeesWei: null,
    accumulatedFees: null,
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
        accumulatedFees: stats.accumulatedFeesWei,
        error: null,
      })
    } catch (err) {
      setConfig({
        owner: null,
        feeBps: null,
        feePercent: '—',
        paused: null,
        accumulatedFeesWei: null,
        accumulatedFees: null,
        error: decodeErrorText(err),
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh(false)
    const unsubscribe = dataSource.subscribe(() => {
      void refresh(false)
    })
    return unsubscribe
  }, [refresh])

  return { ...config, loading, refresh }
}

export const useMarketConfig = useMarketplaceConfig
