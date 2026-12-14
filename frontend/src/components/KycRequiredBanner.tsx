// Cảnh báo khi ví MetaMask đang kết nối chưa được xác minh KYC (18+).
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useI18n } from '../i18n'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function KycRequiredBanner() {
  const { t } = useI18n()
  const { address, kycRequired, walletKycVerified, walletLocked } = useWallet()
  const { user } = useAuth()

  if (!address || !kycRequired || walletKycVerified !== false || walletLocked) {
    return null
  }

  const loggedInSameWallet =
    user?.kind === 'wallet' &&
    Boolean(user.address) &&
    user.address!.toLowerCase() === address.toLowerCase()

  return (
    <Banner
      variant="warning"
      action={
        loggedInSameWallet ? (
          <Link to="/account?tab=xac-minh" className="btn-secondary">
            {t('common.bannerKycVerifyNow')}
          </Link>
        ) : (
          <Link to="/login?next=%2Faccount%3Ftab%3Dxac-minh" className="btn-secondary">
            {t('common.bannerKycLoginToVerify')}
          </Link>
        )
      }
    >
      {t('common.bannerKycMessage', { addr: shortAddr(address) })}
    </Banner>
  )
}
