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
      bg: 'bg-[rgba(245,194,107,0.12)] border-[rgba(245,194,107,0.3)] text-[var(--warn)]',
      icon: AlertTriangle,
      iconColor: 'text-[var(--warn)]',
    },
    error: {
      bg: 'bg-[rgba(255,123,123,0.12)] border-[rgba(255,123,123,0.3)] text-[var(--down)]',
      icon: AlertCircle,
      iconColor: 'text-[var(--down)]',
    },
    pause: {
      bg: 'bg-[rgba(245,194,107,0.14)] border-[rgba(245,194,107,0.35)] text-[var(--warn)]',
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
      <div className="flex items-center gap-2 max-w-7xl mx-auto w-full">
        <Icon size={15} className={`shrink-0 ${iconColor}`} />
        <div className="leading-snug flex-1">{children}</div>
        {action && <div className="shrink-0 ml-3">{action}</div>}
      </div>
    </div>
  )
}
