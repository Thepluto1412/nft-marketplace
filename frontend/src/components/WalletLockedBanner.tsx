// Cảnh báo khi ví MetaMask đang kết nối bị quản trị viên Atelier khóa.
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function WalletLockedBanner() {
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
            Đăng nhập bằng ví để xem lý do
          </button>
        )
      }
    >
      Ví <span className="tabular font-mono">{shortAddr(address)}</span> đang bị quản trị viên
      Atelier khóa. Trên website, ví này không đúc, niêm yết hay mua NFT được, và tác phẩm ví này
      đang bán chuyển sang Tạm ngừng bán. Bạn vẫn hủy niêm yết và rút tiền đã bán được.
    </Banner>
  )
}
