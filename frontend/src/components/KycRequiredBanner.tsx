// Cảnh báo khi ví MetaMask đang kết nối chưa được xác minh KYC (18+).
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { shortAddr } from '../lib/format'
import Banner from './Banner'

export default function KycRequiredBanner() {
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
          <Link to="/account" className="btn-secondary">
            Xác minh ngay
          </Link>
        ) : (
          <Link to="/login?next=/account" className="btn-secondary">
            Đăng nhập bằng ví để xác minh
          </Link>
        )
      }
    >
      Ví <span className="tabular font-mono">{shortAddr(address)}</span> chưa được xác minh KYC.
      Atelier có nội dung dành cho người từ 18 tuổi trở lên, nên trên website ví chưa xác minh không
      đúc, niêm yết hay mua NFT được. Nếu đã gửi hồ sơ, hãy chờ quản trị viên duyệt.
    </Banner>
  )
}
