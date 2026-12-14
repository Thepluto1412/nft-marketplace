import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { useI18n, type Lang } from '../i18n'

const RECAPTCHA_SCRIPT_BASE = 'https://www.google.com/recaptcha/api.js?render=explicit'
const RECAPTCHA_SCRIPT_ID = 'atalier-google-recaptcha-script'
const LOAD_TIMEOUT_MS = 10_000

interface GrecaptchaApi {
  ready: (cb: () => void) => void
  render: (
    container: HTMLElement,
    params: {
      sitekey: string
      theme?: 'dark' | 'light'
      callback?: (token: string) => void
      'expired-callback'?: () => void
      'error-callback'?: () => void
    },
  ) => number
  reset: (widgetId?: number) => void
}

declare global {
  interface Window {
    grecaptcha?: GrecaptchaApi
  }
}

let scriptLoadPromise: Promise<GrecaptchaApi> | null = null

function loadRecaptchaScript(lang: Lang): Promise<GrecaptchaApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No browser environment'))
  }
  if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
    return Promise.resolve(window.grecaptcha)
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise
  }

  scriptLoadPromise = new Promise<GrecaptchaApi>((resolve, reject) => {
    let settled = false
    const finishOk = (api: GrecaptchaApi) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(api)
    }
    const finishErr = (reason: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      scriptLoadPromise = null
      const stale = document.getElementById(RECAPTCHA_SCRIPT_ID)
      if (stale) stale.remove()
      reject(reason)
    }

    const timer = window.setTimeout(() => {
      finishErr(new Error('reCAPTCHA load timeout'))
    }, LOAD_TIMEOUT_MS)

    const waitReady = () => {
      const api = window.grecaptcha
      if (!api) {
        finishErr(new Error('reCAPTCHA failed to initialize'))
        return
      }
      if (typeof api.ready === 'function') {
        api.ready(() => {
          if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
            finishOk(window.grecaptcha)
          } else {
            finishErr(new Error('reCAPTCHA not ready'))
          }
        })
      } else if (typeof api.render === 'function') {
        finishOk(api)
      } else {
        finishErr(new Error('Invalid reCAPTCHA'))
      }
    }

    const existing = document.getElementById(RECAPTCHA_SCRIPT_ID) as HTMLScriptElement | null
    if (existing) {
      if (window.grecaptcha) {
        waitReady()
      } else {
        existing.addEventListener('load', waitReady, { once: true })
        existing.addEventListener(
          'error',
          () => finishErr(new Error('Failed to load reCAPTCHA script')),
          { once: true },
        )
      }
      return
    }

    const script = document.createElement('script')
    script.id = RECAPTCHA_SCRIPT_ID
    script.src = `${RECAPTCHA_SCRIPT_BASE}&hl=${lang === 'en' ? 'en' : 'vi'}`
    script.async = true
    script.defer = true
    script.onload = waitReady
    script.onerror = () => finishErr(new Error('Failed to load reCAPTCHA script'))
    document.head.appendChild(script)
  })

  return scriptLoadPromise
}

export interface RecaptchaBoxHandle {
  reset: () => void
}

interface RecaptchaBoxProps {
  siteKey: string
  onToken: (token: string | null) => void
}

const RecaptchaBox = forwardRef<RecaptchaBoxHandle, RecaptchaBoxProps>(function RecaptchaBox(
  { siteKey, onToken },
  ref,
) {
  const { t, lang } = useI18n()
  const hostRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<number | null>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken
  // Ngôn ngữ chỉ dùng cho lần tải script đầu tiên (Google cố định ngôn ngữ theo lần tải đó). Không đưa vào mảng
  // phụ thuộc: đổi ngôn ngữ mà vẽ lại ô thì sẽ xóa mất mã reCAPTCHA người dùng vừa đánh dấu.
  const langRef = useRef(lang)
  langRef.current = lang

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  useImperativeHandle(ref, () => ({
    reset() {
      onTokenRef.current(null)
      if (widgetIdRef.current !== null && window.grecaptcha) {
        try {
          window.grecaptcha.reset(widgetIdRef.current)
        } catch {
          // Bỏ qua nếu widget đã bị tháo khỏi DOM
        }
      }
    },
  }))

  useEffect(() => {
    let cancelled = false
    setLoadState('loading')
    widgetIdRef.current = null
    onTokenRef.current(null)

    const host = hostRef.current
    if (host) {
      host.innerHTML = ''
    }

    void loadRecaptchaScript(langRef.current)
      .then((api) => {
        if (cancelled || !hostRef.current) return
        const mountNode = document.createElement('div')
        hostRef.current.innerHTML = ''
        hostRef.current.appendChild(mountNode)
        const id = api.render(mountNode, {
          sitekey: siteKey,
          theme: 'dark',
          // Widget cũ (đã tháo) không được ghi đè mã của widget mới.
          callback: (token: string) => {
            if (!cancelled) onTokenRef.current(token)
          },
          'expired-callback': () => {
            if (!cancelled) onTokenRef.current(null)
          },
          'error-callback': () => {
            if (!cancelled) onTokenRef.current(null)
          },
        })
        widgetIdRef.current = id
        setLoadState('ready')
      })
      .catch(() => {
        if (cancelled) return
        onTokenRef.current(null)
        setLoadState('error')
      })

    return () => {
      cancelled = true
      const widgetId = widgetIdRef.current
      widgetIdRef.current = null
      if (widgetId !== null && window.grecaptcha) {
        try {
          window.grecaptcha.reset(widgetId)
        } catch {
          // Bỏ qua nếu Google đã tự gỡ widget
        }
      }
      if (hostRef.current) {
        hostRef.current.innerHTML = ''
      }
    }
  }, [siteKey, attempt])

  const handleRetry = () => {
    scriptLoadPromise = null
    setAttempt((n) => n + 1)
  }

  return (
    <div className="space-y-1.5">
      <p className="block text-xs font-medium text-[var(--text)]">
        {t('auth.recaptchaHeading')}
      </p>

      {loadState === 'error' && (
        <div
          role="alert"
          className="p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] space-y-2 leading-relaxed"
        >
          <p>{t('auth.recaptchaError')}</p>
          <button type="button" onClick={handleRetry} className="btn-secondary text-xs">
            <RefreshCw size={13} aria-hidden="true" />
            <span>{t('common.retry')}</span>
          </button>
        </div>
      )}

      {/* Luôn giữ khung chứa widget trong DOM (chỉ ẩn khi lỗi): bấm "Thử lại" lúc script đã tải xong
          thì widget phải có chỗ để vẽ ngay, nếu không vòng tải sẽ quay mãi. */}
      <div className="min-h-[78px]" hidden={loadState === 'error'}>
        {loadState === 'loading' && (
          <div className="flex items-center gap-2 text-xs text-[var(--muted)] py-3">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            <span>{t('auth.recaptchaLoading')}</span>
          </div>
        )}
        <div ref={hostRef} className="overflow-x-auto" />
      </div>
    </div>
  )
})

export default RecaptchaBox
