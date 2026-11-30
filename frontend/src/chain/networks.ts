export type NetworkKey = 'sepolia' | 'localhost'

export interface NetworkConfig {
  key: NetworkKey
  chainId: number
  name: string
  rpcUrl: string
  deployBlock: number
  myNftAddress: string
  marketAddress: string
  explorer: string | null
}

const env = import.meta.env ?? {}

const readRpcOverride =
  (env.VITE_READ_RPC_URL as string | undefined)?.trim() ||
  (env.VITE_PUBLIC_RPC as string | undefined)?.trim()

export const NETWORKS: Record<NetworkKey, NetworkConfig> = {
  sepolia: {
    key: 'sepolia',
    chainId: 11155111,
    name: 'Sepolia',
    rpcUrl: readRpcOverride || 'https://ethereum-sepolia-rpc.publicnode.com',
    deployBlock: 12162692,
    myNftAddress:
      (env.VITE_SEPOLIA_MYNFT as string | undefined)?.trim() ||
      '0x2062f74F44642FF8C363cCcF502472B9B6a64EB2',
    marketAddress:
      (env.VITE_SEPOLIA_MARKET as string | undefined)?.trim() ||
      '0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e',
    explorer: 'https://sepolia.etherscan.io',
  },
  localhost: {
    key: 'localhost',
    chainId: 31337,
    name: 'Hardhat Local',
    rpcUrl: readRpcOverride || 'http://127.0.0.1:8545',
    deployBlock: 0,
    myNftAddress: (env.VITE_LOCAL_MYNFT as string | undefined)?.trim() || '',
    marketAddress: (env.VITE_LOCAL_MARKET as string | undefined)?.trim() || '',
    explorer: null,
  },
}

const rawNetwork = ((env.VITE_NETWORK as string | undefined) || 'sepolia').toLowerCase()
export const ACTIVE_NETWORK_KEY: NetworkKey =
  rawNetwork === 'localhost' ? 'localhost' : 'sepolia'

export const ACTIVE_NETWORK: NetworkConfig = NETWORKS[ACTIVE_NETWORK_KEY]

export function txLink(hash: string): string | null {
  if (!ACTIVE_NETWORK.explorer || !hash) return null
  return `${ACTIVE_NETWORK.explorer}/tx/${hash}`
}

export function addrLink(addr: string): string | null {
  if (!ACTIVE_NETWORK.explorer || !addr) return null
  return `${ACTIVE_NETWORK.explorer}/address/${addr}`
}
