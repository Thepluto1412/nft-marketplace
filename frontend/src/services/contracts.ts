import { Contract, JsonRpcProvider, BrowserProvider, formatEther, type InterfaceAbi } from 'ethers'
import { MYNFT_ADDRESS, MARKET_ADDRESS, PUBLIC_RPC, ipfsUrl } from '../config'
import NFT_ABI_RAW from '../abi/MyNFT.json'
import MKT_ABI_RAW from '../abi/Marketplace.json'

const NFT_ABI = NFT_ABI_RAW as InterfaceAbi
const MKT_ABI = MKT_ABI_RAW as InterfaceAbi

export interface NftListing {
  tokenId:  number
  owner:    string
  seller:   string | null    // null = not listed
  price:    bigint           // 0 = not listed
  priceEth: string
  uri:      string
  metadata: NftMetadata | null
  isListed: boolean
}

export interface NftMetadata {
  name?:        string
  description?: string
  image?:       string
  attributes?:  { trait_type: string; value: string | number }[]
}

type AnyProvider = JsonRpcProvider | BrowserProvider

function getProvider(signerOrProvider?: unknown): AnyProvider {
  if (
    signerOrProvider &&
    typeof signerOrProvider === 'object' &&
    'provider' in signerOrProvider &&
    (signerOrProvider as { provider: unknown }).provider instanceof BrowserProvider
  ) {
    return (signerOrProvider as { provider: BrowserProvider }).provider
  }
  return new JsonRpcProvider(PUBLIC_RPC)
}

export function nftContract(signerOrProvider?: unknown): Contract {
  const provider = getProvider(signerOrProvider)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Contract(MYNFT_ADDRESS, NFT_ABI, (signerOrProvider as any) ?? provider)
}

export function mktContract(signerOrProvider?: unknown): Contract {
  const provider = getProvider(signerOrProvider)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Contract(MARKET_ADDRESS, MKT_ABI, (signerOrProvider as any) ?? provider)
}

/** Fetch metadata from IPFS / HTTP URI, returns null on failure */
async function fetchMetadata(uri: string): Promise<NftMetadata | null> {
  if (!uri || uri === 'ipfs://REPLACE_WITH_YOUR_CID') return null
  try {
    const url = ipfsUrl(uri)
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    return await res.json() as NftMetadata
  } catch {
    return null
  }
}

/** Scan tokens 0..maxTokenId, return all info. Stops on first ownerOf revert. */
export async function fetchAllListings(
  _signer?: unknown,
  maxScan = 100,
): Promise<NftListing[]> {
  const nft = nftContract()
  const mkt = mktContract()
  const results: NftListing[] = []

  for (let id = 0; id < maxScan; id++) {
    try {
      const owner = await nft.ownerOf(id) as string
      const uri   = await nft.tokenURI(id) as string

      const listing = await mkt.listings(MYNFT_ADDRESS, id) as { seller: string; price: bigint }
      const price   = listing.price ?? 0n
      const seller  = price > 0n ? listing.seller : null

      const metadata = await fetchMetadata(uri)

      results.push({
        tokenId:  id,
        owner,
        seller,
        price,
        priceEth: price > 0n ? formatEther(price) : '0',
        uri,
        metadata,
        isListed: price > 0n,
      })
    } catch {
      // ownerOf reverted → no more tokens minted
      break
    }
  }
  return results
}

/** Fetch a single token */
export async function fetchToken(tokenId: number, _signer?: unknown): Promise<NftListing | null> {
  const nft = nftContract()
  const mkt = mktContract()
  try {
    const owner   = await nft.ownerOf(tokenId) as string
    const uri     = await nft.tokenURI(tokenId) as string
    const listing = await mkt.listings(MYNFT_ADDRESS, tokenId) as { seller: string; price: bigint }
    const price   = listing.price ?? 0n
    const seller  = price > 0n ? listing.seller : null
    const metadata = await fetchMetadata(uri)
    return {
      tokenId,
      owner,
      seller,
      price,
      priceEth: price > 0n ? formatEther(price) : '0',
      uri,
      metadata,
      isListed: price > 0n,
    }
  } catch {
    return null
  }
}

export { formatEther }
