import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../i18n'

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
  const { t } = useI18n()
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  // Giữ onClose/disableClose mới nhất trong ref: nơi dùng hay truyền hàm viết tại chỗ (mỗi lần
  // render một hàm mới). Nếu hiệu ứng dưới phụ thuộc vào chúng, mỗi lần gõ phím nó chạy lại,
  // trả focus về nút mở hộp thoại rồi focus nút đóng, làm người dùng mất con trỏ khi đang gõ.
  const onCloseRef = useRef(onClose)
  const disableCloseRef = useRef(disableClose)
  useEffect(() => {
    onCloseRef.current = onClose
    disableCloseRef.current = disableClose
  })

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null

    const focusTimer = setTimeout(() => {
      const panel = panelRef.current
      if (!panel) return
      // Ô đánh dấu data-autofocus (ví dụ ô nhập mã) được focus trước nút đóng hộp thoại.
      const preferred = panel.querySelector<HTMLElement>('[data-autofocus]:not([disabled])')
      const focusable =
        preferred ??
        panel.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
      focusable?.focus()
    }, 10)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!disableCloseRef.current) {
          e.preventDefault()
          e.stopPropagation()
          onCloseRef.current()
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
  }, [open])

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
              <div className="text-xs text-[var(--muted)]">{subtitle}</div>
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
            aria-label={t('common.closeDialog')}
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
