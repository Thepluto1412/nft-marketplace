// Thông số cấu hình mạng và hợp đồng — Sepolia testnet
export const CHAIN_ID = 11155111
export const CHAIN_NAME = 'Sepolia'
export const EXPLORER = 'https://sepolia.etherscan.io'

export const MYNFT_ADDRESS   = '0x2062f74F44642FF8C363cCcF502472B9B6a64EB2'
export const MARKET_ADDRESS  = '0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e'

// Block triển khai hợp đồng trên Sepolia (~12162692) để quét event
export const DEPLOY_BLOCK = 12162692

// RPC chỉ đọc công khai. Người dùng có thể ghi đè qua biến VITE_PUBLIC_RPC.
export const PUBLIC_RPC: string =
  (import.meta.env && import.meta.env.VITE_PUBLIC_RPC) ||
  'https://ethereum-sepolia-rpc.publicnode.com'

/**
 * Thống nhất định dạng số Lot: Lot = tokenId + 1
 * Ví dụ: tokenId 0 -> "Lot 001", tokenId 9 -> "Lot 010", tokenId 99 -> "Lot 100"
 */
export function formatLot(tokenId: number): string {
  const lotNum = tokenId + 1
  return `Lot ${String(lotNum).padStart(3, '0')}`
}

/** Chuyển đổi ipfs://CID thành gateway URL, giữ nguyên data URI và https URL */
export function ipfsUrl(uri: string): string {
  if (!uri) return ''
  if (uri.startsWith('ipfs://')) {
    return `https://ipfs.io/ipfs/${uri.slice(7)}`
  }
  return uri
}

/** Rút gọn địa chỉ ví 0x... */
export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

// Liên kết Etherscan
export const txLink   = (hash: string) => `${EXPLORER}/tx/${hash}`
export const addrLink = (addr: string) => `${EXPLORER}/address/${addr}`

// Bản dịch lỗi Smart Contract sang tiếng Việt rõ ràng, dễ hiểu
export const CONTRACT_ERRORS: Record<string, string> = {
  PriceZero:                   'Giá niêm yết phải lớn hơn 0 ETH.',
  NotOwner:                    'Bạn không phải chủ sở hữu NFT này.',
  NotApproved:                 'Sàn chưa được cấp quyền chuyển NFT. Vui lòng approve trước.',
  AlreadyListed:               'NFT này đã được niêm yết trên sàn.',
  NotListed:                   'NFT này hiện chưa được niêm yết.',
  NotSeller:                   'Chỉ người niêm yết mới có quyền hủy niêm yết.',
  WrongPayment:                'Số tiền gửi thanh toán không khớp với giá niêm yết.',
  StaleListing:                'Niêm yết không còn hợp lệ do chủ sở hữu hoặc quyền ủy quyền đã thay đổi.',
  CannotBuyOwnItem:            'Bạn không thể mua NFT do chính mình niêm yết.',
  NoProceeds:                  'Không có số dư doanh thu nào để rút.',
  NoFees:                      'Không có phí sàn tích lũy để rút.',
  FeeTooHigh:                  'Mức phí sàn vượt quá giới hạn tối đa cho phép (10%).',
  TransferFailed:              'Chuyển tiền qua mạng thất bại.',
  EnforcedPause:               'Sàn giao dịch hiện đang tạm dừng hoạt động.',
  OwnableUnauthorizedAccount:  'Thao tác này chỉ dành cho tài khoản quản trị viên.',
  ReentrancyGuardReentrantCall:'Phát hiện thao tác đồng thời. Giao dịch bị từ chối.',
}

/** Phân tích thông báo lỗi từ ethers hoặc contract */
export function parseContractError(err: unknown): string {
  const msg = (err as { reason?: string; message?: string })?.reason ||
              (err as { message?: string })?.message ||
              String(err)

  for (const [key, text] of Object.entries(CONTRACT_ERRORS)) {
    if (msg.includes(key)) return text
  }
  if (msg.toLowerCase().includes('reject') || msg.includes('4001')) {
    return 'Bạn đã từ chối ký giao dịch trong ví.'
  }
  if (msg.includes('insufficient funds')) {
    return 'Số dư ETH trong ví không đủ để thanh toán giá trị và phí gas.'
  }
  if (msg.includes('network changed')) {
    return 'Mạng lưới ví đã thay đổi. Vui lòng kết nối lại.'
  }
  return msg.length > 150 ? msg.slice(0, 150) + '…' : msg
}
