import { marketInterface, nftInterface } from './contracts'
import { ACTIVE_NETWORK } from './networks'

export interface DecodedError {
  message: string
  errorName?: string
  isRejected: boolean
  detail?: string
}

const ERROR_MESSAGES: Record<string, string> = {
  PriceZero: 'Giá phải lớn hơn 0.',
  NotOwner: 'Bạn không sở hữu NFT này.',
  NotApproved: 'Sàn chưa được cho phép chuyển NFT này. Hãy thực hiện bước Cho phép trước.',
  AlreadyListed: 'NFT này đã được bạn niêm yết. Muốn đổi giá, hãy hủy rồi niêm yết lại.',
  NotListed: 'NFT này hiện không được niêm yết.',
  NotSeller: 'Chỉ người niêm yết mới hủy được.',
  WrongPayment: 'Số ETH gửi không khớp giá niêm yết (giá có thể vừa thay đổi).',
  StaleListing: 'Niêm yết không còn hợp lệ: NFT đã rời ví người bán.',
  CannotBuyOwnItem: 'Bạn không thể mua NFT của chính mình.',
  NoProceeds: 'Bạn chưa có tiền bán để rút.',
  NoFees: 'Chưa có phí sàn để rút.',
  FeeTooHigh: 'Phí tối đa là 1000 bps (10%).',
  TransferFailed: 'Chuyển ETH thất bại.',
  EnforcedPause: 'Sàn đang tạm dừng.',
  OwnableUnauthorizedAccount: 'Chỉ chủ sàn được thực hiện.',
  ERC721InsufficientApproval: 'Người bán đã thu hồi quyền của sàn, không thể mua.',
  ERC721NonexistentToken: 'NFT này chưa được mint hoặc không tồn tại.',
  ReentrancyGuardReentrantCall: 'Giao dịch bị chặn do gọi lặp.',
}

function extractRevertData(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null
  const e = err as Record<string, unknown>

  const candidates = [
    e.data,
    (e.error as Record<string, unknown> | undefined)?.data,
    ((e.info as Record<string, unknown> | undefined)?.error as Record<string, unknown> | undefined)?.data,
    (e.cause as Record<string, unknown> | undefined)?.data,
  ]

  for (const item of candidates) {
    if (typeof item === 'string' && item.startsWith('0x') && item.length >= 10) {
      return item
    }
  }
  return null
}

function extractCode(err: unknown): string | number | undefined {
  if (!err || typeof err !== 'object') return undefined
  const e = err as Record<string, unknown>
  if (typeof e.code === 'string' || typeof e.code === 'number') return e.code
  const infoErr = (e.info as Record<string, unknown> | undefined)?.error as
    | Record<string, unknown>
    | undefined
  if (infoErr && (typeof infoErr.code === 'string' || typeof infoErr.code === 'number')) {
    return infoErr.code
  }
  return undefined
}

function extractRawMessage(err: unknown): string {
  if (typeof err === 'string') return err
  if (err && typeof err === 'object') {
    const e = err as { shortMessage?: string; reason?: string; message?: string }
    return e.shortMessage || e.reason || e.message || String(err)
  }
  return String(err)
}

function parseCustomErrorName(err: unknown): string | undefined {
  const data = extractRevertData(err)
  if (data) {
    for (const iface of [marketInterface, nftInterface]) {
      try {
        const parsed = iface.parseError(data)
        if (parsed?.name) return parsed.name
      } catch {
        // Bỏ qua nếu selector không khớp interface này
      }
    }
  }

  if (err && typeof err === 'object') {
    const revert = (err as { revert?: { name?: string } }).revert
    if (revert?.name) return revert.name
  }

  return undefined
}

/**
 * Giải mã lỗi contract / ethers / ví sang thông báo tiếng Việt theo §7.2.
 */
export function decodeError(err: unknown): DecodedError {
  const code = extractCode(err)
  const rawMessage = extractRawMessage(err)
  const lowerMsg = rawMessage.toLowerCase()

  // 1. Người dùng từ chối ký (ACTION_REJECTED / 4001)
  if (code === 'ACTION_REJECTED' || code === 4001) {
    return {
      message: 'Bạn đã hủy ký giao dịch.',
      errorName: 'ACTION_REJECTED',
      isRejected: true,
    }
  }

  // 2. Giải mã custom error bằng Interface.parseError trên cả hai ABI
  const errorName = parseCustomErrorName(err)
  if (errorName && ERROR_MESSAGES[errorName]) {
    return {
      message: ERROR_MESSAGES[errorName],
      errorName,
      isRejected: false,
      detail: rawMessage,
    }
  }

  // 3. Không đủ số dư ETH
  if (code === 'INSUFFICIENT_FUNDS' || lowerMsg.includes('insufficient funds')) {
    return {
      message: 'Số dư không đủ trả giá + phí gas.',
      errorName: 'INSUFFICIENT_FUNDS',
      isRejected: false,
      detail: rawMessage,
    }
  }

  // 4. Sai mạng / đổi mạng giữa chừng
  if (
    code === 'NETWORK_ERROR' ||
    lowerMsg.includes('network changed') ||
    lowerMsg.includes('underlying network changed')
  ) {
    return {
      message: `Ví đang ở mạng khác. Hãy chuyển sang ${ACTIVE_NETWORK.name}.`,
      errorName: 'WRONG_NETWORK',
      isRejected: false,
      detail: rawMessage,
    }
  }

  return {
    message: 'Giao dịch thất bại',
    errorName,
    isRejected: false,
    detail: rawMessage.length > 220 ? `${rawMessage.slice(0, 220)}…` : rawMessage,
  }
}

export function decodeErrorText(err: unknown): string {
  const decoded = decodeError(err)
  return decoded.detail && decoded.message === 'Giao dịch thất bại'
    ? `${decoded.message}: ${decoded.detail}`
    : decoded.message
}
