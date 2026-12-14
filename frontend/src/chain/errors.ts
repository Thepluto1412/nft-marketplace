import { marketInterface, nftInterface } from './contracts'
import { ACTIVE_NETWORK } from './networks'
import { getCurrentLang, translateFor, type I18nKey, type Lang } from '../i18n'

export interface DecodedError {
  message: string
  errorName?: string
  isRejected: boolean
  detail?: string
}

const CONTRACT_ERROR_KEYS: Record<string, I18nKey> = {
  PriceZero: 'errors.CHAIN_PriceZero',
  NotOwner: 'errors.CHAIN_NotOwner',
  NotApproved: 'errors.CHAIN_NotApproved',
  AlreadyListed: 'errors.CHAIN_AlreadyListed',
  NotListed: 'errors.CHAIN_NotListed',
  NotSeller: 'errors.CHAIN_NotSeller',
  WrongPayment: 'errors.CHAIN_WrongPayment',
  StaleListing: 'errors.CHAIN_StaleListing',
  CannotBuyOwnItem: 'errors.CHAIN_CannotBuyOwnItem',
  NoProceeds: 'errors.CHAIN_NoProceeds',
  NoFees: 'errors.CHAIN_NoFees',
  FeeTooHigh: 'errors.CHAIN_FeeTooHigh',
  TransferFailed: 'errors.CHAIN_TransferFailed',
  EnforcedPause: 'errors.CHAIN_EnforcedPause',
  OwnableUnauthorizedAccount: 'errors.CHAIN_OwnableUnauthorizedAccount',
  ERC721InsufficientApproval: 'errors.CHAIN_ERC721InsufficientApproval',
  ERC721NonexistentToken: 'errors.CHAIN_ERC721NonexistentToken',
  ReentrancyGuardReentrantCall: 'errors.CHAIN_ReentrancyGuardReentrantCall',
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
 * Giải mã lỗi contract / ethers / ví sang thông báo theo ngôn ngữ hiện tại.
 */
export function decodeError(err: unknown, lang?: Lang): DecodedError {
  const activeLang = lang ?? getCurrentLang()
  const code = extractCode(err)
  const rawMessage = extractRawMessage(err)
  const lowerMsg = rawMessage.toLowerCase()

  // 1. Người dùng từ chối ký (ACTION_REJECTED / 4001)
  if (code === 'ACTION_REJECTED' || code === 4001) {
    return {
      message: translateFor(activeLang, 'errors.CHAIN_ACTION_REJECTED'),
      errorName: 'ACTION_REJECTED',
      isRejected: true,
    }
  }

  // 2. Giải mã custom error bằng Interface.parseError trên cả hai ABI
  const errorName = parseCustomErrorName(err)
  if (errorName && CONTRACT_ERROR_KEYS[errorName]) {
    return {
      message: translateFor(activeLang, CONTRACT_ERROR_KEYS[errorName]),
      errorName,
      isRejected: false,
      detail: rawMessage,
    }
  }

  // 3. Không đủ số dư ETH
  if (code === 'INSUFFICIENT_FUNDS' || lowerMsg.includes('insufficient funds')) {
    return {
      message: translateFor(activeLang, 'errors.CHAIN_INSUFFICIENT_FUNDS'),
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
      message: translateFor(activeLang, 'errors.CHAIN_WRONG_NETWORK', {
        network: ACTIVE_NETWORK.name,
      }),
      errorName: 'WRONG_NETWORK',
      isRejected: false,
      detail: rawMessage,
    }
  }

  return {
    message: translateFor(activeLang, 'errors.CHAIN_TX_FAILED'),
    errorName,
    isRejected: false,
    detail: rawMessage.length > 220 ? `${rawMessage.slice(0, 220)}…` : rawMessage,
  }
}

export function decodeErrorText(err: unknown, lang?: Lang): string {
  const activeLang = lang ?? getCurrentLang()
  const decoded = decodeError(err, activeLang)
  const genericMsg = translateFor(activeLang, 'errors.CHAIN_TX_FAILED')
  return decoded.detail && decoded.message === genericMsg
    ? `${decoded.message}: ${decoded.detail}`
    : decoded.message
}
