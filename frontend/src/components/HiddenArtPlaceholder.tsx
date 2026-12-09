import { EyeOff } from 'lucide-react'

interface HiddenArtPlaceholderProps {
  compact?: boolean
}

export default function HiddenArtPlaceholder({ compact = false }: HiddenArtPlaceholderProps) {
  return (
    <div
      role="img"
      aria-label="Nội dung đã bị ẩn"
      className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--raised)] text-[var(--muted)] text-center p-3"
    >
      <EyeOff size={compact ? 20 : 32} aria-hidden="true" />
      <span className={compact ? 'text-xs' : 'text-sm font-medium'}>Nội dung đã bị ẩn</span>
    </div>
  )
}
