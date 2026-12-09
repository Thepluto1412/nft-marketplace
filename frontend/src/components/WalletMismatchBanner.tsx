// Cảnh báo khi đăng nhập bằng ví A nhưng MetaMask đang chọn ví B.
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function WalletMismatchBanner() {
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
          {busy ? 'Đang đăng xuất…' : 'Đăng nhập lại bằng ví này'}
        </button>
      }
    >
      Bạn đăng nhập bằng ví <span className="tabular font-mono">{loginAddr}</span> nhưng MetaMask
      đang chọn ví <span className="tabular font-mono">{walletAddr}</span>. Giao dịch sẽ được ký
      bằng ví <span className="tabular font-mono">{walletAddr}</span>, còn quyền trên Atalier (hỗ
      trợ, kiểm duyệt) vẫn theo ví <span className="tabular font-mono">{loginAddr}</span>.
      {failed ? ' Không đăng xuất được, hãy thử lại.' : null}
    </Banner>
  )
}
