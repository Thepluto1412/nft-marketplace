import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import {
  findConfigMismatch,
  loadRuntimeConfig,
  type RuntimeConfig,
} from '../lib/runtimeConfig'

export function useRuntimeConfig(): {
  config: RuntimeConfig | null
  status: 'loading' | 'ok' | 'unavailable'
  mismatch: string[]
} {
  const { lang } = useI18n()
  const [config, setConfig] = useState<RuntimeConfig | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'unavailable'>('loading')

  useEffect(() => {
    let cancelled = false
    void loadRuntimeConfig().then((rc) => {
      if (cancelled) return
      setConfig(rc)
      setStatus(rc ? 'ok' : 'unavailable')
    })
    return () => {
      cancelled = true
    }
  }, [])

  const mismatch = useMemo(() => (config ? findConfigMismatch(config, lang) : []), [config, lang])

  return { config, status, mismatch }
}
