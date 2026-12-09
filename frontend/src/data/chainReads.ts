import {
  getMyNftAddress,
  getReadMarketContract,
  getReadNftContract,
} from '../chain/contracts'
import { decodeError } from '../chain/errors'
import { getReadProvider } from '../chain/provider'

export interface OnChainTokenState {
  owner: string
  tokenURI: string
  listing: { seller: string; priceWei: bigint } | null
}

export interface OnChainMarketState {
  feeBps: number
  accumulatedFeesWei: bigint
  paused: boolean
  owner: string
}

export async function readTokenOnChain(tokenId: number): Promise<OnChainTokenState | null> {
  const nft = getReadNftContract()
  const market = getReadMarketContract()
  const myNftAddr = getMyNftAddress()

  let owner: string
  try {
    owner = (await nft.ownerOf(tokenId)) as string
  } catch (err) {
    if (decodeError(err).errorName === 'ERC721NonexistentToken') {
      return null
    }
    throw err
  }

  const [tokenURI, rawListing] = await Promise.all([
    nft.tokenURI(tokenId) as Promise<string>,
    market.listings(myNftAddr, tokenId) as Promise<{ seller: string; price: bigint }>,
  ])

  return {
    owner,
    tokenURI,
    listing:
      rawListing.price === 0n
        ? null
        : { seller: rawListing.seller, priceWei: rawListing.price },
  }
}

export async function readMarketStateOnChain(): Promise<OnChainMarketState> {
  const market = getReadMarketContract()
  const [feeBpsRaw, accumulatedFeesWei, paused, owner] = await Promise.all([
    market.feeBps() as Promise<bigint>,
    market.accumulatedFees() as Promise<bigint>,
    market.paused() as Promise<boolean>,
    market.owner() as Promise<string>,
  ])
  return {
    feeBps: Number(feeBpsRaw),
    accumulatedFeesWei,
    paused,
    owner,
  }
}

export async function readProceedsOnChain(address: string): Promise<bigint> {
  const market = getReadMarketContract()
  return (await market.proceeds(address)) as bigint
}

export async function readHeadBlock(): Promise<number> {
  return getReadProvider().getBlockNumber()
}
