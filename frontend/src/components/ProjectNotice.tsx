import { Link } from 'react-router-dom'
import { AlertTriangle, Banknote } from 'lucide-react'
import ModalDialog from './ModalDialog'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import { useI18n } from '../i18n'

interface ProjectNoticeProps {
  open: boolean
  onAcknowledge: () => void
  onDismissForever: () => void
}

export default function ProjectNotice({
  open,
  onAcknowledge,
  onDismissForever,
}: ProjectNoticeProps) {
  const { t } = useI18n()
  const { config } = useRuntimeConfig()
  // Chỉ nói tới tiền thật khi máy chủ thật sự bật chuyển khoản ngân hàng cho Cửa hàng VND.
  const realMoneyShop = Boolean(
    config?.features.fiatSandbox !== false && config?.fiatSandbox?.bankTransfer,
  )

  return (
    <ModalDialog
      open={open}
      onClose={onAcknowledge}
      maxWidthClass="max-w-lg"
      subtitle={t('nav.noticeSubtitle')}
      title={realMoneyShop ? t('nav.noticeTitleRealMoney') : t('nav.noticeTitleTestnet')}
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)] leading-relaxed">{t('nav.noticeIntro')}</p>

        {realMoneyShop && (
          <div className="flex items-start gap-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] p-3.5">
            <Banknote
              size={16}
              className="text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-semibold text-[var(--text)]">
                {t('nav.noticeRealMoneyHeading')}
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                {t('nav.noticeRealMoneyBodyPrefix')}
                <Link
                  to="/terms"
                  onClick={onAcknowledge}
                  className="text-[var(--accent)] hover:underline"
                >
                  {t('nav.noticeRealMoneyTermsLink')}
                </Link>
                .
              </p>
            </div>
          </div>
        )}

        <div className="flex items-start gap-3 bg-[var(--warn-soft)] border border-[var(--warn-border)] rounded-[6px] p-3.5">
          <AlertTriangle
            size={16}
            className="text-[var(--warn)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-semibold text-[var(--text)]">
              {t('nav.noticeWalletHeading')}
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {t('nav.noticeWalletBody')}
            </p>
          </div>
        </div>

        <div>
          <Link
            to="/guide"
            onClick={onAcknowledge}
            className="inline-block text-xs text-[var(--accent)] hover:underline"
          >
            {t('nav.noticeFirstTimeLink')}
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onDismissForever}
            className="btn-secondary w-full sm:w-auto"
          >
            {t('nav.noticeDontShowAgain')}
          </button>
          <button
            type="button"
            onClick={onAcknowledge}
            className="btn-primary w-full sm:w-auto"
          >
            {t('nav.noticeUnderstood')}
          </button>
        </div>

        <p className="text-xs text-[var(--muted)] text-center">{t('nav.noticeBrowserOnly')}</p>
      </div>
    </ModalDialog>
  )
}
