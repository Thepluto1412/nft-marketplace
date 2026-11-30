import { Contract, JsonRpcProvider, BrowserProvider, formatEther, type InterfaceAbi, type Log } from 'ethers'
import { MYNFT_ADDRESS, MARKET_ADDRESS, PUBLIC_RPC, DEPLOY_BLOCK, ipfsUrl } from '../config'
import NFT_ABI_RAW from '../abi/MyNFT.json'
import MKT_ABI_RAW from '../abi/Marketplace.json'

const NFT_ABI = NFT_ABI_RAW as InterfaceAbi
const MKT_ABI = MKT_ABI_RAW as InterfaceAbi

export interface PriceChange {
  value: number
  formatted: string
  isPositive: boolean
}

export interface NftListing {
  tokenId:        number
  owner:          string
  seller:         string | null
  price:          bigint
  priceEth:       string
  uri:            string
  metadata:       NftMetadata | null
  isListed:       boolean
  lastSoldPrice?: string | null
  priceChange?:   PriceChange | null
}

export interface NftMetadata {
  name?:        string
  description?: string
  image?:       string
  attributes?:  { trait_type: string; value: string | number }[]
}

export interface OnChainEvent {
  name:        string
  blockNumber: number
  txHash:      string
  args:        Record<string, unknown>
  summary:     string
}

export interface PriceHistoryPoint {
  blockNumber: number
  priceEth:    number
  txHash:      string
  dateStr?:    string
}

export interface MarketStats {
  floorPriceEth:     string
  totalVolumeEth:    string
  listedCount:       number
  totalCount:        number
  uniqueOwnersCount: number
}

// Bộ nhớ đệm metadata in-memory
const metadataMemoryCache = new Map<string, NftMetadata | null>()

function getProvider(signerOrProvider?: unknown): JsonRpcProvider | BrowserProvider {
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

/** Tải metadata với cache hai lớp: in-memory và sessionStorage */
async function fetchMetadataCached(uri: string): Promise<NftMetadata | null> {
  if (!uri || uri === 'ipfs://REPLACE_WITH_YOUR_CID') return null

  // 1. Kiểm tra memory cache
  if (metadataMemoryCache.has(uri)) {
    return metadataMemoryCache.get(uri) ?? null
  }

  // 2. Kiểm tra sessionStorage
  try {
    const cached = sessionStorage.getItem(`meta_${uri}`)
    if (cached) {
      const parsed = JSON.parse(cached) as NftMetadata
      metadataMemoryCache.set(uri, parsed)
      return parsed
    }
  } catch {}

  // 3. Xử lý Data URI (SVG base64) trực tiếp không cần mạng
  if (uri.startsWith('data:application/json')) {
    try {
      const base64Part = uri.split(',')[1]
      const jsonStr = decodeURIComponent(escape(atob(base64Part)))
      const parsed = JSON.parse(jsonStr) as NftMetadata
      metadataMemoryCache.set(uri, parsed)
      try { sessionStorage.setItem(`meta_${uri}`, JSON.stringify(parsed)) } catch {}
      return parsed
    } catch {
      return null
    }
  }

  // 4. Tải qua mạng HTTP/IPFS
  try {
    const url = ipfsUrl(uri)
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) {
      metadataMemoryCache.set(uri, null)
      return null
    }
    const data = (await res.json()) as NftMetadata
    metadataMemoryCache.set(uri, data)
    try { sessionStorage.setItem(`meta_${uri}`, JSON.stringify(data)) } catch {}
    return data
  } catch {
    return null
  }
}

/**
 * Lấy bản đồ lịch sử bán từ các sự kiện ItemSold on-chain
 */
export async function fetchSoldHistoryMap(): Promise<Map<number, { lastPriceEth: string; history: PriceHistoryPoint[] }>> {
  const mkt = mktContract()
  const provider = getProvider()
  const result = new Map<number, { lastPriceEth: string; history: PriceHistoryPoint[] }>()

  try {
    const currentBlock = await provider.getBlockNumber()
    const fromBlock = Math.max(DEPLOY_BLOCK, currentBlock - 20000)
    const soldLogs = await mkt.queryFilter(mkt.filters.ItemSold(), fromBlock, currentBlock).catch(() => [] as Log[])

    for (const log of soldLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const tokenId = Number(parsed.args[1])
        const priceEthStr = formatEther(parsed.args[3])
        const priceEthNum = Number(priceEthStr)

        const point: PriceHistoryPoint = {
          blockNumber: log.blockNumber,
          priceEth: priceEthNum,
          txHash: log.transactionHash,
        }

        if (!result.has(tokenId)) {
          result.set(tokenId, { lastPriceEth: priceEthStr, history: [point] })
        } else {
          const entry = result.get(tokenId)!
          entry.lastPriceEth = priceEthStr
          entry.history.push(point)
        }
      }
    }
  } catch {}

  return result
}

/**
 * Tải danh sách tất cả các token được mint trên hợp đồng.
 * Thực hiện batch 5 token song song (P0-10) và tích hợp dữ liệu bán gần nhất & thay đổi %.
 */
export async function fetchAllListings(maxTokens = 60): Promise<NftListing[]> {
  const nft = nftContract()
  const mkt = mktContract()
  const results: NftListing[] = []

  // Đọc đồng thời lịch sử bán để ghép vào từng token
  const soldMapPromise = fetchSoldHistoryMap().catch(() => new Map())

  const BATCH_SIZE = 5
  let currentId = 0
  let stopped = false

  const soldMap = await soldMapPromise

  while (!stopped && currentId < maxTokens) {
    const batchIds: number[] = []
    for (let i = 0; i < BATCH_SIZE && currentId + i < maxTokens; i++) {
      batchIds.push(currentId + i)
    }

    const batchPromises = batchIds.map(async (id) => {
      try {
        const owner = (await nft.ownerOf(id)) as string
        const [uri, listing] = await Promise.all([
          nft.tokenURI(id).catch(() => '') as Promise<string>,
          mkt.listings(MYNFT_ADDRESS, id).catch(() => ({ seller: '0x0000000000000000000000000000000000000000', price: 0n })) as Promise<{ seller: string; price: bigint }>,
        ])

        const price = listing.price ?? 0n
        const seller = price > 0n ? listing.seller : null
        const metadata = await fetchMetadataCached(uri)
        const isListed = price > 0n
        const priceEth = isListed ? formatEther(price) : '0'

        // Ghép lịch sử bán gần nhất và tỷ lệ thay đổi %
        const soldData = soldMap.get(id)
        const lastSoldPrice = soldData?.lastPriceEth ?? null
        let priceChange: PriceChange | null = null

        if (isListed && lastSoldPrice) {
          const cur = Number(priceEth)
          const prev = Number(lastSoldPrice)
          if (prev > 0) {
            const diffPct = ((cur - prev) / prev) * 100
            priceChange = {
              value: diffPct,
              formatted: diffPct >= 0 ? `+${diffPct.toFixed(1)}%` : `${diffPct.toFixed(1)}%`,
              isPositive: diffPct >= 0,
            }
          }
        }

        return {
          tokenId: id,
          owner,
          seller,
          price,
          priceEth,
          uri,
          metadata,
          isListed,
          lastSoldPrice,
          priceChange,
        }
      } catch {
        return null
      }
    })

    const batchResults = await Promise.all(batchPromises)

    for (const item of batchResults) {
      if (item === null) {
        stopped = true
        break
      }
      results.push(item)
    }

    currentId += BATCH_SIZE
  }

  return results
}

export interface FetchTokenResult {
  token: NftListing | null
  isNonExistent: boolean
  isRpcError: boolean
  errorMessage?: string
}

/**
 * Tải chi tiết một token (P0-8).
 */
export async function fetchToken(tokenId: number): Promise<FetchTokenResult> {
  const nft = nftContract()
  const mkt = mktContract()

  try {
    let owner: string
    try {
      owner = (await nft.ownerOf(tokenId)) as string
    } catch (err: unknown) {
      const errStr = String(err)
      if (
        errStr.includes('ERC721NonexistentToken') ||
        errStr.includes('invalid token ID') ||
        errStr.includes('owner query for nonexistent token') ||
        errStr.includes('revert')
      ) {
        return { token: null, isNonExistent: true, isRpcError: false }
      }
      return { token: null, isNonExistent: false, isRpcError: true, errorMessage: 'Không thể kết nối đến mạng RPC.' }
    }

    const [uri, listing, soldMap] = await Promise.all([
      nft.tokenURI(tokenId) as Promise<string>,
      mkt.listings(MYNFT_ADDRESS, tokenId) as Promise<{ seller: string; price: bigint }>,
      fetchSoldHistoryMap().catch(() => new Map()),
    ])

    const price = listing.price ?? 0n
    const seller = price > 0n ? listing.seller : null
    const metadata = await fetchMetadataCached(uri)
    const isListed = price > 0n
    const priceEth = isListed ? formatEther(price) : '0'

    const soldData = soldMap.get(tokenId)
    const lastSoldPrice = soldData?.lastPriceEth ?? null
    let priceChange: PriceChange | null = null

    if (isListed && lastSoldPrice) {
      const cur = Number(priceEth)
      const prev = Number(lastSoldPrice)
      if (prev > 0) {
        const diffPct = ((cur - prev) / prev) * 100
        priceChange = {
          value: diffPct,
          formatted: diffPct >= 0 ? `+${diffPct.toFixed(1)}%` : `${diffPct.toFixed(1)}%`,
          isPositive: diffPct >= 0,
        }
      }
    }

    return {
      token: {
        tokenId,
        owner,
        seller,
        price,
        priceEth,
        uri,
        metadata,
        isListed,
        lastSoldPrice,
        priceChange,
      },
      isNonExistent: false,
      isRpcError: false,
    }
  } catch (e) {
    return {
      token: null,
      isNonExistent: false,
      isRpcError: true,
      errorMessage: (e as Error)?.message || 'Lỗi đọc dữ liệu blockchain',
    }
  }
}

/**
 * Đọc cấu hình sàn từ contract.
 */
export interface MarketplaceConfig {
  owner: string
  feeBps: bigint
  feePercent: string
  paused: boolean
}

let cachedConfig: MarketplaceConfig | null = null
let configLastFetched = 0

export async function fetchMarketplaceConfig(force = false): Promise<MarketplaceConfig> {
  const now = Date.now()
  if (!force && cachedConfig && now - configLastFetched < 30000) {
    return cachedConfig
  }

  try {
    const mkt = mktContract()
    const [owner, feeBps, paused] = await Promise.all([
      mkt.owner() as Promise<string>,
      mkt.feeBps() as Promise<bigint>,
      mkt.paused() as Promise<boolean>,
    ])

    const bpsNum = Number(feeBps)
    const feePercent = `${(bpsNum / 100).toFixed(1)}%`

    cachedConfig = { owner, feeBps, feePercent, paused }
    configLastFetched = now
    return cachedConfig
  } catch {
    return cachedConfig || {
      owner: '',
      feeBps: 250n,
      feePercent: '2.5%',
      paused: false,
    }
  }
}

/**
 * Ước tính phí gas cho giao dịch mua tác phẩm
 */
export async function estimateBuyGas(
  tokenId: number,
  priceWei: bigint,
  signerOrProvider?: unknown
): Promise<{ gasUnits: bigint; estimatedFeeEth: string }> {
  try {
    const mkt = mktContract(signerOrProvider)
    const provider = getProvider(signerOrProvider)

    const [gasEst, feeData] = await Promise.all([
      mkt.buyItem.estimateGas(MYNFT_ADDRESS, tokenId, { value: priceWei }).catch(() => 85000n),
      provider.getFeeData().catch(() => null),
    ])

    const gasPrice = feeData?.gasPrice ?? 2000000000n
    const totalWei = gasEst * gasPrice

    return {
      gasUnits: gasEst,
      estimatedFeeEth: formatEther(totalWei),
    }
  } catch {
    return {
      gasUnits: 85000n,
      estimatedFeeEth: '0.00017',
    }
  }
}

/**
 * Quét sự kiện on-chain gần nhất cho thanh ticker
 */
export async function fetchMarketRecentEvents(limit = 12): Promise<OnChainEvent[]> {
  const mkt = mktContract()
  const provider = getProvider()

  try {
    const currentBlock = await provider.getBlockNumber()
    const fromBlock = Math.max(DEPLOY_BLOCK, currentBlock - 12000)

    const [listedLogs, soldLogs, cancelLogs] = await Promise.all([
      mkt.queryFilter(mkt.filters.ItemListed(), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.ItemSold(), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.ListingCancelled(), fromBlock, currentBlock).catch(() => [] as Log[]),
    ])

    const allEvents: OnChainEvent[] = []

    for (const log of listedLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const tokenId = Number(parsed.args[1])
        const priceEth = formatEther(parsed.args[2])
        allEvents.push({
          name: 'ItemListed',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { tokenId, priceEth, seller: parsed.args[0] },
          summary: `Niêm yết Lot ${String(tokenId + 1).padStart(3, '0')} giá ${priceEth} ETH`,
        })
      }
    }

    for (const log of soldLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const tokenId = Number(parsed.args[1])
        const priceEth = formatEther(parsed.args[3])
        allEvents.push({
          name: 'ItemSold',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { tokenId, priceEth, buyer: parsed.args[0] },
          summary: `Khớp lệnh Lot ${String(tokenId + 1).padStart(3, '0')} giá ${priceEth} ETH`,
        })
      }
    }

    for (const log of cancelLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const tokenId = Number(parsed.args[1])
        allEvents.push({
          name: 'ListingCancelled',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { tokenId, seller: parsed.args[0] },
          summary: `Hủy niêm yết Lot ${String(tokenId + 1).padStart(3, '0')}`,
        })
      }
    }

    allEvents.sort((a, b) => b.blockNumber - a.blockNumber)
    return allEvents.slice(0, limit)
  } catch {
    return []
  }
}

/**
 * Quét sự kiện của một Token cụ thể (Provenance).
 */
export async function fetchTokenProvenance(tokenId: number): Promise<OnChainEvent[]> {
  const nft = nftContract()
  const mkt = mktContract()
  const provider = getProvider()

  try {
    const currentBlock = await provider.getBlockNumber()
    const fromBlock = Math.max(DEPLOY_BLOCK, currentBlock - 15000)

    const [transferLogs, listedLogs, soldLogs] = await Promise.all([
      nft.queryFilter(nft.filters.Transfer(null, null, tokenId), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.ItemListed(null, MYNFT_ADDRESS, tokenId), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.ItemSold(null, MYNFT_ADDRESS, tokenId), fromBlock, currentBlock).catch(() => [] as Log[]),
    ])

    const events: OnChainEvent[] = []

    for (const log of transferLogs) {
      const parsed = nft.interface.parseLog(log)
      if (parsed) {
        const from = parsed.args[0] as string
        const to = parsed.args[1] as string
        const isMint = from === '0x0000000000000000000000000000000000000000'
        events.push({
          name: isMint ? 'Minted' : 'Transfer',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { from, to },
          summary: isMint ? 'Đúc tác phẩm lần đầu' : `Chuyển quyền sở hữu tới ví ${to.slice(0, 6)}…${to.slice(-4)}`,
        })
      }
    }

    for (const log of listedLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const priceEth = formatEther(parsed.args[2])
        events.push({
          name: 'ItemListed',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { priceEth },
          summary: `Niêm yết bán với giá ${priceEth} ETH`,
        })
      }
    }

    for (const log of soldLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const priceEth = formatEther(parsed.args[3])
        events.push({
          name: 'ItemSold',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { priceEth },
          summary: `Được mua với giá ${priceEth} ETH`,
        })
      }
    }

    events.sort((a, b) => b.blockNumber - a.blockNumber)
    return events
  } catch {
    return []
  }
}

/**
 * Quét lịch sử giá cho biểu đồ đường của tác phẩm (chỉ từ ItemSold thật)
 */
export async function fetchTokenPriceHistory(tokenId: number): Promise<PriceHistoryPoint[]> {
  const mkt = mktContract()
  const provider = getProvider()

  try {
    const currentBlock = await provider.getBlockNumber()
    const fromBlock = Math.max(DEPLOY_BLOCK, currentBlock - 20000)
    const soldLogs = await mkt.queryFilter(mkt.filters.ItemSold(null, MYNFT_ADDRESS, tokenId), fromBlock, currentBlock).catch(() => [] as Log[])

    const points: PriceHistoryPoint[] = []

    for (const log of soldLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        points.push({
          blockNumber: log.blockNumber,
          priceEth: Number(formatEther(parsed.args[3])),
          txHash: log.transactionHash,
        })
      }
    }

    // Xếp theo block tăng dần (từ quá khứ đến hiện tại để vẽ biểu đồ)
    points.sort((a, b) => a.blockNumber - b.blockNumber)
    return points
  } catch {
    return []
  }
}

/**
 * Quét sự kiện quản trị sàn
 */
export async function fetchAdminEvents(limit = 10): Promise<OnChainEvent[]> {
  const mkt = mktContract()
  const provider = getProvider()

  try {
    const currentBlock = await provider.getBlockNumber()
    const fromBlock = Math.max(DEPLOY_BLOCK, currentBlock - 15000)

    const [feeLogs, pauseLogs, unpauseLogs, withdrawLogs] = await Promise.all([
      mkt.queryFilter(mkt.filters.FeeUpdated(), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.Paused(), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.Unpaused(), fromBlock, currentBlock).catch(() => [] as Log[]),
      mkt.queryFilter(mkt.filters.FeesWithdrawn(), fromBlock, currentBlock).catch(() => [] as Log[]),
    ])

    const events: OnChainEvent[] = []

    for (const log of feeLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const feeBps = Number(parsed.args[0])
        events.push({
          name: 'FeeUpdated',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { feeBps },
          summary: `Cập nhật phí sàn thành ${(feeBps / 100).toFixed(1)}% (${feeBps} bps)`,
        })
      }
    }

    for (const log of pauseLogs) {
      events.push({
        name: 'Paused',
        blockNumber: log.blockNumber,
        txHash: log.transactionHash,
        args: {},
        summary: 'Tạm dừng hoạt động sàn giao dịch',
      })
    }

    for (const log of unpauseLogs) {
      events.push({
        name: 'Unpaused',
        blockNumber: log.blockNumber,
        txHash: log.transactionHash,
        args: {},
        summary: 'Mở lại hoạt động sàn giao dịch',
      })
    }

    for (const log of withdrawLogs) {
      const parsed = mkt.interface.parseLog(log)
      if (parsed) {
        const amountEth = formatEther(parsed.args[1])
        events.push({
          name: 'FeesWithdrawn',
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
          args: { amountEth },
          summary: `Rút ${amountEth} ETH phí sàn về ví chủ sở hữu`,
        })
      }
    }

    events.sort((a, b) => b.blockNumber - a.blockNumber)
    return events.slice(0, limit)
  } catch {
    return []
  }
}
