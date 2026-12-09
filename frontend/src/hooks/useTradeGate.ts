import { useWallet } from '../context/WalletContext'
import { WALLET_LOCKED_ACTION_NOTE } from '../lib/walletLockApi'
import { KYC_ACTION_NOTE } from '../lib/kycApi'

export interface TradeGate {
  blocked: boolean
  reason: 'locked' | 'kyc' | null
  note: string | null
}

export function useTradeGate(): TradeGate {
  const { walletLocked, walletKycVerified, kycRequired } = useWallet()

  if (walletLocked) {
    return {
      blocked: true,
      reason: 'locked',
      note: WALLET_LOCKED_ACTION_NOTE,
    }
  }

  if (kycRequired && walletKycVerified === false) {
    return {
      blocked: true,
      reason: 'kyc',
      note: KYC_ACTION_NOTE,
    }
  }

  return {
    blocked: false,
    reason: null,
    note: null,
  }
}
