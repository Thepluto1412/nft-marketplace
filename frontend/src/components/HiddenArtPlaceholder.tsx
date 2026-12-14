import { EyeOff } from 'lucide-react'
import { useI18n } from '../i18n'

interface HiddenArtPlaceholderProps {
  compact?: boolean
}

export default function HiddenArtPlaceholder({ compact = false }: HiddenArtPlaceholderProps) {
  const { t } = useI18n()
  const label = t('nft.hiddenArtLabel')
  return (
    <div
      role="img"
      aria-label={label}
      className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--raised)] text-[var(--muted)] text-center p-3"
    >
      <EyeOff size={compact ? 20 : 32} aria-hidden="true" />
      <span className={compact ? 'text-xs' : 'text-sm font-medium'}>{label}</span>
    </div>
  )
}
