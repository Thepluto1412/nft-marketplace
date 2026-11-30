import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ModalDialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  disableClose?: boolean
  maxWidthClass?: string
  children: ReactNode
}

export default function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  disableClose = false,
  maxWidthClass = 'max-w-md',
  children,
}: ModalDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null

    const focusTimer = setTimeout(() => {
      const panel = panelRef.current
      if (!panel) return
      const focusable = panel.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      focusable?.focus()
    }, 10)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!disableClose) {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
        return
      }

      if (e.key === 'Tab' && panelRef.current) {
        const nodes = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        )
        if (nodes.length === 0) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown, true)
      previousFocusRef.current?.focus?.()
    }
  }, [open, onClose, disableClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--overlay)]"
      onClick={() => {
        if (!disableClose) onClose()
      }}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} bg-[var(--panel)] border border-[var(--line)] rounded-[10px] p-5 space-y-4 float-shadow anim-dialog-pop text-left`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-3">
          <div>
            {subtitle && (
              <div className="tabular font-mono text-xs text-[var(--muted)]">{subtitle}</div>
            )}
            <h2 id="modal-dialog-title" className="font-sans font-semibold text-base text-[var(--text)]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!disableClose) onClose()
            }}
            disabled={disableClose}
            aria-label="Đóng hộp thoại"
            className="text-[var(--muted)] hover:text-[var(--text)] p-1 -mr-1 rounded transition-colors duration-180 cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {children}
      </div>
    </div>
  )
}
