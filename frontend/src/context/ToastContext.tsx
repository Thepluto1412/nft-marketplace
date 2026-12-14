import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from 'react'
import { ExternalLink, X, CheckCircle2, AlertCircle, Loader2, Info } from 'lucide-react'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'
import { useI18n } from '../i18n'

export type ToastType = 'signing' | 'pending' | 'success' | 'error' | 'neutral'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastItem {
  id: string
  type: ToastType
  title: string
  message?: string
  hash?: string
  action?: ToastAction
  timestamp: number
}

interface ToastContextValue {
  toasts: ToastItem[]
  showToast: (
    type: ToastType,
    title: string,
    message?: string,
    hash?: string,
    action?: ToastAction,
  ) => string
  updateToast: (
    id: string,
    type: ToastType,
    title: string,
    message?: string,
    hash?: string,
    action?: ToastAction,
  ) => void
  removeToast: (id: string) => void
  celebrationLot: string | null
  setCelebrationLot: (lot: string | null) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

function shortTxHash(hash: string): string {
  if (hash.length <= 18) return hash
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [celebrationLot, setCelebrationLot] = useState<string | null>(null)
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const removeToast = useCallback(
    (id: string) => {
      clearTimer(id)
      setToasts((prev) => prev.filter((t) => t.id !== id))
    },
    [clearTimer],
  )

  const scheduleAutoRemove = useCallback(
    (id: string, type: ToastType, hasAction = false) => {
      clearTimer(id)
      // Toast có nút hành động không tự đóng (WCAG 2.2.1): người dùng cần đủ thời gian để bấm.
      if (hasAction) return
      if (type === 'success' || type === 'error' || type === 'neutral') {
        const delay = type === 'neutral' ? 4500 : 5000
        const timer = setTimeout(() => {
          removeToast(id)
        }, delay)
        timersRef.current.set(id, timer)
      }
    },
    [clearTimer, removeToast],
  )

  const showToast = useCallback(
    (
      type: ToastType,
      title: string,
      message?: string,
      hash?: string,
      action?: ToastAction,
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      const item: ToastItem = { id, type, title, message, hash, action, timestamp: Date.now() }
      setToasts((prev) => [...prev.slice(-4), item])
      scheduleAutoRemove(id, type, Boolean(action))
      return id
    },
    [scheduleAutoRemove],
  )

  const updateToast = useCallback(
    (
      id: string,
      type: ToastType,
      title: string,
      message?: string,
      hash?: string,
      action?: ToastAction,
    ) => {
      setToasts((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            return { ...t, type, title, message, hash: hash ?? t.hash, action }
          }
          return t
        }),
      )
      scheduleAutoRemove(id, type, Boolean(action))
    },
    [scheduleAutoRemove],
  )

  useEffect(() => {
    if (!celebrationLot) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCelebrationLot(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [celebrationLot])

  return (
    <ToastContext.Provider
      value={{ toasts, showToast, updateToast, removeToast, celebrationLot, setCelebrationLot }}
    >
      {children}

      {/* Toast Container Toàn Cục */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          const explorerHref = toast.hash ? txLink(toast.hash) : null

          return (
            <div
              key={toast.id}
              className="pointer-events-auto p-3.5 border border-[var(--line)] bg-[var(--panel)] text-[var(--text)] rounded-[10px] float-shadow flex flex-col gap-1.5 anim-dialog-pop"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  {toast.type === 'signing' && (
                    <Loader2 size={15} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                  )}
                  {toast.type === 'pending' && (
                    <Loader2 size={15} className="animate-spin text-[var(--muted)]" aria-hidden="true" />
                  )}
                  {toast.type === 'success' && (
                    <CheckCircle2 size={15} className="text-[var(--up)]" aria-hidden="true" />
                  )}
                  {toast.type === 'error' && (
                    <AlertCircle size={15} className="text-[var(--down)]" aria-hidden="true" />
                  )}
                  {toast.type === 'neutral' && (
                    <Info size={15} className="text-[var(--muted)]" aria-hidden="true" />
                  )}
                  <span className="font-medium text-xs text-[var(--text)]">{toast.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  className="text-[var(--muted)] hover:text-[var(--text)] p-1 -mr-1 cursor-pointer rounded"
                  aria-label={t('common.dismissNotice')}
                >
                  <X size={14} />
                </button>
              </div>

              {toast.message && (
                <p className="text-xs text-[var(--muted)] leading-relaxed pl-6 font-sans">
                  {toast.message}
                </p>
              )}

              {toast.hash && (
                <div className="pl-6 pt-0.5">
                  {explorerHref ? (
                    <a
                      href={explorerHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline"
                    >
                      <span>{t('common.toastViewExplorer', { hash: shortTxHash(toast.hash) })}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ) : (
                    <span
                      title={toast.hash}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--muted)]"
                    >
                      Tx: {shortTxHash(toast.hash)}
                    </span>
                  )}
                </div>
              )}

              {toast.action && (
                <div className="pl-6 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick()
                      removeToast(toast.id)
                    }}
                    className="btn-primary text-xs py-1 px-2.5 min-h-[30px]"
                  >
                    {toast.action.label}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Modal Xác Nhận Mua Thành Công */}
      {celebrationLot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="celebration-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--overlay)]"
          onClick={() => setCelebrationLot(null)}
        >
          <div
            className="p-6 max-w-md w-full bg-[var(--panel)] text-center space-y-4 border border-[var(--line)] rounded-[10px] float-shadow anim-dialog-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-[var(--up-soft)] text-[var(--up)] flex items-center justify-center">
              <CheckCircle2 size={24} aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <span className="badge badge-up">{t('common.toastOnChainConfirmed')}</span>
              <h3 id="celebration-title" className="font-sans font-semibold text-xl text-[var(--text)] pt-1">
                {t('common.toastBoughtLot', { lot: celebrationLot })}
              </h3>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {t('common.toastTransferredToWallet', { network: ACTIVE_NETWORK.name })}
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setCelebrationLot(null)}
                className="btn-primary w-full text-xs py-2.5"
              >
                {t('common.toastContinueTrading')}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
