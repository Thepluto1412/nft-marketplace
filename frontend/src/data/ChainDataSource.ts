import { ZeroAddress, type Log } from 'ethers'
import {
  getMarketAddress,
  getMyNftAddress,
  getReadMarketContract,
  getReadNftContract,
  marketInterface,
  nftInterface,
} from '../chain/contracts'
import { decodeError } from '../chain/errors'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getReadProvider } from '../chain/provider'
import { formatLot, ipfsUrl } from '../lib/format'
import { dedupeSaleTransfers } from '../lib/activity'
import type { DataSource } from './DataSource'
import type {
  ActivityEvent,
  ActivityQuery,
  AdminEvent,
  Listing,
  ListingPage,
  ListingQuery,
  ListingStatus,
  MarketStats,
  NftItem,
  NftMetadata,
  SyncProgress,
} from './types'

const DEFAULT_CHUNK_SIZE = 9000
const MIN_CHUNK_SIZE = 500
const VERIFY_CONCURRENCY = 6
/** Nhịp thăm dò khối mới (ms). Chỉ làm mới khi số khối thay đổi. */
const BLOCK_POLL_MS = 4000
const METADATA_TIMEOUT_MS = 6000
const SNAPSHOT_VERSION = 1

interface StoredToken {
  owner: string
  tokenURI: string
  lastSale?: { priceWei: string; block: number }
}

interface StoredCandidate {
  seller: string
  priceWei: string
  listedAtBlock: number
  txHash: string
}

interface StoredActivity {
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

interface StoredAdminEvent {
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

interface ChainSnapshot {
  version: number
  syncedToBlock: number
  /** Hash của khối syncedToBlock lúc đồng bộ; dùng để phát hiện chuỗi đã bị reset/reorg. */
  syncedBlockHash?: string
  tokens: Record<number, StoredToken>
  candidates: Record<number, StoredCandidate>
  activities: StoredActivity[]
  adminEvents: StoredAdminEvent[]
  volumeWei: string
  salesCount: number
}

interface MetadataResult {
  meta: NftMetadata | null
  metaError?: string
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

function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder('utf-8').decode(bytes)
}

function normalizeMetadata(raw: unknown): NftMetadata {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Metadata JSON không hợp lệ.')
  }
  const obj = raw as Record<string, unknown>
  return {
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Không tên',
    description: typeof obj.description === 'string' ? obj.description : undefined,
    image: typeof obj.image === 'string' ? obj.image : undefined,
    attributes: Array.isArray(obj.attributes)
      ? (obj.attributes as { trait_type: string; value: string | number }[])
      : undefined,
  }
}

export class ChainDataSource implements DataSource {
  private snapshot: ChainSnapshot | null = null
  private verifiedListings = new Map<number, Listing>()
  private metadataCache = new Map<string, MetadataResult>()
  private blockTimestampCache = new Map<number, number>()
  private cachedConfig: {
    feeBps: number
    accumulatedFeesWei: bigint
    paused: boolean
    owner: string
  } | null = null

  private syncPromise: Promise<void> | null = null
  private lastSyncAt = 0
  private progressListeners = new Set<(p: SyncProgress) => void>()
  private subscribers = new Set<() => void>()
  private blockListenerAttached = false
  private blockPollTimer: ReturnType<typeof setInterval> | null = null

  private get storageKey(): string {
    const market = ACTIVE_NETWORK.marketAddress.toLowerCase() || 'unconfigured'
    return `atelier:chain:${ACTIVE_NETWORK.chainId}:${market}`
  }

  private emptySnapshot(): ChainSnapshot {
    return {
      version: SNAPSHOT_VERSION,
      syncedToBlock: ACTIVE_NETWORK.deployBlock - 1,
      tokens: {},
      candidates: {},
      activities: [],
      adminEvents: [],
      volumeWei: '0',
      salesCount: 0,
    }
  }

  private loadSnapshot(): ChainSnapshot {
    if (this.snapshot) return this.snapshot
    try {
      const raw = localStorage.getItem(this.storageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as ChainSnapshot
        if (
          parsed &&
          parsed.version === SNAPSHOT_VERSION &&
          typeof parsed.syncedToBlock === 'number' &&
          parsed.syncedToBlock >= ACTIVE_NETWORK.deployBlock - 1
        ) {
          this.snapshot = parsed
          return parsed
        }
      }
    } catch {
      // Bỏ qua cache hỏng và đồng bộ lại từ đầu
    }
    this.snapshot = this.emptySnapshot()
    return this.snapshot
  }

  private saveSnapshot(snap: ChainSnapshot): void {
    this.snapshot = snap
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(snap))
    } catch {
      // Nếu đầy localStorage thì vẫn giữ snapshot trong bộ nhớ
    }
  }

  private emitProgress(progress: SyncProgress): void {
    for (const cb of this.progressListeners) {
      cb(progress)
    }
  }

  private notifySubscribers(): void {
    for (const cb of this.subscribers) {
      cb()
    }
  }

  private ensureBlockListener(): void {
    if (this.blockListenerAttached || this.subscribers.size === 0) return
    // Tự thăm dò eth_blockNumber thay vì provider.on('block'): on/off của ethers v6 là
    // bất đồng bộ nên StrictMode (subscribe → unsubscribe → subscribe) có thể tắt mất
    // bộ thăm dò của ethers, khiến app không bao giờ thấy khối mới từ bên ngoài.
    const provider = getReadProvider()
    let lastSeen: number | null = null
    let inFlight = false
    const tick = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const hex = (await provider.send('eth_blockNumber', [])) as string
        const n = Number(hex)
        if (lastSeen !== null && n !== lastSeen) {
          await this.refresh({ resetCache: false })
        }
        lastSeen = n
      } catch {
        // Lỗi RPC tạm thời: thử lại ở nhịp sau
      } finally {
        inFlight = false
      }
    }
    void tick()
    this.blockPollTimer = setInterval(() => void tick(), BLOCK_POLL_MS)
    this.blockListenerAttached = true
  }

  private detachBlockListenerIfUnused(): void {
    if (!this.blockListenerAttached || this.subscribers.size > 0) return
    if (this.blockPollTimer) clearInterval(this.blockPollTimer)
    this.blockPollTimer = null
    this.blockListenerAttached = false
  }


  private async fetchMetadata(uri: string): Promise<MetadataResult> {
    if (!uri) {
      return { meta: null, metaError: 'Thiếu tokenURI.' }
    }
    if (uri === 'ipfs://REPLACE_WITH_YOUR_CID') {
      return { meta: null, metaError: 'URI IPFS placeholder chưa hợp lệ.' }
    }
    if (this.metadataCache.has(uri)) {
      return this.metadataCache.get(uri)!
    }

    try {
      const cached = sessionStorage.getItem(`meta_v1_${uri}`)
      if (cached) {
        const parsed = normalizeMetadata(JSON.parse(cached))
        const ok: MetadataResult = { meta: parsed }
        this.metadataCache.set(uri, ok)
        return ok
      }
    } catch {
      // Bỏ qua lỗi sessionStorage
    }

    let result: MetadataResult
    try {
      if (uri.startsWith('data:application/json;base64,')) {
        const b64 = uri.slice('data:application/json;base64,'.length)
        const jsonStr = decodeBase64Utf8(b64)
        const parsed = normalizeMetadata(JSON.parse(jsonStr))
        result = { meta: parsed }
      } else if (uri.startsWith('data:application/json')) {
        const commaIdx = uri.indexOf(',')
        if (commaIdx < 0) throw new Error('Data URI metadata không hợp lệ.')
        const rawPayload = uri.slice(commaIdx + 1)
        const jsonStr = rawPayload.startsWith('{') ? rawPayload : decodeURIComponent(rawPayload)
        const parsed = normalizeMetadata(JSON.parse(jsonStr))
        result = { meta: parsed }
      } else {
        const url = ipfsUrl(uri)
        const res = await fetch(url, { signal: AbortSignal.timeout(METADATA_TIMEOUT_MS) })
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        const parsed = normalizeMetadata(await res.json())
        result = { meta: parsed }
      }

      this.metadataCache.set(uri, result)
      try {
        sessionStorage.setItem(`meta_v1_${uri}`, JSON.stringify(result.meta))
      } catch {
        // Bỏ qua nếu vượt quota sessionStorage
      }
      return result
    } catch (e) {
      result = {
        meta: null,
        metaError: e instanceof Error ? e.message : 'Không tải được metadata.',
      }
      this.metadataCache.set(uri, result)
      return result
    }
  }

  private async verifyListingOnChain(
    tokenId: number,
    candidate: StoredCandidate,
  ): Promise<{ listing: Listing | null; owner: string }> {
    const myNftAddr = getMyNftAddress()
    const marketAddr = getMarketAddress()
    const nft = getReadNftContract()
    const market = getReadMarketContract()

    const [rawListing, owner, approvedAddr, candidateApprovedForAll] = await Promise.all([
      market.listings(myNftAddr, tokenId) as Promise<{ seller: string; price: bigint }>,
      nft.ownerOf(tokenId) as Promise<string>,
      nft.getApproved(tokenId) as Promise<string>,
      nft.isApprovedForAll(candidate.seller, marketAddr) as Promise<boolean>,
    ])

    const priceWei = rawListing.price
    if (priceWei === 0n) {
      return { listing: null, owner }
    }

    const seller = rawListing.seller
    const approvedForAll =
      seller.toLowerCase() === candidate.seller.toLowerCase()
        ? candidateApprovedForAll
        : ((await nft.isApprovedForAll(seller, marketAddr)) as boolean)

    let status: ListingStatus
    if (owner.toLowerCase() !== seller.toLowerCase()) {
      status = 'stale'
    } else if (
      approvedAddr.toLowerCase() !== marketAddr.toLowerCase() &&
      !approvedForAll
    ) {
      status = 'unapproved'
    } else {
      status = 'active'
    }

    return {
      owner,
      listing: {
        seller,
        priceWei,
        status,
        listedAtBlock: candidate.listedAtBlock,
        txHash: candidate.txHash,
      },
    }
  }

  private async syncLogsAndState(snap: ChainSnapshot, latestBlock: number): Promise<void> {
    const provider = getReadProvider()
    const myNftAddr = getMyNftAddress()
    const marketAddr = getMarketAddress()
    const myNftLower = myNftAddr.toLowerCase()
    const transferTopic = nftInterface.getEvent('Transfer')!.topicHash

    const startBlock = Math.max(ACTIVE_NETWORK.deployBlock, snap.syncedToBlock + 1)
    if (startBlock > latestBlock) return

    const totalSpan = Math.max(1, latestBlock - startBlock + 1)
    const rawNftLogs: Log[] = []
    const rawMktLogs: Log[] = []

    let chunkSize = DEFAULT_CHUNK_SIZE
    let cursor = startBlock

    while (cursor <= latestBlock) {
      const end = Math.min(latestBlock, cursor + chunkSize - 1)
      try {
        const [nftChunk, mktChunk] = await Promise.all([
          provider.getLogs({
            address: myNftAddr,
            topics: [transferTopic],
            fromBlock: cursor,
            toBlock: end,
          }),
          provider.getLogs({
            address: marketAddr,
            fromBlock: cursor,
            toBlock: end,
          }),
        ])

        rawNftLogs.push(...nftChunk)
        rawMktLogs.push(...mktChunk)

        const done = end - startBlock + 1
        this.emitProgress({
          fromBlock: startBlock,
          toBlock: latestBlock,
          currentBlock: end,
          percent: Math.min(100, Math.round((done / totalSpan) * 100)),
        })

        cursor = end + 1
      } catch (err) {
        const currentSpan = end - cursor + 1
        if (currentSpan > MIN_CHUNK_SIZE) {
          chunkSize = Math.max(MIN_CHUNK_SIZE, Math.floor(currentSpan / 2))
        } else {
          throw err
        }
      }
    }

    type ParsedLogItem = {
      source: 'nft' | 'mkt'
      block: number
      logIndex: number
      txHash: string
      name: string
      args: Record<string, unknown>
    }

    const parsedItems: ParsedLogItem[] = []

    for (const log of rawNftLogs) {
      const parsed = nftInterface.parseLog(log)
      if (!parsed) continue
      parsedItems.push({
        source: 'nft',
        block: log.blockNumber,
        logIndex: log.index,
        txHash: log.transactionHash,
        name: parsed.name,
        args: {
          from: parsed.args.from,
          to: parsed.args.to,
          tokenId: parsed.args.tokenId,
        },
      })
    }

    for (const log of rawMktLogs) {
      const parsed = marketInterface.parseLog(log)
      if (!parsed) continue
      const argsObj: Record<string, unknown> = {}
      if (parsed.name === 'ItemListed') {
        argsObj.seller = parsed.args.seller
        argsObj.nft = parsed.args.nft
        argsObj.tokenId = parsed.args.tokenId
        argsObj.price = parsed.args.price
      } else if (parsed.name === 'ListingCancelled') {
        argsObj.seller = parsed.args.seller
        argsObj.nft = parsed.args.nft
        argsObj.tokenId = parsed.args.tokenId
      } else if (parsed.name === 'ItemSold') {
        argsObj.buyer = parsed.args.buyer
        argsObj.nft = parsed.args.nft
        argsObj.tokenId = parsed.args.tokenId
        argsObj.seller = parsed.args.seller
        argsObj.price = parsed.args.price
      } else if (parsed.name === 'FeeUpdated') {
        argsObj.newFeeBps = parsed.args.newFeeBps
      } else if (parsed.name === 'FeesWithdrawn') {
        argsObj.to = parsed.args.to
        argsObj.amount = parsed.args.amount
      } else if (parsed.name === 'Paused' || parsed.name === 'Unpaused') {
        argsObj.account = parsed.args.account
      }

      parsedItems.push({
        source: 'mkt',
        block: log.blockNumber,
        logIndex: log.index,
        txHash: log.transactionHash,
        name: parsed.name,
        args: argsObj,
      })
    }

    parsedItems.sort((a, b) => a.block - b.block || a.logIndex - b.logIndex)

    const seenActivity = new Set(snap.activities.map((a) => `${a.txHash}:${a.logIndex}`))
    const seenAdmin = new Set(snap.adminEvents.map((a) => `${a.txHash}:${a.logIndex}`))
    let volumeWei = BigInt(snap.volumeWei)

    for (const item of parsedItems) {
      const eventKey = `${item.txHash}:${item.logIndex}`

      if (item.source === 'nft' && item.name === 'Transfer') {
        const from = String(item.args.from)
        const to = String(item.args.to)
        const tokenId = Number(item.args.tokenId)
        const existing = snap.tokens[tokenId]
        snap.tokens[tokenId] = {
          owner: to,
          tokenURI: existing?.tokenURI ?? '',
          lastSale: existing?.lastSale,
        }
        if (!seenActivity.has(eventKey)) {
          seenActivity.add(eventKey)
          snap.activities.push({
            type: from === ZeroAddress ? 'mint' : 'transfer',
            tokenId,
            from,
            to,
            txHash: item.txHash,
            block: item.block,
            logIndex: item.logIndex,
          })
        }
        continue
      }

      if (item.source === 'mkt') {
        if (item.name === 'ItemListed') {
          if (String(item.args.nft).toLowerCase() !== myNftLower) continue
          const tokenId = Number(item.args.tokenId)
          const seller = String(item.args.seller)
          const priceWei = BigInt(item.args.price as bigint)
          snap.candidates[tokenId] = {
            seller,
            priceWei: priceWei.toString(),
            listedAtBlock: item.block,
            txHash: item.txHash,
          }
          if (!seenActivity.has(eventKey)) {
            seenActivity.add(eventKey)
            snap.activities.push({
              type: 'list',
              tokenId,
              from: seller,
              priceWei: priceWei.toString(),
              txHash: item.txHash,
              block: item.block,
              logIndex: item.logIndex,
            })
          }
        } else if (item.name === 'ListingCancelled') {
          if (String(item.args.nft).toLowerCase() !== myNftLower) continue
          const tokenId = Number(item.args.tokenId)
          const seller = String(item.args.seller)
          delete snap.candidates[tokenId]
          if (!seenActivity.has(eventKey)) {
            seenActivity.add(eventKey)
            snap.activities.push({
              type: 'cancel',
              tokenId,
              from: seller,
              txHash: item.txHash,
              block: item.block,
              logIndex: item.logIndex,
            })
          }
        } else if (item.name === 'ItemSold') {
          if (String(item.args.nft).toLowerCase() !== myNftLower) continue
          const tokenId = Number(item.args.tokenId)
          const buyer = String(item.args.buyer)
          const seller = String(item.args.seller)
          const priceWei = BigInt(item.args.price as bigint)
          delete snap.candidates[tokenId]
          volumeWei += priceWei
          snap.salesCount += 1
          if (snap.tokens[tokenId]) {
            snap.tokens[tokenId].lastSale = {
              priceWei: priceWei.toString(),
              block: item.block,
            }
          }
          if (!seenActivity.has(eventKey)) {
            seenActivity.add(eventKey)
            snap.activities.push({
              type: 'sale',
              tokenId,
              from: seller,
              to: buyer,
              priceWei: priceWei.toString(),
              txHash: item.txHash,
              block: item.block,
              logIndex: item.logIndex,
            })
          }
        } else if (
          item.name === 'FeeUpdated' ||
          item.name === 'FeesWithdrawn' ||
          item.name === 'Paused' ||
          item.name === 'Unpaused'
        ) {
          if (!seenAdmin.has(eventKey)) {
            seenAdmin.add(eventKey)
            const adminEvt: StoredAdminEvent = {
              name: item.name,
              blockNumber: item.block,
              txHash: item.txHash,
              logIndex: item.logIndex,
            }
            if (item.name === 'FeeUpdated') {
              adminEvt.newFeeBps = Number(item.args.newFeeBps)
            } else if (item.name === 'FeesWithdrawn') {
              adminEvt.to = String(item.args.to)
              adminEvt.amountWei = BigInt(item.args.amount as bigint).toString()
            } else {
              adminEvt.account = String(item.args.account)
            }
            snap.adminEvents.push(adminEvt)
          }
        }
      }
    }

    snap.volumeWei = volumeWei.toString()
    snap.syncedToBlock = latestBlock
  }

  private async ensureSynced(force = false): Promise<ChainSnapshot> {
    const now = Date.now()
    if (!force && this.snapshot && this.cachedConfig && now - this.lastSyncAt < 2500) {
      return this.snapshot
    }

    if (this.syncPromise) {
      await this.syncPromise
      return this.loadSnapshot()
    }

    const prevHash = this.snapshot?.syncedBlockHash
    let advanced = false
    this.syncPromise = (async () => {
      const provider = getReadProvider()
      const nft = getReadNftContract()
      const market = getReadMarketContract()

      let snap = this.loadSnapshot()
      const latestBlock = await provider.getBlockNumber()

      // Phát hiện chuỗi đã bị reset (Hardhat khởi động lại cho ra cùng địa chỉ contract)
      // hoặc reorg: khối hiện tại nhỏ hơn khối đã đồng bộ, HOẶC hash của khối đó đã khác.
      // Chỉ so số khối là không đủ: chuỗi mới có thể đã chạy quá số khối cũ trước khi mở app.
      if (snap.syncedToBlock >= ACTIVE_NETWORK.deployBlock) {
        let chainChanged = latestBlock < snap.syncedToBlock || !snap.syncedBlockHash
        if (!chainChanged) {
          const syncedBlock = await provider.getBlock(snap.syncedToBlock)
          chainChanged = !syncedBlock || syncedBlock.hash !== snap.syncedBlockHash
        }
        if (chainChanged) {
          snap = this.emptySnapshot()
          this.verifiedListings.clear()
          this.metadataCache.clear()
        }
      }

      await this.syncLogsAndState(snap, latestBlock)
      const headBlock = await provider.getBlock(latestBlock)
      snap.syncedBlockHash = headBlock?.hash ?? undefined

      // Tải tokenURI cho các token mới chưa có URI trong snapshot
      const missingUriIds = Object.entries(snap.tokens)
        .filter(([, t]) => !t.tokenURI)
        .map(([id]) => Number(id))

      if (missingUriIds.length > 0) {
        await mapWithConcurrency(missingUriIds, VERIFY_CONCURRENCY, async (id) => {
          const uri = (await nft.tokenURI(id)) as string
          if (snap.tokens[id]) {
            snap.tokens[id].tokenURI = uri
          }
        })
      }

      // Xác minh từng ứng viên listing trên state (tối đa 6 lời gọi đồng thời)
      const candidateEntries = Object.entries(snap.candidates).map(([id, c]) => ({
        tokenId: Number(id),
        candidate: c,
      }))

      const nextVerified = new Map<number, Listing>()
      await mapWithConcurrency(candidateEntries, VERIFY_CONCURRENCY, async ({ tokenId, candidate }) => {
        const res = await this.verifyListingOnChain(tokenId, candidate)
        if (snap.tokens[tokenId]) {
          snap.tokens[tokenId].owner = res.owner
        }
        if (res.listing) {
          nextVerified.set(tokenId, res.listing)
        } else {
          delete snap.candidates[tokenId]
        }
      })
      this.verifiedListings = nextVerified

      // Đọc cấu hình sàn song song (không fallback giả)
      const [feeBpsRaw, accumulatedFeesWei, paused, owner] = await Promise.all([
        market.feeBps() as Promise<bigint>,
        market.accumulatedFees() as Promise<bigint>,
        market.paused() as Promise<boolean>,
        market.owner() as Promise<string>,
      ])

      this.cachedConfig = {
        feeBps: Number(feeBpsRaw),
        accumulatedFeesWei,
        paused,
        owner,
      }

      advanced = snap.syncedBlockHash !== prevHash
      this.saveSnapshot(snap)
      this.lastSyncAt = Date.now()
    })()

    try {
      await this.syncPromise
    } finally {
      this.syncPromise = null
    }

    // Một trang đọc dữ liệu có thể kích hoạt đồng bộ; báo cho mọi component khác
    // (ticker, bảng…) khi có khối mới để các nơi không lệch số nhau.
    // An toàn: subscriber chỉ gọi getter, getter dùng cache 2.5 giây nên không lặp.
    if (advanced) this.notifySubscribers()

    return this.loadSnapshot()
  }

  private async buildNftItem(tokenId: number, stored: StoredToken): Promise<NftItem> {
    const metaRes = await this.fetchMetadata(stored.tokenURI)
    return {
      tokenId,
      lot: formatLot(tokenId),
      owner: stored.owner,
      tokenURI: stored.tokenURI,
      meta: metaRes.meta,
      metaError: metaRes.metaError,
      listing: this.verifiedListings.get(tokenId) ?? null,
      lastSale: stored.lastSale
        ? { priceWei: BigInt(stored.lastSale.priceWei), block: stored.lastSale.block }
        : undefined,
    }
  }

  private async enrichActivityTimestamps(events: ActivityEvent[]): Promise<ActivityEvent[]> {
    const missingBlocks = Array.from(
      new Set(
        events
          .filter((e) => e.timestamp == null && !this.blockTimestampCache.has(e.block))
          .map((e) => e.block),
      ),
    )

    if (missingBlocks.length > 0) {
      const provider = getReadProvider()
      await mapWithConcurrency(missingBlocks, VERIFY_CONCURRENCY, async (blockNum) => {
        const block = await provider.getBlock(blockNum)
        if (block) {
          this.blockTimestampCache.set(blockNum, Number(block.timestamp))
        }
      })
    }

    return events.map((e) => ({
      ...e,
      timestamp: e.timestamp ?? this.blockTimestampCache.get(e.block),
    }))
  }

  private toActivityEvent(stored: StoredActivity): ActivityEvent {
    return {
      type: stored.type,
      tokenId: stored.tokenId,
      from: stored.from,
      to: stored.to,
      priceWei: stored.priceWei ? BigInt(stored.priceWei) : undefined,
      txHash: stored.txHash,
      block: stored.block,
      timestamp: stored.timestamp ?? this.blockTimestampCache.get(stored.block),
      logIndex: stored.logIndex,
    }
  }

  async getListings(query: ListingQuery = {}): Promise<ListingPage> {
    const snap = await this.ensureSynced()
    const entries = Object.entries(snap.tokens).map(([id, token]) => ({
      tokenId: Number(id),
      token,
    }))

    let items = await mapWithConcurrency(entries, VERIFY_CONCURRENCY, ({ tokenId, token }) =>
      this.buildNftItem(tokenId, token),
    )

    // Lọc theo trạng thái
    if (query.status === 'active') {
      items = items.filter((item) => item.listing?.status === 'active')
    } else if (query.status === 'invalid') {
      items = items.filter(
        (item) => item.listing?.status === 'stale' || item.listing?.status === 'unapproved',
      )
    }

    // Lọc theo người bán / chủ sở hữu
    if (query.seller) {
      const sellerLower = query.seller.toLowerCase()
      items = items.filter((item) => item.listing?.seller.toLowerCase() === sellerLower)
    }
    if (query.owner) {
      const ownerLower = query.owner.toLowerCase()
      items = items.filter(
        (item) =>
          item.owner.toLowerCase() === ownerLower ||
          item.listing?.seller.toLowerCase() === ownerLower,
      )
    }

    // Lọc khoảng giá (wei)
    if (query.minWei !== undefined) {
      items = items.filter((item) => item.listing && item.listing.priceWei >= query.minWei!)
    }
    if (query.maxWei !== undefined) {
      items = items.filter((item) => item.listing && item.listing.priceWei <= query.maxWei!)
    }

    // Tìm kiếm theo từ khóa
    if (query.q && query.q.trim()) {
      const q = query.q.trim().toLowerCase()
      items = items.filter(
        (item) =>
          item.meta?.name?.toLowerCase().includes(q) ||
          item.lot.toLowerCase().includes(q) ||
          String(item.tokenId).includes(q) ||
          item.owner.toLowerCase().includes(q) ||
          item.listing?.seller.toLowerCase().includes(q),
      )
    }

    // Sắp xếp
    const sort = query.sort ?? 'lot'
    items.sort((a, b) => {
      if (sort === 'price_asc') {
        const pa = a.listing?.priceWei
        const pb = b.listing?.priceWei
        if (pa === undefined && pb === undefined) return a.tokenId - b.tokenId
        if (pa === undefined) return 1
        if (pb === undefined) return -1
        return pa < pb ? -1 : pa > pb ? 1 : a.tokenId - b.tokenId
      }
      if (sort === 'price_desc') {
        const pa = a.listing?.priceWei
        const pb = b.listing?.priceWei
        if (pa === undefined && pb === undefined) return a.tokenId - b.tokenId
        if (pa === undefined) return 1
        if (pb === undefined) return -1
        return pa > pb ? -1 : pa < pb ? 1 : a.tokenId - b.tokenId
      }
      if (sort === 'recent') {
        const ba = a.listing?.listedAtBlock ?? -1
        const bb = b.listing?.listedAtBlock ?? -1
        return bb - ba || a.tokenId - b.tokenId
      }
      return a.tokenId - b.tokenId
    })

    const total = items.length
    const page = Math.max(1, query.page ?? 1)
    const limit = Math.max(1, query.limit ?? (total || 50))
    const startIdx = (page - 1) * limit
    const paged = query.limit ? items.slice(startIdx, startIdx + limit) : items

    return {
      items: paged,
      total,
      page,
      limit,
      syncedToBlock: snap.syncedToBlock,
    }
  }

  async getNft(tokenId: number): Promise<NftItem | null> {
    if (!Number.isInteger(tokenId) || tokenId < 0) return null

    const snap = await this.ensureSynced()
    const nft = getReadNftContract()

    let owner: string
    try {
      owner = (await nft.ownerOf(tokenId)) as string
    } catch (err) {
      const decoded = decodeError(err)
      if (decoded.errorName === 'ERC721NonexistentToken') {
        return null
      }
      throw err
    }

    let stored = snap.tokens[tokenId]
    if (!stored || !stored.tokenURI) {
      const tokenURI = (await nft.tokenURI(tokenId)) as string
      stored = {
        owner,
        tokenURI,
        lastSale: stored?.lastSale,
      }
      snap.tokens[tokenId] = stored
    } else {
      stored.owner = owner
    }

    // Luôn xác minh trực tiếp listing trên chuỗi cho trang chi tiết
    const candidate = snap.candidates[tokenId] ?? {
      seller: owner,
      priceWei: '0',
      listedAtBlock: snap.syncedToBlock,
      txHash: '',
    }
    const verified = await this.verifyListingOnChain(tokenId, candidate)
    stored.owner = verified.owner
    if (verified.listing) {
      this.verifiedListings.set(tokenId, verified.listing)
    } else {
      this.verifiedListings.delete(tokenId)
    }

    this.saveSnapshot(snap)
    return this.buildNftItem(tokenId, stored)
  }

  async getNftsByOwner(owner: string): Promise<NftItem[]> {
    const page = await this.getListings({ owner, status: 'all' })
    return page.items
  }

  async getNftHistory(tokenId: number): Promise<ActivityEvent[]> {
    const snap = await this.ensureSynced()
    const events = dedupeSaleTransfers(
      snap.activities
        .filter((e) => e.tokenId === tokenId)
        .sort((a, b) => b.block - a.block || b.logIndex - a.logIndex),
    ).map((e) => this.toActivityEvent(e))

    return this.enrichActivityTimestamps(events)
  }

  async getActivity(query: ActivityQuery = {}): Promise<ActivityEvent[]> {
    const snap = await this.ensureSynced()
    let list = dedupeSaleTransfers(
      snap.activities
        .slice()
        .sort((a, b) => b.block - a.block || b.logIndex - a.logIndex),
    )

    if (query.type) {
      list = list.filter((e) => e.type === query.type)
    }
    if (query.beforeBlock !== undefined) {
      list = list.filter((e) => e.block < query.beforeBlock!)
    }
    if (query.limit !== undefined && query.limit > 0) {
      list = list.slice(0, query.limit)
    }

    return this.enrichActivityTimestamps(list.map((e) => this.toActivityEvent(e)))
  }

  async getStats(): Promise<MarketStats> {
    const snap = await this.ensureSynced()
    const config = this.cachedConfig
    if (!config) {
      throw new Error('Không đọc được cấu hình hợp đồng Marketplace.')
    }

    let activeListings = 0
    let floorWei: bigint | null = null

    for (const listing of this.verifiedListings.values()) {
      if (listing.status === 'active') {
        activeListings += 1
        if (floorWei === null || listing.priceWei < floorWei) {
          floorWei = listing.priceWei
        }
      }
    }

    return {
      activeListings,
      floorWei,
      volumeWei: BigInt(snap.volumeWei),
      salesCount: snap.salesCount,
      totalMinted: Object.keys(snap.tokens).length,
      feeBps: config.feeBps,
      accumulatedFeesWei: config.accumulatedFeesWei,
      paused: config.paused,
      owner: config.owner,
      syncedToBlock: snap.syncedToBlock,
    }
  }

  async getProceeds(address: string): Promise<bigint> {
    const market = getReadMarketContract()
    return (await market.proceeds(address)) as bigint
  }

  async getAdminEvents(limit = 20): Promise<AdminEvent[]> {
    const snap = await this.ensureSynced()
    const list = snap.adminEvents
      .slice()
      .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex)
      .slice(0, limit)

    const missingBlocks = Array.from(
      new Set(
        list
          .filter((e) => e.timestamp == null && !this.blockTimestampCache.has(e.blockNumber))
          .map((e) => e.blockNumber),
      ),
    )

    if (missingBlocks.length > 0) {
      const provider = getReadProvider()
      await mapWithConcurrency(missingBlocks, VERIFY_CONCURRENCY, async (blockNum) => {
        try {
          const block = await provider.getBlock(blockNum)
          if (block) {
            this.blockTimestampCache.set(blockNum, Number(block.timestamp))
          }
        } catch {
          // Bỏ qua nếu không lấy được timestamp của khối
        }
      })
    }

    return list.map((e) => ({
      name: e.name,
      blockNumber: e.blockNumber,
      txHash: e.txHash,
      logIndex: e.logIndex,
      timestamp: e.timestamp ?? this.blockTimestampCache.get(e.blockNumber),
      newFeeBps: e.newFeeBps,
      to: e.to,
      amountWei: e.amountWei ? BigInt(e.amountWei) : undefined,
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

  async refresh(options: { resetCache?: boolean } = {}): Promise<void> {
    if (options.resetCache) {
      this.snapshot = this.emptySnapshot()
      this.verifiedListings.clear()
      this.metadataCache.clear()
      try {
        localStorage.removeItem(this.storageKey)
      } catch {
        // Ignored
      }
    }
    await this.ensureSynced(true)
    // Báo cho ticker, bảng và các trang đang theo dõi để vẽ lại sau mỗi lần làm mới.
    this.notifySubscribers()
  }

  async invalidateToken(tokenId: number): Promise<void> {
    await this.ensureSynced(true)
    await this.getNft(tokenId)
    this.notifySubscribers()
  }

  onSyncProgress(cb: (progress: SyncProgress) => void): () => void {
    this.progressListeners.add(cb)
    return () => {
      this.progressListeners.delete(cb)
    }
  }

  subscribe(cb: () => void): () => void {
    this.subscribers.add(cb)
    this.ensureBlockListener()
    return () => {
      this.subscribers.delete(cb)
      this.detachBlockListenerIfUnused()
    }
  }
}
