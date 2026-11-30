import { useState, useEffect, useCallback } from 'react'
import { fetchMarketplaceConfig, type MarketplaceConfig } from '../services/contracts'

export function useMarketplaceConfig() {
  const [config, setConfig] = useState<MarketplaceConfig>({
    owner: '',
    feeBps: 250n,
    feePercent: '2.5%',
    paused: false,
  })
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async (force = true) => {
    setLoading(true)
    const res = await fetchMarketplaceConfig(force)
    setConfig(res)
    setLoading(false)
  }, [])

  useEffect(() => {
    refresh(false)
    const timer = setInterval(() => refresh(false), 30000)
    return () => clearInterval(timer)
  }, [refresh])

  return { ...config, loading, refresh }
}
