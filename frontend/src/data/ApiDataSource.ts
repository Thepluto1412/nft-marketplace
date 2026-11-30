import { getMarketAddress } from '../chain/contracts'
import { getReadNftContract } from '../chain/contracts'
import type { DataSource } from './DataSource'
import type {
  ActivityEvent,
  ActivityQuery,
  AdminEvent,
  Listing,
  ListingPage,
  ListingQuery,
  MarketStats,
  NftItem,
} from './types'

interface ApiListingDto {
  seller: string
  priceWei: string
  status: Listing['status']
  listedAtBlock: number
  txHash: string
}

interface ApiNftItemDto {
  tokenId: number
  lot: string
  owner: string
  tokenURI: string
  meta: NftItem['meta']
  metaError?: string
  listing: ApiListingDto | null
  lastSale?: { priceWei: string; block: number }
}

interface ApiActivityDto {
  type: ActivityEvent['type']
  tokenId: number
  from?: string
  to?: string
  priceWei?: string
  txHash: string
  block: number
  timestamp?: number
  logIndex: number
}

interface ApiMarketStatsDto {
  activeListings: number
  floorWei: string | null
  volumeWei: string
  salesCount: number
  totalMinted: number
  feeBps: number
  accumulatedFeesWei: string
  paused: boolean
  owner: string
  syncedToBlock: number
}

interface ApiAdminEventDto {
  name: AdminEvent['name']
  blockNumber: number
  txHash: string
  logIndex: number
  timestamp?: number
  newFeeBps?: number
  to?: string
  amountWei?: string
  account?: string
}

function mapNftItem(dto: ApiNftItemDto): NftItem {
  return {
    tokenId: dto.tokenId,
    lot: dto.lot,
    owner: dto.owner,
    tokenURI: dto.tokenURI,
    meta: dto.meta,
    metaError: dto.metaError,
    listing: dto.listing
      ? {
          seller: dto.listing.seller,
          priceWei: BigInt(dto.listing.priceWei),
          status: dto.listing.status,
          listedAtBlock: dto.listing.listedAtBlock,
          txHash: dto.listing.txHash,
        }
      : null,
    lastSale: dto.lastSale
      ? { priceWei: BigInt(dto.lastSale.priceWei), block: dto.lastSale.block }
      : undefined,
  }
}

function mapActivity(dto: ApiActivityDto): ActivityEvent {
  return {
    type: dto.type,
    tokenId: dto.tokenId,
    from: dto.from,
    to: dto.to,
    priceWei: dto.priceWei !== undefined ? BigInt(dto.priceWei) : undefined,
    txHash: dto.txHash,
    block: dto.block,
    timestamp: dto.timestamp,
    logIndex: dto.logIndex,
  }
}

export class ApiDataSource implements DataSource {
  private readonly baseUrl: string
  private subscribers = new Set<() => void>()

  constructor(baseUrl?: string) {
    const envBase =
      (import.meta.env && (import.meta.env.VITE_API_BASE_URL as string | undefined)) || ''
    this.baseUrl = (baseUrl ?? envBase).replace(/\/$/, '')
  }

  private async requestJson<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      throw new Error(`API lỗi ${res.status}: ${path}`)
    }
    return (await res.json()) as T
  }

  async getListings(query: ListingQuery = {}): Promise<ListingPage> {
    const params = new URLSearchParams()
    if (query.q) params.set('q', query.q)
    if (query.minWei !== undefined) params.set('minPrice', query.minWei.toString())
    if (query.maxWei !== undefined) params.set('maxPrice', query.maxWei.toString())
    if (query.status) params.set('status', query.status)
    if (query.seller) params.set('seller', query.seller)
    if (query.owner) params.set('owner', query.owner)
    if (query.sort) params.set('sort', query.sort)
    if (query.page !== undefined) params.set('page', String(query.page))
    if (query.limit !== undefined) params.set('limit', String(query.limit))

    const qs = params.toString()
    const res = await this.requestJson<{
      items: ApiNftItemDto[]
      total: number
      page: number
      limit: number
      syncedToBlock: number
    }>(`/api/listings${qs ? `?${qs}` : ''}`)

    return {
      items: res.items.map(mapNftItem),
      total: res.total,
      page: res.page,
      limit: res.limit,
      syncedToBlock: res.syncedToBlock,
    }
  }

  async getNft(tokenId: number): Promise<NftItem | null> {
    const res = await fetch(`${this.baseUrl}/api/nfts/${tokenId}`, {
      headers: { Accept: 'application/json' },
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`API lỗi ${res.status}: /api/nfts/${tokenId}`)
    }
    return mapNftItem((await res.json()) as ApiNftItemDto)
  }

  async getNftsByOwner(owner: string): Promise<NftItem[]> {
    const res = await this.requestJson<ApiNftItemDto[]>(
      `/api/nfts?owner=${encodeURIComponent(owner)}`,
    )
    return res.map(mapNftItem)
  }

  async getNftHistory(tokenId: number): Promise<ActivityEvent[]> {
    const res = await this.requestJson<ApiActivityDto[]>(`/api/nfts/${tokenId}/history`)
    return res.map(mapActivity)
  }

  async getActivity(query: ActivityQuery = {}): Promise<ActivityEvent[]> {
    const params = new URLSearchParams()
    if (query.type) params.set('type', query.type)
    if (query.limit !== undefined) params.set('limit', String(query.limit))
    if (query.beforeBlock !== undefined) params.set('before', String(query.beforeBlock))
    const qs = params.toString()
    const res = await this.requestJson<ApiActivityDto[]>(`/api/activity${qs ? `?${qs}` : ''}`)
    return res.map(mapActivity)
  }

  async getStats(): Promise<MarketStats> {
    const dto = await this.requestJson<ApiMarketStatsDto>('/api/stats')
    return {
      activeListings: dto.activeListings,
      floorWei: dto.floorWei !== null ? BigInt(dto.floorWei) : null,
      volumeWei: BigInt(dto.volumeWei),
      salesCount: dto.salesCount,
      totalMinted: dto.totalMinted,
      feeBps: dto.feeBps,
      accumulatedFeesWei: BigInt(dto.accumulatedFeesWei),
      paused: dto.paused,
      owner: dto.owner,
      syncedToBlock: dto.syncedToBlock,
    }
  }

  async getProceeds(address: string): Promise<bigint> {
    const dto = await this.requestJson<{ proceedsWei: string }>(
      `/api/proceeds?address=${encodeURIComponent(address)}`,
    )
    return BigInt(dto.proceedsWei)
  }

  async getAdminEvents(limit = 20): Promise<AdminEvent[]> {
    const list = await this.requestJson<ApiAdminEventDto[]>(
      `/api/admin/events?limit=${limit}`,
    )
    return list.map((e) => ({
      name: e.name,
      blockNumber: e.blockNumber,
      txHash: e.txHash,
      logIndex: e.logIndex,
      timestamp: e.timestamp,
      newFeeBps: e.newFeeBps,
      to: e.to,
      amountWei: e.amountWei !== undefined ? BigInt(e.amountWei) : undefined,
      account: e.account,
    }))
  }

  async isApprovedForMarket(tokenId: number, owner: string): Promise<boolean> {
    const nft = getReadNftContract()
    const marketAddr = getMarketAddress()
    const [approvedAddr, approvedForAll] = await Promise.all([
      nft.getApproved(tokenId) as Promise<string>,
      nft.isApprovedForAll(owner, marketAddr) as Promise<boolean>,
    ])
    return approvedAddr.toLowerCase() === marketAddr.toLowerCase() || approvedForAll
  }

  async refresh(): Promise<void> {
    for (const cb of this.subscribers) cb()
  }

  async invalidateToken(): Promise<void> {
    for (const cb of this.subscribers) cb()
  }

  onSyncProgress(): () => void {
    return () => {}
  }

  subscribe(cb: () => void): () => void {
    this.subscribers.add(cb)
    return () => {
      this.subscribers.delete(cb)
    }
  }
}
