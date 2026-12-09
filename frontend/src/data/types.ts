export type ListingStatus = 'active' | 'stale' | 'unapproved' | 'suspended' | 'unverified'

export interface Listing {
  seller: string
  priceWei: bigint
  status: ListingStatus
  listedAtBlock: number
  txHash: string
}

export interface NftMetadata {
  name: string
  description?: string
  image?: string
  attributes?: { trait_type: string; value: string | number }[]
}

export interface NftItem {
  tokenId: number
  lot: string
  owner: string
  tokenURI: string
  meta: NftMetadata | null
  metaError?: string
  listing: Listing | null
  lastSale?: { priceWei: bigint; block: number }
  hidden?: { reason: string; hiddenAt: string }
}

export type ActivityType = 'mint' | 'list' | 'cancel' | 'sale' | 'transfer'

export interface ActivityEvent {
  type: ActivityType
  tokenId: number
  from?: string
  to?: string
  priceWei?: bigint
  txHash: string
  block: number
  timestamp?: number
  logIndex: number
}

export interface AdminEvent {
  name: 'FeeUpdated' | 'FeesWithdrawn' | 'Paused' | 'Unpaused'
  blockNumber: number
  txHash: string
  logIndex: number
  timestamp?: number
  newFeeBps?: number
  to?: string
  amountWei?: bigint
  account?: string
}

export interface MarketStats {
  activeListings: number
  floorWei: bigint | null
  volumeWei: bigint
  salesCount: number
  totalMinted: number
  feeBps: number
  accumulatedFeesWei: bigint
  paused: boolean
  owner: string
  syncedToBlock: number
}

export interface ListingQuery {
  q?: string
  minWei?: bigint
  maxWei?: bigint
  status?: 'active' | 'all' | 'invalid'
  seller?: string
  owner?: string
  sort?: 'price_asc' | 'price_desc' | 'recent' | 'lot'
  page?: number
  limit?: number
}

export interface ListingPage {
  items: NftItem[]
  total: number
  page: number
  limit: number
  syncedToBlock: number
}

export interface ActivityQuery {
  type?: ActivityType
  limit?: number
  beforeBlock?: number
}

export interface SyncProgress {
  fromBlock: number
  toBlock: number
  currentBlock: number
  percent: number
}
