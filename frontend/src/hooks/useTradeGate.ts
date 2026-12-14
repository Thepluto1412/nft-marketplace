import { useWallet } from '../context/WalletContext'
import { useI18n } from '../i18n'

export interface TradeGate {
  blocked: boolean
  reason: 'locked' | 'kyc' | null
  note: string | null
}

export function useTradeGate(): TradeGate {
  const { t } = useI18n()
  const { walletLocked, walletKycVerified, kycRequired } = useWallet()

  if (walletLocked) {
    return {
      blocked: true,
      reason: 'locked',
      note: t('common.walletLockedActionNote'),
    }
  }

  if (kycRequired && walletKycVerified === false) {
    return {
      blocked: true,
      reason: 'kyc',
      note: t('common.kycActionNote'),
    }
  }

  return {
    blocked: false,
    reason: null,
    note: null,
  }
}
