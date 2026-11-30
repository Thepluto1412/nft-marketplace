import { Contract, Interface, type InterfaceAbi, type Signer } from 'ethers'
import NFT_ABI_RAW from '../abi/MyNFT.json'
import MKT_ABI_RAW from '../abi/Marketplace.json'
import { ACTIVE_NETWORK } from './networks'
import { getReadProvider } from './provider'

export const NFT_ABI = NFT_ABI_RAW as InterfaceAbi
export const MARKET_ABI = MKT_ABI_RAW as InterfaceAbi

export const nftInterface = new Interface(NFT_ABI)
export const marketInterface = new Interface(MARKET_ABI)

function requireAddress(addr: string, envKey: string): string {
  if (!addr) {
    throw new Error(
      `Thiếu địa chỉ hợp đồng cho mạng ${ACTIVE_NETWORK.name}. Vui lòng cấu hình ${envKey}.`,
    )
  }
  return addr
}

export function getMyNftAddress(): string {
  return requireAddress(ACTIVE_NETWORK.myNftAddress, 'VITE_SEPOLIA_MYNFT')
}

export function getMarketAddress(): string {
  return requireAddress(ACTIVE_NETWORK.marketAddress, 'VITE_SEPOLIA_MARKET')
}

export function getReadNftContract(): Contract {
  return new Contract(getMyNftAddress(), NFT_ABI, getReadProvider())
}

export function getReadMarketContract(): Contract {
  return new Contract(getMarketAddress(), MARKET_ABI, getReadProvider())
}

export function getWriteNftContract(signer: Signer): Contract {
  return new Contract(getMyNftAddress(), NFT_ABI, signer)
}

export function getWriteMarketContract(signer: Signer): Contract {
  return new Contract(getMarketAddress(), MARKET_ABI, signer)
}
