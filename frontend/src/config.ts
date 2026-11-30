import { ACTIVE_NETWORK, addrLink as networkAddrLink, txLink as networkTxLink } from './chain/networks'
import { decodeErrorText } from './chain/errors'
import { formatLot, ipfsUrl, shortAddr } from './lib/format'

export const CHAIN_ID = ACTIVE_NETWORK.chainId
export const CHAIN_NAME = ACTIVE_NETWORK.name
export const EXPLORER = ACTIVE_NETWORK.explorer ?? ''

export const MYNFT_ADDRESS = ACTIVE_NETWORK.myNftAddress
export const MARKET_ADDRESS = ACTIVE_NETWORK.marketAddress
export const DEPLOY_BLOCK = ACTIVE_NETWORK.deployBlock
export const PUBLIC_RPC = ACTIVE_NETWORK.rpcUrl

export { formatLot, ipfsUrl, shortAddr }

export const txLink = (hash: string): string | undefined => networkTxLink(hash) ?? undefined
export const addrLink = (addr: string): string | undefined => networkAddrLink(addr) ?? undefined

export const parseContractError = decodeErrorText
