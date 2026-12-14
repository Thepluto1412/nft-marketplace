import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useI18n } from '../i18n'

export default function NotFound() {
  const { t } = useI18n()

  useEffect(() => {
    document.title = t('explore.notFoundPageTitle')
  }, [t])

  return (
    <main className="max-w-md mx-auto px-4 py-24 text-center space-y-4">
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-[10px] p-8 space-y-4">
        <p className="font-mono text-4xl font-bold text-[var(--accent)]">404</p>
        <h1 className="font-sans font-semibold text-xl text-[var(--text)]">
          {t('explore.notFoundHeading')}
        </h1>
        <p className="text-xs text-[var(--muted)] leading-relaxed">{t('explore.notFoundDesc')}</p>
        <div className="pt-2">
          <Link to="/" className="btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5">
            <ArrowLeft size={14} />
            <span>{t('explore.notFoundBackHome')}</span>
          </Link>
        </div>
      </div>
    </main>
  )
}
