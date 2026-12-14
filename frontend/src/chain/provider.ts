import { BrowserProvider, JsonRpcProvider } from 'ethers'
import { getCurrentLang } from '../i18n/store'
import { ACTIVE_NETWORK } from './networks'

export interface EthProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  on: (event: string, cb: (...args: unknown[]) => void) => void
  removeListener: (event: string, cb: (...args: unknown[]) => void) => void
}

let sharedReadProvider: JsonRpcProvider | null = null

/**
 * Trả về một thể hiện JsonRpcProvider dùng chung duy nhất cho luồng đọc.
 */
export function getReadProvider(): JsonRpcProvider {
  if (!sharedReadProvider) {
    sharedReadProvider = new JsonRpcProvider(
      ACTIVE_NETWORK.rpcUrl,
      ACTIVE_NETWORK.chainId,
      { staticNetwork: true },
    )
  }
  return sharedReadProvider
}

export function getInjectedEthereum(): EthProvider | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as Window & { ethereum?: EthProvider }).ethereum
}

/**
 * Tạo BrowserProvider từ ví trình duyệt (MetaMask) cho luồng ghi.
 */
export function getBrowserProvider(): BrowserProvider {
  const eth = getInjectedEthereum()
  if (!eth) {
    throw new Error(
      getCurrentLang() === 'en'
        ? 'MetaMask wallet was not detected in this browser.'
        : 'Chưa phát hiện ví MetaMask trong trình duyệt.',
    )
  }
  return new BrowserProvider(eth)
}
