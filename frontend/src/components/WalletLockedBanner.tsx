// Cảnh báo khi ví MetaMask đang kết nối bị quản trị viên Atalier khóa.
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useI18n } from '../i18n'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function WalletLockedBanner() {
  const { t } = useI18n()
  const { address, walletLocked } = useWallet()
  const { status } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  if (!address || !walletLocked) {
    return null
  }

  return (
    <Banner
      variant="error"
      action={
        status === 'authenticated' ? undefined : (
          <button
            type="button"
            onClick={() =>
              navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
            }
            className="underline font-semibold hover:text-[var(--text)] cursor-pointer"
          >
            {t('common.bannerWalletLockedLogin')}
          </button>
        )
      }
    >
      {t('common.bannerWalletLocked', { addr: shortAddr(address) })}
    </Banner>
  )
}
