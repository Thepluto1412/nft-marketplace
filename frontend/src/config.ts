// Contract addresses — Sepolia testnet
export const CHAIN_ID = 11155111
export const CHAIN_NAME = 'Sepolia'
export const EXPLORER = 'https://sepolia.etherscan.io'

export const MYNFT_ADDRESS   = '0x2062f74F44642FF8C363cCcF502472B9B6a64EB2'
export const MARKET_ADDRESS  = '0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e'

// Public read-only RPC (no private key). Override via VITE_PUBLIC_RPC in .env.local
// When MetaMask is connected we always prefer the user's BrowserProvider.
export const PUBLIC_RPC: string =
  import.meta.env['VITE_PUBLIC_RPC'] ?? 'https://ethereum-sepolia-rpc.publicnode.com'

// Convert ipfs:// → https gateway
export function ipfsUrl(uri: string): string {
  if (!uri) return ''
  if (uri.startsWith('ipfs://')) return `https://ipfs.io/ipfs/${uri.slice(7)}`
  return uri
}

// Shorten 0x address
export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

// Explorer links
export const txLink   = (hash: string) => `${EXPLORER}/tx/${hash}`
export const addrLink = (addr: string) => `${EXPLORER}/address/${addr}`

// Custom error messages (tiếng Việt)
export const CONTRACT_ERRORS: Record<string, string> = {
  PriceZero:                   'Giá niêm yết phải lớn hơn 0 ETH.',
  NotOwner:                    'Bạn không phải chủ sở hữu NFT này.',
  NotApproved:                 'Chưa cấp phép cho sàn giao dịch. Hãy approve trước.',
  AlreadyListed:               'NFT này đã được niêm yết rồi.',
  NotListed:                   'NFT này chưa được niêm yết.',
  NotSeller:                   'Chỉ người niêm yết mới có thể thực hiện thao tác này.',
  WrongPayment:                'Số ETH thanh toán không khớp với giá niêm yết.',
  StaleListing:                'Thông tin niêm yết đã lỗi thời (chủ sở hữu đã thay đổi).',
  CannotBuyOwnItem:            'Bạn không thể mua NFT do chính mình niêm yết.',
  NoProceeds:                  'Không có khoản tiền nào để rút.',
  NoFees:                      'Không có phí sàn nào để rút.',
  FeeTooHigh:                  'Phí vượt quá giới hạn tối đa 10%.',
  TransferFailed:              'Chuyển ETH thất bại.',
  EnforcedPause:               'Sàn giao dịch đang tạm dừng. Vui lòng thử lại sau.',
  OwnableUnauthorizedAccount:  'Thao tác này chỉ dành cho quản trị viên.',
  ReentrancyGuardReentrantCall:'Phát hiện giao dịch trùng lặp. Từ chối.',
}

/** Parse error from ethers/contract */
export function parseContractError(err: unknown): string {
  const msg = (err as { message?: string; reason?: string })?.reason
    ?? (err as { message?: string })?.message
    ?? String(err)

  for (const [key, text] of Object.entries(CONTRACT_ERRORS)) {
    if (msg.includes(key)) return text
  }
  if (msg.toLowerCase().includes('reject') || msg.includes('4001'))
    return 'Bạn đã từ chối ký giao dịch.'
  if (msg.includes('insufficient funds'))
    return 'Số dư ETH không đủ để trả gas và giá trị giao dịch.'
  if (msg.includes('network changed'))
    return 'Mạng đã thay đổi. Vui lòng kết nối lại.'
  return msg.length > 160 ? msg.slice(0, 160) + '…' : msg
}
