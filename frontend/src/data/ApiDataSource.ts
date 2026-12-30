import { ZeroAddress, getAddress } from 'ethers'
import { getMarketAddress, getReadNftContract } from '../chain/contracts'
import { getCurrentLang } from '../i18n/store'
import { formatLot } from '../lib/format'
import { ApiRequestError, emitSecurityBlock } from '../lib/http'
import { loadRuntimeConfig } from '../lib/runtimeConfig'
import {
  readHeadBlock,
  readMarketStateOnChain,
  readProceedsOnChain,
  readTokenOnChain,
  type OnChainTokenState,
} from './chainReads'
import { decodeOnChainMetadata } from './metadata'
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

const CACHE_TTL_MS = 2000
const DIRTY_TTL_MS = 120_000
const HEALTH_POLL_MS = 5000
const FALLBACK_POLL_MS = 15_000
const SSE_RETRY_MS = 60_000
const LIVE_DEBOUNCE_MS = 300
const MAX_CHAIN_CONCURRENCY = 6
const MAX_LISTING_PAGES = 20
const MAX_ACTIVITY_PAGES = 10
const MAX_SSE_ERRORS = 3

export { ApiRequestError } from '../lib/http'

interface ApiListingDto {
  seller: string
  priceWei: string
  status: 'active' | 'stale' | 'suspended' | 'unverified'
  listedAtBlock: number
  txHash: string
}

interface ApiNftItemDto {
  tokenId: number
  lot: string
  owner: string | null
  tokenURI: string | null
  name?: string | null
  description?: string | null
  listing: ApiListingDto | null
  lastSale?: { priceWei: string; block: number }
  hidden?: { reason: string; hiddenAt: string }
}

interface ApiListingPageDto {
  items: ApiNftItemDto[]
  total: number
  page: number
  limit: number
  syncedToBlock: number | null
}

interface ApiActivityDto {
  type: ActivityEvent['type']
  tokenId: number
  from?: string | null
  to?: string | null
  priceWei?: string | null
  txHash: string
  block: number
  timestamp?: number | null
  logIndex: number
}

interface ApiMarketStatsDto {
  activeListings: number
  staleListings?: number
  floorWei: string | null
  volumeWei: string
  salesCount: number
  totalMinted: number
  feeBps: number | null
  accumulatedFeesWei: string | null
  paused: boolean | null
  owner: string | null
  syncedToBlock: number | null
}

interface ApiAdminEventDto {
  name: AdminEvent['name']
  blockNumber: number
  txHash: string
  logIndex: number
  timestamp?: number | null
  newFeeBps?: number
  to?: string | null
  amountWei?: string | null
  account?: string | null
}

interface ApiHealthDto {
  status: string
  lastSyncedBlock: number | null
}

interface DirtyMark {
  minBlock: number
  expiresAt: number
}

interface CacheEntry {
  at: number
  done: boolean
  promise: Promise<unknown>
}

function toChecksum(addr: string | null | undefined): string {
  if (!addr) return ''
  try {
    return getAddress(addr)
  } catch {
    return addr
  }
}

function mapNftItem(dto: ApiNftItemDto): NftItem {
  const listing = dto.listing
    ? {
        seller: toChecksum(dto.listing.seller),
        priceWei: BigInt(dto.listing.priceWei),
        status: dto.listing.status,
        listedAtBlock: dto.listing.listedAtBlock,
        txHash: dto.listing.txHash,
      }
    : null
  const lastSale = dto.lastSale
    ? { priceWei: BigInt(dto.lastSale.priceWei), block: dto.lastSale.block }
    : undefined

  if (dto.hidden) {
    return {
      tokenId: dto.tokenId,
      lot: dto.lot,
      owner: toChecksum(dto.owner),
      tokenURI: '',
      meta: null,
      listing,
      lastSale,
      hidden: dto.hidden,
    }
  }

  const tokenURI = dto.tokenURI ?? ''
  const { meta, metaError } = decodeOnChainMetadata(tokenURI)
  return {
    tokenId: dto.tokenId,
    lot: dto.lot,
    owner: toChecksum(dto.owner),
    tokenURI,
    meta,
    metaError,
    listing,
    lastSale,
  }
}

function mapActivity(dto: ApiActivityDto): ActivityEvent {
  const from =
    dto.type === 'mint' && !dto.from
      ? ZeroAddress
      : dto.from
        ? toChecksum(dto.from)
        : undefined

  return {
    type: dto.type,
    tokenId: dto.tokenId,
    from,
    to: dto.to ? toChecksum(dto.to) : undefined,
    priceWei: dto.priceWei != null ? BigInt(dto.priceWei) : undefined,
    txHash: dto.txHash,
    block: dto.block,
    timestamp: dto.timestamp ?? undefined,
    logIndex: dto.logIndex,
  }
}

function mapAdminEvent(dto: ApiAdminEventDto): AdminEvent {
  return {
    name: dto.name,
    blockNumber: dto.blockNumber,
    txHash: dto.txHash,
    logIndex: dto.logIndex,
    timestamp: dto.timestamp ?? undefined,
    newFeeBps: dto.newFeeBps,
    to: dto.to ? toChecksum(dto.to) : undefined,
    amountWei: dto.amountWei != null ? BigInt(dto.amountWei) : undefined,
    account: dto.account ? toChecksum(dto.account) : undefined,
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return []
  const results = new Array<R>(items.length)
  let nextIndex = 0

  async function worker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await fn(items[idx])
    }
  }

  const workerCount = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  return results
}

export class ApiDataSource implements DataSource {
  private readonly baseUrl: string
  private readonly cache = new Map<string, CacheEntry>()
  private readonly subscribers = new Set<() => void>()
  private readonly liveActivityListeners = new Set<(ev: ActivityEvent) => void>()

  private readonly dirtyTokens = new Map<number, DirtyMark>()
  private globalDirty: DirtyMark | null = null
  private syncedToBlock = 0

  private healthPollTimer: ReturnType<typeof setInterval> | null = null
  private healthPollInFlight = false

  private liveSessionId = 0
  private eventSource: EventSource | null = null
  private sseErrorCount = 0
  private liveNotifyTimer: ReturnType<typeof setTimeout> | null = null
  private fallbackPollTimer: ReturnType<typeof setInterval> | null = null
  private sseRetryTimer: ReturnType<typeof setTimeout> | null = null
  private fallbackPollInFlight = false
  private fallbackSignature: string | null = null

  constructor(baseUrl?: string) {
    const envBase =
      (import.meta.env && (import.meta.env.VITE_API_BASE_URL as string | undefined)) || ''
    this.baseUrl = (baseUrl ?? envBase).replace(/\/$/, '')
  }

  clearCache(): void {
    this.cache.clear()
  }

  reloadFromServer(): void {
    this.clearCache()
    this.notifySubscribers()
  }

  private notifySubscribers(): void {
    this.clearCache()
    for (const cb of this.subscribers) {
      cb()
    }
  }

  private async requestJson<T>(
    path: string,
    params?: Record<string, string | number | undefined>,
  ): Promise<T> {
    const qs = new URLSearchParams()
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') {
          qs.set(k, String(v))
        }
      }
    }
    const queryStr = qs.toString()
    const url = `${this.baseUrl}${path}${queryStr ? `?${queryStr}` : ''}`
    const cacheable = path !== '/api/health'

    if (cacheable) {
      const hit = this.cache.get(url)
      if (hit && (!hit.done || Date.now() - hit.at < CACHE_TTL_MS)) {
        return hit.promise as Promise<T>
      }
    }

    const entry: CacheEntry = {
      at: Date.now(),
      done: false,
      promise: Promise.resolve(),
    }

    const promise = (async () => {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
      if (!res.ok) {
        let message =
          getCurrentLang() === 'en' ? `API error ${res.status}` : `API lỗi ${res.status}`
        let code: string | undefined
        const rawRetry = res.headers.get('Retry-After')
        const retryAfterSec =
          rawRetry !== null && /^\d+$/.test(rawRetry.trim()) ? Number(rawRetry.trim()) : undefined
        try {
          const body = (await res.json()) as {
            error?: { code?: string; message?: string }
          }
          if (body?.error?.message) message = body.error.message
          if (body?.error?.code) code = body.error.code
        } catch {
          // Giữ thông báo mặc định nếu body không đọc được
        }
        if (code === 'IP_BLOCKED' || code === 'WAF_BLOCKED') {
          emitSecurityBlock({ code, message, retryAfterSec })
        }
        throw new ApiRequestError(res.status, message, code, undefined, retryAfterSec)
      }
      const data = (await res.json()) as T
      entry.done = true
      entry.at = Date.now()
      return data
    })().catch((err) => {
      if (cacheable && this.cache.get(url) === entry) {
        this.cache.delete(url)
      }
      throw err
    })

    entry.promise = promise
    if (cacheable) {
      this.cache.set(url, entry)
    }
    return promise
  }

  private noteSynced(block: number | null | undefined): boolean {
    if (typeof block !== 'number' || !Number.isFinite(block)) return false

    if (block > this.syncedToBlock) {
      this.syncedToBlock = block
      this.clearCache()
    }

    const now = Date.now()
    let removedAny = false

    for (const [tokenId, mark] of this.dirtyTokens) {
      if (mark.minBlock <= this.syncedToBlock || mark.expiresAt <= now) {
        this.dirtyTokens.delete(tokenId)
        removedAny = true
      }
    }

    if (
      this.globalDirty &&
      (this.globalDirty.minBlock <= this.syncedToBlock || this.globalDirty.expiresAt <= now)
    ) {
      this.globalDirty = null
      removedAny = true
    }

    if (this.dirtyTokens.size === 0 && !this.globalDirty) {
      this.stopHealthPoll()
    }

    if (removedAny) {
      this.notifySubscribers()
    }
    return removedAny
  }

  private isTokenDirty(tokenId: number): boolean {
    const mark = this.dirtyTokens.get(tokenId)
    if (!mark) return false
    const now = Date.now()
    if (mark.minBlock <= this.syncedToBlock || mark.expiresAt <= now) {
      this.dirtyTokens.delete(tokenId)
      if (this.dirtyTokens.size === 0 && !this.globalDirty) {
        this.stopHealthPoll()
      }
      return false
    }
    return true
  }

  private isGlobalDirtyActive(): boolean {
    if (!this.globalDirty) return false
    const now = Date.now()
    if (this.globalDirty.minBlock <= this.syncedToBlock || this.globalDirty.expiresAt <= now) {
      this.globalDirty = null
      if (this.dirtyTokens.size === 0) {
        this.stopHealthPoll()
      }
      return false
    }
    return true
  }

  private ensureHealthPoll(): void {
    if (this.healthPollTimer) return
    this.healthPollTimer = setInterval(() => {
      if (this.healthPollInFlight) return
      if (this.dirtyTokens.size === 0 && !this.globalDirty) {
        this.stopHealthPoll()
        return
      }
      this.healthPollInFlight = true
      void this.requestJson<ApiHealthDto>('/api/health')
        .then((health) => {
          this.noteSynced(health.lastSyncedBlock)
        })
        .catch(() => {
          // Bỏ qua lỗi mạng tạm thời, thử lại ở chu kỳ sau
        })
        .finally(() => {
          this.healthPollInFlight = false
        })
    }, HEALTH_POLL_MS)
  }

  private stopHealthPoll(): void {
    if (this.healthPollTimer) {
      clearInterval(this.healthPollTimer)
      this.healthPollTimer = null
    }
  }

  /** Khối mới nhất trên chuỗi; RPC lỗi thì trả số rất lớn để đánh dấu "vừa ghi" giữ tới khi hết hạn (120 giây). */
  private async readHeadBlockSafe(): Promise<number> {
    try {
      return await readHeadBlock()
    } catch {
      return Number.MAX_SAFE_INTEGER
    }
  }

  private mergeOnChain(
    tokenId: number,
    onChain: OnChainTokenState,
    apiItem: NftItem | null,
  ): NftItem {
    const owner = toChecksum(onChain.owner)
    const listing: Listing | null = onChain.listing
      ? {
          seller: toChecksum(onChain.listing.seller),
          priceWei: onChain.listing.priceWei,
          status:
            onChain.listing.seller.toLowerCase() === onChain.owner.toLowerCase()
              ? (apiItem?.listing?.status === 'suspended' ||
                  apiItem?.listing?.status === 'unverified') &&
                apiItem.listing.seller.toLowerCase() === onChain.listing.seller.toLowerCase()
                ? apiItem.listing.status
                : 'active'
              : 'stale',
          listedAtBlock: apiItem?.listing?.listedAtBlock ?? 0,
          txHash: apiItem?.listing?.txHash ?? '',
        }
      : null

    if (apiItem?.hidden) {
      return {
        tokenId,
        lot: apiItem.lot ?? formatLot(tokenId),
        owner,
        tokenURI: '',
        meta: null,
        listing,
        lastSale: apiItem.lastSale,
        hidden: apiItem.hidden,
      }
    }

    const { meta, metaError } = decodeOnChainMetadata(onChain.tokenURI)
    return {
      tokenId,
      lot: apiItem?.lot ?? formatLot(tokenId),
      owner,
      tokenURI: onChain.tokenURI,
      meta,
      metaError,
      listing,
      lastSale: apiItem?.lastSale,
    }
  }

  private async readMergedDirtyToken(
    tokenId: number,
    apiItem: NftItem | null,
  ): Promise<NftItem | null> {
    const onChain = await readTokenOnChain(tokenId)
    if (!onChain) return null
    return this.mergeOnChain(tokenId, onChain, apiItem)
  }

  private async patchDirtyItems(items: NftItem[]): Promise<NftItem[]> {
    const dirtyIndices: number[] = []
    for (let i = 0; i < items.length; i++) {
      if (this.isTokenDirty(items[i].tokenId)) {
        dirtyIndices.push(i)
      }
    }
    if (dirtyIndices.length === 0) return items

    const patched = await mapWithConcurrency(
      dirtyIndices,
      MAX_CHAIN_CONCURRENCY,
      async (idx) => {
        try {
          const item = await this.readMergedDirtyToken(items[idx].tokenId, items[idx])
          return { idx, item }
        } catch {
          // Không đọc được chuỗi: giữ nguyên bản của máy chủ
          return { idx, item: null }
        }
      },
    )

    const out = items.slice()
    for (const { idx, item } of patched) {
      if (item) {
        out[idx] = item
      }
    }
    return out
  }

  async getListings(query: ListingQuery = {}): Promise<ListingPage> {
    const baseParams: Record<string, string | number | undefined> = {
      q: query.q,
      minWei: query.minWei !== undefined ? query.minWei.toString() : undefined,
      maxWei: query.maxWei !== undefined ? query.maxWei.toString() : undefined,
      status: query.status ?? 'all',
      seller: query.seller,
      owner: query.owner,
      sort: query.sort,
    }

    if (query.limit === undefined) {
      const byId = new Map<number, ApiNftItemDto>()
      let total = 0
      let syncedToBlock = 0

      for (let page = 1; page <= MAX_LISTING_PAGES; page++) {
        const res = await this.requestJson<ApiListingPageDto>('/api/nfts', {
          ...baseParams,
          page,
          limit: 100,
        })
        this.noteSynced(res.syncedToBlock)
        total = res.total
        syncedToBlock = res.syncedToBlock ?? 0
        for (const dto of res.items) {
          if (!byId.has(dto.tokenId)) {
            byId.set(dto.tokenId, dto)
          }
        }
        if (byId.size >= total || res.items.length < 100) break
      }

      const items = await this.patchDirtyItems(Array.from(byId.values()).map(mapNftItem))
      return {
        items,
        total,
        page: 1,
        limit: items.length,
        syncedToBlock,
      }
    }

    const res = await this.requestJson<ApiListingPageDto>('/api/nfts', {
      ...baseParams,
      page: query.page,
      limit: query.limit,
    })
    this.noteSynced(res.syncedToBlock)
    const items = await this.patchDirtyItems(res.items.map(mapNftItem))
    return {
      items,
      total: res.total,
      page: res.page,
      limit: res.limit,
      syncedToBlock: res.syncedToBlock ?? 0,
    }
  }

  private async fetchApiNftOrNull(tokenId: number): Promise<NftItem | null> {
    try {
      const dto = await this.requestJson<ApiNftItemDto>(`/api/nfts/${tokenId}`)
      return mapNftItem(dto)
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return null
      }
      throw err
    }
  }

  async getNft(tokenId: number): Promise<NftItem | null> {
    if (!Number.isInteger(tokenId) || tokenId < 0) return null

    if (this.isTokenDirty(tokenId)) {
      const [chainResult, apiResult] = await Promise.allSettled([
        readTokenOnChain(tokenId),
        this.fetchApiNftOrNull(tokenId),
      ])
      if (chainResult.status === 'rejected') {
        // Không đọc được chuỗi: dùng bản của máy chủ (có thể chậm vài chục giây)
        if (apiResult.status === 'rejected') throw apiResult.reason
        return apiResult.value
      }
      if (!chainResult.value) return null
      const apiItem = apiResult.status === 'fulfilled' ? apiResult.value : null
      return this.mergeOnChain(tokenId, chainResult.value, apiItem)
    }

    return this.fetchApiNftOrNull(tokenId)
  }

  async getNftsByOwner(owner: string): Promise<NftItem[]> {
    const [ownerDtos, sellerPage] = await Promise.all([
      this.requestJson<ApiNftItemDto[]>(`/api/owners/${encodeURIComponent(owner)}/nfts`),
      this.getListings({ seller: owner, status: 'all' }),
    ])

    const byId = new Map<number, NftItem>()
    for (const item of ownerDtos.map(mapNftItem)) {
      byId.set(item.tokenId, item)
    }
    for (const item of sellerPage.items) {
      if (!byId.has(item.tokenId)) {
        byId.set(item.tokenId, item)
      }
    }

    const merged = await this.patchDirtyItems(Array.from(byId.values()))
    const patchedById = new Map<number, NftItem>()
    for (const item of merged) {
      patchedById.set(item.tokenId, item)
    }

    const extraDirtyIds: number[] = []
    for (const tokenId of this.dirtyTokens.keys()) {
      if (this.isTokenDirty(tokenId) && !patchedById.has(tokenId)) {
        extraDirtyIds.push(tokenId)
      }
    }

    const ownerLower = owner.toLowerCase()
    if (extraDirtyIds.length > 0) {
      const extras = await mapWithConcurrency(
        extraDirtyIds,
        MAX_CHAIN_CONCURRENCY,
        (id) => this.readMergedDirtyToken(id, null).catch(() => null),
      )
      for (const item of extras) {
        if (item && item.owner.toLowerCase() === ownerLower) {
          patchedById.set(item.tokenId, item)
        }
      }
    }

    return Array.from(patchedById.values())
      .filter(
        (item) =>
          item.owner.toLowerCase() === ownerLower ||
          item.listing?.seller.toLowerCase() === ownerLower,
      )
      .sort((a, b) => a.tokenId - b.tokenId)
  }

  async getNftHistory(tokenId: number): Promise<ActivityEvent[]> {
    try {
      const dtos = await this.requestJson<ApiActivityDto[]>(
        `/api/nfts/${tokenId}/history`,
        { limit: 100 },
      )
      return dtos.map(mapActivity)
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return []
      }
      throw err
    }
  }

  async getActivity(query: ActivityQuery = {}): Promise<ActivityEvent[]> {
    const limit = query.limit ?? 50
    if (limit <= 100) {
      const dtos = await this.requestJson<ApiActivityDto[]>('/api/activity', {
        type: query.type,
        limit,
        beforeBlock: query.beforeBlock,
      })
      return dtos.map(mapActivity)
    }

    const out: ActivityEvent[] = []
    const seen = new Set<string>()
    let cursorBefore = query.beforeBlock

    for (let page = 0; page < MAX_ACTIVITY_PAGES && out.length < limit; page++) {
      const dtos = await this.requestJson<ApiActivityDto[]>('/api/activity', {
        type: query.type,
        limit: 100,
        beforeBlock: cursorBefore,
      })
      if (dtos.length === 0) break

      let added = 0
      for (const dto of dtos) {
        const key = `${dto.txHash}:${dto.logIndex}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push(mapActivity(dto))
        added += 1
        if (out.length >= limit) break
      }

      if (added === 0) break
      cursorBefore = dtos[dtos.length - 1].block + 1
    }

    return out
  }

  async getStats(): Promise<MarketStats> {
    const dto = await this.requestJson<ApiMarketStatsDto>('/api/stats')
    this.noteSynced(dto.syncedToBlock)

    const globalDirty = this.isGlobalDirtyActive()
    let feeBps = dto.feeBps
    let accumulatedFeesWei =
      dto.accumulatedFeesWei !== null ? BigInt(dto.accumulatedFeesWei) : null
    let paused = dto.paused
    let owner = dto.owner !== null ? toChecksum(dto.owner) : null

    if (globalDirty) {
      try {
        const onChain = await readMarketStateOnChain()
        feeBps = onChain.feeBps
        accumulatedFeesWei = onChain.accumulatedFeesWei
        paused = onChain.paused
        owner = toChecksum(onChain.owner)
      } catch {
        // Không đọc được chuỗi: giữ số liệu của máy chủ
      }
    }

    if (
      feeBps === null ||
      accumulatedFeesWei === null ||
      paused === null ||
      owner === null
    ) {
      throw new Error(
        getCurrentLang() === 'en'
          ? 'The server has not finished syncing marketplace data yet. Please try again in a few seconds.'
          : 'Máy chủ chưa đồng bộ xong dữ liệu sàn. Thử lại sau ít giây.',
      )
    }

    return {
      activeListings: dto.activeListings,
      floorWei: dto.floorWei !== null ? BigInt(dto.floorWei) : null,
      volumeWei: BigInt(dto.volumeWei),
      salesCount: dto.salesCount,
      totalMinted: dto.totalMinted,
      feeBps,
      accumulatedFeesWei,
      paused,
      owner,
      syncedToBlock: dto.syncedToBlock ?? 0,
    }
  }

  async getProceeds(address: string): Promise<bigint> {
    return readProceedsOnChain(address)
  }

  async getAdminEvents(limit = 20): Promise<AdminEvent[]> {
    const clamped = Math.max(1, Math.min(100, Math.floor(limit)))
    const dtos = await this.requestJson<ApiAdminEventDto[]>('/api/market-events', {
      limit: clamped,
    })
    return dtos.map(mapAdminEvent)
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

  async refresh(options?: { resetCache?: boolean }): Promise<void> {
    void options
    const minBlock = await this.readHeadBlockSafe()
    this.globalDirty = { minBlock, expiresAt: Date.now() + DIRTY_TTL_MS }
    this.ensureHealthPoll()
    this.clearCache()
    this.notifySubscribers()
  }

  async invalidateToken(tokenId: number): Promise<void> {
    const minBlock = await this.readHeadBlockSafe()
    this.dirtyTokens.set(tokenId, { minBlock, expiresAt: Date.now() + DIRTY_TTL_MS })
    this.ensureHealthPoll()
    this.clearCache()
    this.notifySubscribers()
  }

  onSyncProgress(): () => void {
    return () => {}
  }

  subscribe(cb: () => void): () => void {
    this.subscribers.add(cb)
    if (this.subscribers.size === 1) {
      void this.startLive()
    }
    return () => {
      this.subscribers.delete(cb)
      if (this.subscribers.size === 0) {
        this.stopLive()
      }
    }
  }

  onLiveActivity(cb: (ev: ActivityEvent) => void): () => void {
    this.liveActivityListeners.add(cb)
    return () => {
      this.liveActivityListeners.delete(cb)
    }
  }

  private scheduleLiveNotify(): void {
    if (this.liveNotifyTimer) return
    this.liveNotifyTimer = setTimeout(() => {
      this.liveNotifyTimer = null
      this.notifySubscribers()
    }, LIVE_DEBOUNCE_MS)
  }

  /** Dấu vết dữ liệu: khóa của hoạt động mới nhất và của sự kiện quản trị mới nhất. */
  private async readChangeSignature(): Promise<string> {
    const [activity, adminEvents] = await Promise.all([
      this.requestJson<ApiActivityDto[]>('/api/activity', { limit: 1 }),
      this.requestJson<ApiAdminEventDto[]>('/api/market-events', { limit: 1 }),
    ])
    const a = activity[0]
    const m = adminEvents[0]
    return `${a ? `${a.txHash}:${a.logIndex}` : '-'}|${m ? `${m.txHash}:${m.logIndex}` : '-'}`
  }

  private startFallbackPoll(): void {
    if (this.fallbackPollTimer) return
    this.fallbackSignature = null

    const tick = () => {
      if (this.fallbackPollInFlight) return
      this.fallbackPollInFlight = true
      void this.readChangeSignature()
        .then((sig) => {
          const prev = this.fallbackSignature
          this.fallbackSignature = sig
          if (prev !== null && prev !== sig) {
            this.notifySubscribers()
          }
        })
        .catch(() => {
          // Bỏ qua lỗi mạng tạm thời, thử lại ở chu kỳ sau
        })
        .finally(() => {
          this.fallbackPollInFlight = false
        })
    }

    tick()
    this.fallbackPollTimer = setInterval(tick, FALLBACK_POLL_MS)
  }

  private stopFallbackPoll(): void {
    if (this.fallbackPollTimer) {
      clearInterval(this.fallbackPollTimer)
      this.fallbackPollTimer = null
    }
  }

  /** Đang hỏi định kỳ vì luồng bị từ chối hay đứt: hẹn thử mở lại luồng sau SSE_RETRY_MS. */
  private scheduleSseRetry(sessionId: number): void {
    if (this.sseRetryTimer) return
    this.sseRetryTimer = setTimeout(() => {
      this.sseRetryTimer = null
      if (sessionId !== this.liveSessionId || this.subscribers.size === 0 || this.eventSource) return
      this.openEventSource(sessionId)
    }, SSE_RETRY_MS)
  }

  private async startLive(): Promise<void> {
    const sessionId = ++this.liveSessionId
    const rc = await loadRuntimeConfig()
    if (sessionId !== this.liveSessionId || this.subscribers.size === 0) return

    if (!rc?.features.liveEvents || typeof EventSource === 'undefined') {
      this.startFallbackPoll()
      return
    }

    this.openEventSource(sessionId)
  }

  private openEventSource(sessionId: number): void {
    const es = new EventSource(`${this.baseUrl}/api/stream`)
    this.eventSource = es
    this.sseErrorCount = 0

    es.onopen = () => {
      this.sseErrorCount = 0
    }

    es.addEventListener('ready', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent<string>).data) as {
          syncedToBlock?: number | null
        }
        this.noteSynced(data.syncedToBlock)
      } catch {
        // Bỏ qua JSON hỏng
      }
      if (this.fallbackPollTimer) {
        // Mở lại được luồng sau một thời gian hỏi định kỳ: thôi hỏi, tải lại một lần để không sót thay đổi
        this.stopFallbackPoll()
        this.scheduleLiveNotify()
      }
    })

    es.addEventListener('activity', (evt) => {
      let ev: ActivityEvent
      try {
        const dto = JSON.parse((evt as MessageEvent<string>).data) as ApiActivityDto
        ev = mapActivity(dto)
      } catch {
        return
      }
      this.noteSynced(ev.block)
      for (const cb of this.liveActivityListeners) {
        cb(ev)
      }
      this.scheduleLiveNotify()
    })

    es.addEventListener('market', (evt) => {
      try {
        JSON.parse((evt as MessageEvent<string>).data)
      } catch {
        return
      }
      this.scheduleLiveNotify()
    })

    es.onerror = () => {
      this.sseErrorCount += 1
      // CLOSED: máy chủ từ chối hẳn (ví dụ 429), trình duyệt sẽ không tự kết nối lại
      if (es.readyState === EventSource.CLOSED || this.sseErrorCount >= MAX_SSE_ERRORS) {
        es.close()
        if (this.eventSource === es) {
          this.eventSource = null
        }
        this.startFallbackPoll()
        this.scheduleSseRetry(sessionId)
      }
    }
  }

  private stopLive(): void {
    this.liveSessionId += 1
    if (this.eventSource) {
      this.eventSource.close()
      this.eventSource = null
    }
    this.sseErrorCount = 0
    if (this.liveNotifyTimer) {
      clearTimeout(this.liveNotifyTimer)
      this.liveNotifyTimer = null
    }
    if (this.sseRetryTimer) {
      clearTimeout(this.sseRetryTimer)
      this.sseRetryTimer = null
    }
    this.stopFallbackPoll()
  }
}
