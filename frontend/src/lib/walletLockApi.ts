import { apiGet } from './http'

export const WALLET_LOCKED_TX_MESSAGE =
  'Ví này đang bị quản trị viên Atelier khóa nên không đúc, niêm yết hay mua NFT được trên website.'

export const WALLET_LOCKED_ACTION_NOTE =
  'Ví của bạn đang bị quản trị viên Atelier khóa nên không thực hiện được thao tác này trên website.'

export const SUSPENDED_LABEL = 'Tạm ngừng bán'

export const SUSPENDED_NOTE =
  'Người bán đang bị quản trị viên Atelier khóa nên tác phẩm này tạm ngừng bán trên website.'

export interface WalletStatus {
  locked: boolean
  kycVerified: boolean
  kycRequired: boolean
}

/** Hỏi máy chủ trạng thái khóa ví và xác minh KYC. Lỗi mạng thì ném lỗi, nơi gọi tự xử lý. */
export async function fetchWalletStatus(address: string): Promise<WalletStatus> {
  const res = await apiGet<{
    address: string
    locked?: boolean
    kycVerified?: boolean
    kycRequired?: boolean
  }>(`/api/owners/${encodeURIComponent(address.toLowerCase())}/status`)
  return {
    locked: res.locked === true,
    kycVerified: res.kycVerified === true,
    kycRequired: res.kycRequired === true,
  }
}
