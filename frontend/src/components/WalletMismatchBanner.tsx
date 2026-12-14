// Cảnh báo khi đăng nhập bằng ví A nhưng MetaMask đang chọn ví B.
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useI18n } from '../i18n'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function WalletMismatchBanner() {
  const { t } = useI18n()
  const { address } = useWallet()
  const { status, user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  if (
    status !== 'authenticated' ||
    !user ||
    user.kind !== 'wallet' ||
    !user.address ||
    !address ||
    address.toLowerCase() === user.address.toLowerCase()
  ) {
    return null
  }

  const handleRelogin = async () => {
    if (busy) return
    setFailed(false)
    setBusy(true)
    try {
      await logout()
      navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const loginAddr = shortAddr(user.address)
  const walletAddr = shortAddr(address)

  return (
    <Banner
      variant="warning"
      action={
        <button
          type="button"
          onClick={() => void handleRelogin()}
          disabled={busy}
          className="underline font-semibold hover:text-[var(--text)] cursor-pointer"
        >
          {busy ? t('common.bannerWalletMismatchSigningOut') : t('common.bannerWalletMismatchRelogin')}
        </button>
      }
    >
      {t('common.bannerWalletMismatch', { loginAddr, walletAddr })}
      {failed ? t('common.bannerWalletMismatchFailed') : null}
    </Banner>
  )
}
