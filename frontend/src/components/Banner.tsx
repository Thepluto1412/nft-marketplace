import { type ReactNode } from 'react'
import { AlertCircle, AlertTriangle, Info, PauseCircle } from 'lucide-react'

export type BannerVariant = 'warning' | 'error' | 'pause' | 'info'

interface BannerProps {
  variant?: BannerVariant
  children: ReactNode
  action?: ReactNode
  className?: string
}

export default function Banner({ variant = 'info', children, action, className = '' }: BannerProps) {
  const configs = {
    warning: {
      bg: 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn)]',
      icon: AlertTriangle,
      iconColor: 'text-[var(--warn)]',
    },
    error: {
      bg: 'bg-[var(--down-soft)] border-[var(--down-border)] text-[var(--down)]',
      icon: AlertCircle,
      iconColor: 'text-[var(--down)]',
    },
    pause: {
      bg: 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn)]',
      icon: PauseCircle,
      iconColor: 'text-[var(--warn)]',
    },
    info: {
      bg: 'bg-[var(--panel)] border-[var(--line)] text-[var(--text)]',
      icon: Info,
      iconColor: 'text-[var(--muted)]',
    },
  }

  const { bg, icon: Icon, iconColor } = configs[variant]

  return (
    <div
      role="alert"
      className={`w-full py-2 px-4 text-xs font-sans flex items-center justify-between border-b ${bg} ${className}`}
    >
      <div className="flex items-center gap-2 max-w-[1440px] mx-auto w-full">
        <Icon size={15} className={`shrink-0 ${iconColor}`} aria-hidden="true" />
        <div className="leading-snug flex-1">{children}</div>
        {action && <div className="shrink-0 ml-3">{action}</div>}
      </div>
    </div>
  )
}
