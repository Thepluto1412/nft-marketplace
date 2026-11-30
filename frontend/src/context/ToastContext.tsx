import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'
import { ExternalLink, X, CheckCircle2, AlertCircle, Loader2, Info } from 'lucide-react'
import { ACTIVE_NETWORK, txLink } from '../chain/networks'

export type ToastType = 'signing' | 'pending' | 'success' | 'error' | 'neutral'

export interface ToastItem {
  id: string
  type: ToastType
  title: string
  message?: string
  hash?: string
  timestamp: number
}

interface ToastContextValue {
  toasts: ToastItem[]
  showToast: (type: ToastType, title: string, message?: string, hash?: string) => string
  updateToast: (id: string, type: ToastType, title: string, message?: string, hash?: string) => void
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
    (id: string, type: ToastType) => {
      clearTimer(id)
      if (type === 'success' || type === 'error' || type === 'neutral') {
        const delay = type === 'neutral' ? 6000 : 8000
        const timer = setTimeout(() => {
          removeToast(id)
        }, delay)
        timersRef.current.set(id, timer)
      }
    },
    [clearTimer, removeToast],
  )

  const showToast = useCallback(
    (type: ToastType, title: string, message?: string, hash?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      const item: ToastItem = { id, type, title, message, hash, timestamp: Date.now() }
      setToasts((prev) => [...prev.slice(-4), item])
      scheduleAutoRemove(id, type)
      return id
    },
    [scheduleAutoRemove],
  )

  const updateToast = useCallback(
    (id: string, type: ToastType, title: string, message?: string, hash?: string) => {
      setToasts((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            return { ...t, type, title, message, hash: hash ?? t.hash }
          }
          return t
        }),
      )
      scheduleAutoRemove(id, type)
    },
    [scheduleAutoRemove],
  )

  return (
    <ToastContext.Provider
      value={{ toasts, showToast, updateToast, removeToast, celebrationLot, setCelebrationLot }}
    >
      {children}

      {/* Toast Container Toàn Cục */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"
      >
        {toasts.map((toast) => {
          const explorerHref = toast.hash ? txLink(toast.hash) : null

          return (
            <div
              key={toast.id}
              className="pointer-events-auto p-3.5 border border-[var(--line)] bg-[var(--panel)] text-[var(--text)] rounded shadow-xl flex flex-col gap-1.5 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  {toast.type === 'signing' && (
                    <Loader2 size={15} className="animate-spin text-[var(--accent)]" />
                  )}
                  {toast.type === 'pending' && (
                    <Loader2 size={15} className="animate-spin text-[var(--muted)]" />
                  )}
                  {toast.type === 'success' && (
                    <CheckCircle2 size={15} className="text-[var(--up)]" />
                  )}
                  {toast.type === 'error' && (
                    <AlertCircle size={15} className="text-[var(--down)]" />
                  )}
                  {toast.type === 'neutral' && (
                    <Info size={15} className="text-[var(--muted)]" />
                  )}
                  <span className="font-medium text-xs text-[var(--text)]">{toast.title}</span>
                </div>
                <button
                  onClick={() => removeToast(toast.id)}
                  className="text-[var(--muted)] hover:text-[var(--text)] p-0.5 -mr-0.5"
                  aria-label="Đóng thông báo"
                >
                  <X size={14} />
                </button>
              </div>

              {toast.message && (
                <p className="text-xs text-[var(--muted)] leading-relaxed pl-5 font-sans">
                  {toast.message}
                </p>
              )}

              {toast.hash && (
                <div className="pl-5 pt-0.5">
                  {explorerHref ? (
                    <a
                      href={explorerHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline"
                    >
                      Xem trên Etherscan ({shortTxHash(toast.hash)}) <ExternalLink size={10} />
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
            </div>
          )
        })}
      </div>

      {/* Modal Chúc Mừng Mua Thành Công */}
      {celebrationLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="p-6 max-w-md w-full bg-[var(--panel)] text-center space-y-4 border border-[var(--line)] rounded-lg shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-full bg-[rgba(82,214,160,0.15)] text-[var(--up)] flex items-center justify-center">
              <CheckCircle2 size={24} />
            </div>

            <div className="space-y-1.5">
              <span className="badge badge-success">Đã xác nhận on-chain</span>
              <h3 className="font-sans font-semibold text-xl text-[var(--text)] pt-1">
                Bạn đã sở hữu {celebrationLot}
              </h3>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Tác phẩm đã được chuyển thành công vào ví của bạn. Quyền sở hữu được cập nhật vĩnh viễn trên sổ cái {ACTIVE_NETWORK.name}.
              </p>
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={() => setCelebrationLot(null)}
                className="btn-primary w-full text-xs py-2.5"
              >
                Tiếp tục xem thị trường
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
