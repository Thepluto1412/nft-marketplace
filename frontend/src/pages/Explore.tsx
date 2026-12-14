import { useEffect, useState, useCallback, useRef, useLayoutEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { parseEther } from 'ethers'
import {
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ExternalLink,
  AlertTriangle,
  LayoutGrid,
  Table2,
  RefreshCw,
  HelpCircle,
  SlidersHorizontal,
  X,
  Sparkles,
  Tag,
  TrendingUp,
  ArrowRight,
  Layers,
} from 'lucide-react'
import {
  dataSource,
  type ActivityEvent,
  type ActivityType,
  type NftItem,
  type SyncProgress,
} from '../data'
import { addrLink, txLink } from '../chain/networks'
import { decodeErrorText } from '../chain/errors'
import { splitFee } from '../lib/fee'
import { embeddedImageSrc, formatEth, formatEthExact, formatLot, getAttr, shortAddr, timeAgo } from '../lib/format'
import { localizeNftDescription, localizeRegion } from '../lib/contentI18n'
import {
  CATEGORIES,
  categoryInfo,
  categoryLabel,
  categoryOf,
  parseCategoryParam,
  type CategoryId,
} from '../lib/categories'
import { dedupeSaleTransfers } from '../lib/activity'
import { useI18n, type TranslateFn } from '../i18n'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useWallet } from '../context/WalletContext'
import GenerativeArt from '../components/GenerativeArt'
import HiddenArtPlaceholder from '../components/HiddenArtPlaceholder'
import ActionPanel from '../components/ActionPanel'
import ModalDialog from '../components/ModalDialog'
import Pagination, { usePageParam } from '../components/Pagination'

const GRID_PAGE_SIZE = 12
const TABLE_PAGE_SIZE = 25

type StatusFilter = 'active' | 'all' | 'invalid'
type SortOption = 'price_asc' | 'price_desc' | 'recent' | 'recent_asc' | 'lot' | 'lot_desc'
type ViewMode = 'table' | 'grid'

interface PriceFlashInfo {
  direction: 'up' | 'down'
  expiresAt: number
}

function parseSafeEthWei(raw: string | null): bigint | null {
  if (!raw || !raw.trim()) return null
  try {
    const val = parseEther(raw.trim())
    return val >= 0n ? val : null
  } catch {
    return null
  }
}

function EventTypeIcon({ type }: { type: ActivityType }) {
  if (type === 'sale') {
    return <TrendingUp size={13} className="text-[var(--up)] shrink-0" aria-hidden="true" />
  }
  if (type === 'list') {
    return <Tag size={13} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
  }
  if (type === 'cancel') {
    return <X size={13} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
  }
  if (type === 'mint') {
    return <Sparkles size={13} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
  }
  return <ArrowRight size={13} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
}

function formatShortEventLabel(evt: ActivityEvent, t: TranslateFn): string {
  const lot = formatLot(evt.tokenId)
  if (evt.type === 'sale') return t('explore.exploreShortSale', { lot })
  if (evt.type === 'list') return t('explore.exploreShortList', { lot })
  if (evt.type === 'cancel') return t('explore.exploreShortCancel', { lot })
  if (evt.type === 'mint') return t('explore.exploreShortMint', { lot })
  return t('explore.exploreShortTransfer', { lot })
}

function ArtworkThumb({ token }: { token: NftItem }) {
  const [imgErr, setImgErr] = useState(false)
  if (token.hidden) return <HiddenArtPlaceholder compact />
  const rawImage = embeddedImageSrc(token.meta?.image)

  if (!rawImage || imgErr) {
    return <GenerativeArt tokenId={token.tokenId} />
  }
  return (
    <img
      src={rawImage}
      alt={token.meta?.name || token.lot}
      loading="lazy"
      onError={() => setImgErr(true)}
      className="w-full h-full object-cover"
    />
  )
}

export default function Explore() {
  const { lang, t, formatDate } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { address } = useWallet()
  const { feeBps, feePercent } = useMarketplaceConfig()

  const [tokens, setTokens] = useState<NftItem[]>([])
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [listTimestampByKey, setListTimestampByKey] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [buyShortcutTick, setBuyShortcutTick] = useState(0)

  // Chuyển động §9
  const [animateFirstRows, setAnimateFirstRows] = useState(false)
  const hasPlayedInitialStaggerRef = useRef(false)
  const prevPricesRef = useRef<Map<number, bigint>>(new Map())
  const [priceFlashes, setPriceFlashes] = useState<Map<number, PriceFlashInfo>>(new Map())
  const seenEventKeysRef = useRef<Set<string> | null>(null)
  const [newEventKeys, setNewEventKeys] = useState<Set<string>>(new Set())

  // Vạch chọn 3px cobalt trượt theo dòng
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map())
  const [indicatorStyle, setIndicatorStyle] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 52,
    visible: false,
  })

  // Đọc bộ lọc & sắp xếp từ query string (/?sort=price_asc&min=0.001...)
  const rawStatus = searchParams.get('status')
  const statusFilter: StatusFilter =
    rawStatus === 'all' || rawStatus === 'invalid' ? rawStatus : 'active'

  const minEthStr = searchParams.get('min') ?? ''
  const maxEthStr = searchParams.get('max') ?? ''
  const mineOnly = searchParams.get('mine') === '1'
  const query = searchParams.get('q') ?? ''
  const categoryFilter = parseCategoryParam(searchParams.get('category'))

  const rawSort = searchParams.get('sort')
  const sortOption: SortOption =
    rawSort === 'price_desc' ||
    rawSort === 'recent' ||
    rawSort === 'recent_asc' ||
    rawSort === 'lot' ||
    rawSort === 'lot_desc'
      ? rawSort
      : 'price_asc'

  const viewMode: ViewMode = searchParams.get('view') === 'table' ? 'table' : 'grid'

  const updateQueryParam = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams)
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === '') {
          next.delete(k)
        } else {
          next.set(k, v)
        }
      }
      // Đổi bộ lọc, sắp xếp, tìm kiếm hay chế độ xem thì về trang 1
      next.delete('page')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams()
    if (viewMode === 'table') next.set('view', 'table')
    setSearchParams(next, { replace: true })
  }, [setSearchParams, viewMode])

  // Tải dữ liệu thật từ DataSource
  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    setError(null)
    try {
      const [listingPage, allRecentEvents] = await Promise.all([
        dataSource.getListings({ status: 'all' }),
        dataSource.getActivity({ limit: 80 }),
      ])

      const tokenData = listingPage.items

      // Phát hiện thay đổi giá khi làm mới (§9: nháy nền 900ms + ▲/▼ 3 giây)
      if (isSilent && prevPricesRef.current.size > 0) {
        const now = Date.now()
        const nextFlashes = new Map<number, PriceFlashInfo>()
        for (const item of tokenData) {
          const prevPrice = prevPricesRef.current.get(item.tokenId)
          const curPrice = item.listing?.priceWei
          if (prevPrice !== undefined && curPrice !== undefined && curPrice !== prevPrice) {
            nextFlashes.set(item.tokenId, {
              direction: curPrice > prevPrice ? 'up' : 'down',
              expiresAt: now + 3000,
            })
          }
        }
        if (nextFlashes.size > 0) {
          setPriceFlashes(nextFlashes)
          setTimeout(() => {
            setPriceFlashes(new Map())
          }, 3050)
        }
      }

      const nextPriceMap = new Map<number, bigint>()
      for (const item of tokenData) {
        if (item.listing) nextPriceMap.set(item.tokenId, item.listing.priceWei)
      }
      prevPricesRef.current = nextPriceMap

      // Map thời gian niêm yết thật theo (tokenId:block)
      const tsMap = new Map<string, number>()
      for (const evt of allRecentEvents) {
        if (evt.type === 'list' && evt.timestamp != null) {
          tsMap.set(`${evt.tokenId}:${evt.block}`, evt.timestamp)
        }
      }
      setListTimestampByKey(tsMap)

      // 8 event gần nhất (gộp transfer trùng tx với sale) + phát hiện event mới trượt vào (§9)
      const top8 = dedupeSaleTransfers(allRecentEvents).slice(0, 8)
      if (seenEventKeysRef.current !== null) {
        const freshKeys = new Set<string>()
        for (const evt of top8) {
          const k = `${evt.txHash}:${evt.logIndex}`
          if (!seenEventKeysRef.current.has(k)) {
            freshKeys.add(k)
          }
        }
        if (freshKeys.size > 0) {
          setNewEventKeys(freshKeys)
          setTimeout(() => {
            setNewEventKeys(new Set())
          }, 900)
        }
      }
      seenEventKeysRef.current = new Set(top8.map((e) => `${e.txHash}:${e.logIndex}`))

      setTokens(tokenData)
      setEvents(top8)

      if (!hasPlayedInitialStaggerRef.current && tokenData.length > 0) {
        hasPlayedInitialStaggerRef.current = true
        setAnimateFirstRows(true)
        setTimeout(() => {
          setAnimateFirstRows(false)
        }, 600)
      }
    } catch (err) {
      if (!isSilent) {
        setError(decodeErrorText(err))
      }
    } finally {
      if (!isSilent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    document.title = t('explore.explorePageTitle')
  }, [t])

  useEffect(() => {
    const unsubProgress = dataSource.onSyncProgress((p) => setSyncProgress(p))
    void loadData(false)
    const unsubData = dataSource.subscribe(() => {
      void loadData(true)
    })

    return () => {
      unsubProgress()
      unsubData()
    }
  }, [loadData])

  // Lọc và sắp xếp
  const minWei = useMemo(() => parseSafeEthWei(minEthStr), [minEthStr])
  const maxWei = useMemo(() => parseSafeEthWei(maxEthStr), [maxEthStr])

  const tokensBeforeCategory = useMemo(() => {
    const qLower = query.trim().toLowerCase()
    const addrLower = address?.toLowerCase() ?? null

    return tokens
      .filter((t) => {
        if (statusFilter === 'active') return t.listing?.status === 'active'
        if (statusFilter === 'invalid') {
          return t.listing?.status === 'stale' || t.listing?.status === 'unapproved'
        }
        return true
      })
      .filter((t) => {
        if (mineOnly) {
          if (!addrLower) return false
          return (
            t.owner.toLowerCase() === addrLower ||
            t.listing?.seller.toLowerCase() === addrLower
          )
        }
        return true
      })
      .filter((t) => {
        if (minWei !== null && (!t.listing || t.listing.priceWei < minWei)) return false
        if (maxWei !== null && (!t.listing || t.listing.priceWei > maxWei)) return false
        return true
      })
      .filter((t) => {
        if (!qLower) return true
        return (
          t.meta?.name?.toLowerCase().includes(qLower) ||
          t.lot.toLowerCase().includes(qLower) ||
          String(t.tokenId).includes(qLower) ||
          t.owner.toLowerCase().includes(qLower) ||
          t.listing?.seller.toLowerCase().includes(qLower)
        )
      })
  }, [tokens, statusFilter, mineOnly, address, minWei, maxWei, query])

  const categoryCounts = useMemo(() => {
    const counts = new Map<CategoryId, number>()
    for (const c of CATEGORIES) counts.set(c.id, 0)
    for (const t of tokensBeforeCategory) {
      const cat = categoryOf(t.meta)
      counts.set(cat, (counts.get(cat) ?? 0) + 1)
    }
    return counts
  }, [tokensBeforeCategory])

  const filteredTokens = useMemo(() => {
    const base =
      categoryFilter === null
        ? tokensBeforeCategory
        : tokensBeforeCategory.filter((t) => categoryOf(t.meta) === categoryFilter)

    return [...base].sort((a, b) => {
      if (sortOption === 'price_asc' || sortOption === 'price_desc') {
        const pa = a.listing?.priceWei
        const pb = b.listing?.priceWei
        if (pa === undefined && pb === undefined) return a.tokenId - b.tokenId
        if (pa === undefined) return 1
        if (pb === undefined) return -1
        if (pa !== pb) {
          return sortOption === 'price_asc' ? (pa < pb ? -1 : 1) : pa > pb ? -1 : 1
        }
        return a.tokenId - b.tokenId
      }
      if (sortOption === 'recent' || sortOption === 'recent_asc') {
        const ba = a.listing?.listedAtBlock ?? -1
        const bb = b.listing?.listedAtBlock ?? -1
        if (ba === -1 && bb === -1) return a.tokenId - b.tokenId
        if (ba === -1) return 1
        if (bb === -1) return -1
        if (ba !== bb) return sortOption === 'recent' ? bb - ba : ba - bb
        return a.tokenId - b.tokenId
      }
      if (sortOption === 'lot_desc') {
        return b.tokenId - a.tokenId
      }
      return a.tokenId - b.tokenId
    })
  }, [tokensBeforeCategory, categoryFilter, sortOption])

  // Phân trang phía trình duyệt trên filteredTokens (12/trang cho lưới, 25/trang cho bảng)
  const listTopRef = useRef<HTMLElement>(null)
  const pageSize = viewMode === 'table' ? TABLE_PAGE_SIZE : GRID_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(filteredTokens.length / pageSize))
  const [page, setPage] = usePageParam(loading ? undefined : totalPages, {
    scrollTargetRef: listTopRef,
  })

  // Nếu từ khóa tìm kiếm hoặc bộ lọc trên URL đổi từ ngoài (ví dụ ô tìm kiếm ở Navbar), về trang 1
  const filterSignature = `${statusFilter}|${minEthStr}|${maxEthStr}|${mineOnly ? '1' : '0'}|${query}|${categoryFilter ?? ''}|${sortOption}|${viewMode}`
  const prevFilterSigRef = useRef(filterSignature)
  useEffect(() => {
    if (prevFilterSigRef.current !== filterSignature) {
      prevFilterSigRef.current = filterSignature
      setPage(1, { scroll: false, replace: true })
    }
  }, [filterSignature, setPage])

  const pagedTokens = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredTokens.slice(start, start + pageSize)
  }, [filteredTokens, page, pageSize])

  // Khóa "góc nhìn" do người dùng điều khiển: trang, bộ lọc, sắp xếp, tìm kiếm, chế độ xem
  const viewKey = `${page}|${filterSignature}`
  const prevViewKeyRef = useRef<string | null>(null)

  // Giữ NFT đang chọn hợp lệ:
  // - Người dùng đổi trang, bộ lọc, sắp xếp, tìm kiếm hay chế độ xem: NFT đang chọn không thuộc trang mới
  //   thì chọn dòng đầu trang.
  // - Dữ liệu realtime làm mới: giữ NFT đang chọn nếu nó vẫn còn trong danh sách đã lọc, kể cả khi bị đẩy
  //   sang trang khác, để khung kiểm tra và hộp thoại mua không bị đặt lại.
  useEffect(() => {
    const viewChanged = prevViewKeyRef.current !== viewKey
    prevViewKeyRef.current = viewKey
    setSelectedTokenId((prev) => {
      if (prev !== null) {
        const keep = viewChanged
          ? pagedTokens.some((t) => t.tokenId === prev)
          : filteredTokens.some((t) => t.tokenId === prev)
        if (keep) return prev
      }
      return pagedTokens[0]?.tokenId ?? null
    })
  }, [viewKey, pagedTokens, filteredTokens])

  const selectedToken = useMemo(
    () => filteredTokens.find((t) => t.tokenId === selectedTokenId) ?? null,
    [filteredTokens, selectedTokenId],
  )

  const showSellerColumn = useMemo(() => {
    const sellers = new Set<string>()
    for (const t of filteredTokens) {
      const addr = (t.listing ? t.listing.seller : t.owner).toLowerCase()
      sellers.add(addr)
      if (sellers.size >= 2) return true
    }
    return false
  }, [filteredTokens])

  // Cập nhật vị trí vạch chọn 3px cobalt trượt mượt (§9: transform 180ms)
  useLayoutEffect(() => {
    if (viewMode !== 'table' || selectedTokenId === null) {
      setIndicatorStyle((s) => (s.visible ? { ...s, visible: false } : s))
      return
    }
    const rowEl = rowRefs.current.get(selectedTokenId)
    const tbodyEl = tbodyRef.current
    if (!rowEl || !tbodyEl) {
      setIndicatorStyle((s) => (s.visible ? { ...s, visible: false } : s))
      return
    }
    setIndicatorStyle({
      top: rowEl.offsetTop,
      height: rowEl.offsetHeight,
      visible: true,
    })
  }, [selectedTokenId, pagedTokens, viewMode])

  // Phím tắt Bàn giao dịch: J / K / Enter / B / Esc / ?
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return

      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const isInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable)

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false)
          return
        }
        if (mobileFiltersOpen) {
          setMobileFiltersOpen(false)
          return
        }
        if (drawerOpen) {
          setDrawerOpen(false)
          return
        }
        return
      }

      if (isInput || shortcutsOpen || mobileFiltersOpen) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen((v) => !v)
        return
      }

      if (pagedTokens.length === 0) return

      if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedTokenId((prev) => {
          const idx = prev === null ? -1 : pagedTokens.findIndex((t) => t.tokenId === prev)
          // NFT đang chọn không nằm trong trang này (bị dữ liệu realtime đẩy sang trang khác): về dòng đầu trang
          if (idx === -1) return pagedTokens[0].tokenId
          const nextIdx = Math.min(pagedTokens.length - 1, idx + 1)
          return pagedTokens[nextIdx].tokenId
        })
      } else if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedTokenId((prev) => {
          const idx = prev === null ? -1 : pagedTokens.findIndex((t) => t.tokenId === prev)
          if (idx === -1) return pagedTokens[0].tokenId
          const prevIdx = Math.max(0, idx - 1)
          return pagedTokens[prevIdx].tokenId
        })
      } else if (e.key === 'Enter' && selectedTokenId !== null && !target?.closest('button, a')) {
        e.preventDefault()
        navigate(`/item/${selectedTokenId}`)
      } else if ((e.key === 'b' || e.key === 'B') && selectedTokenId !== null) {
        e.preventDefault()
        setBuyShortcutTick((n) => n + 1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pagedTokens, selectedTokenId, navigate, drawerOpen, mobileFiltersOpen, shortcutsOpen])

  const toggleColumnSort = (column: 'lot' | 'price' | 'recent') => {
    if (column === 'lot') {
      updateQueryParam({ sort: sortOption === 'lot' ? 'lot_desc' : 'lot' })
    } else if (column === 'price') {
      updateQueryParam({ sort: sortOption === 'price_asc' ? 'price_desc' : 'price_asc' })
    } else {
      updateQueryParam({ sort: sortOption === 'recent' ? 'recent_asc' : 'recent' })
    }
  }

  const getAriaSort = (column: 'lot' | 'price' | 'recent'): 'ascending' | 'descending' | 'none' => {
    if (column === 'lot') {
      if (sortOption === 'lot') return 'ascending'
      if (sortOption === 'lot_desc') return 'descending'
      return 'none'
    }
    if (column === 'price') {
      if (sortOption === 'price_asc') return 'ascending'
      if (sortOption === 'price_desc') return 'descending'
      return 'none'
    }
    if (sortOption === 'recent') return 'descending'
    if (sortOption === 'recent_asc') return 'ascending'
    return 'none'
  }

  const renderSortIcon = (column: 'lot' | 'price' | 'recent') => {
    const dir = getAriaSort(column)
    if (dir === 'ascending') return <ArrowUp size={12} className="text-[var(--accent)]" aria-hidden="true" />
    if (dir === 'descending') return <ArrowDown size={12} className="text-[var(--accent)]" aria-hidden="true" />
    return <ArrowUpDown size={11} className="opacity-50" aria-hidden="true" />
  }

  const hasActiveFilters =
    statusFilter !== 'active' ||
    categoryFilter !== null ||
    Boolean(minEthStr) ||
    Boolean(maxEthStr) ||
    mineOnly ||
    Boolean(query) ||
    sortOption !== 'price_asc'

  const activeFilterCount =
    (statusFilter !== 'active' ? 1 : 0) +
    (categoryFilter !== null ? 1 : 0) +
    (minEthStr || maxEthStr ? 1 : 0) +
    (mineOnly ? 1 : 0) +
    (sortOption !== 'price_asc' ? 1 : 0)

  const handleSelectItem = (tokenId: number, openDrawerOnCompact = false) => {
    setSelectedTokenId(tokenId)
    if (openDrawerOnCompact) {
      setDrawerOpen(true)
    }
  }

  // Nội dung Inspector (dùng chung cho cột 360px ≥1280px, drawer 768–1279px, bottom sheet <768px)
  const renderInspectorBody = (item: NftItem | null) => {
    if (!item) {
      return (
        <div className="p-6 text-center text-xs text-[var(--muted)] space-y-2">
          <p>{t('explore.exploreInspectorEmpty')}</p>
        </div>
      )
    }

    const isSellerSelf = Boolean(
      address &&
        ((item.listing && item.listing.seller.toLowerCase() === address.toLowerCase()) ||
          (!item.listing && item.owner.toLowerCase() === address.toLowerCase())),
    )
    const partyAddress = item.listing ? item.listing.seller : item.owner
    const partyHref = addrLink(partyAddress)
    const feeSplit =
      item.listing && feeBps !== null ? splitFee(item.listing.priceWei, feeBps) : null
    const region = localizeRegion(getAttr(item.meta, 'Vùng cảm hứng'), lang)

    return (
      <div className="flex flex-col">
        {/* Điểm nhấn duy nhất (§8b): Tranh nền bone sát mép 360px, sáng 100%, không padding/viền/gradient/bóng */}
        <div className="aspect-square w-full bg-[#E7E3D8] overflow-hidden shrink-0">
          <ArtworkThumb token={item} />
        </div>

        {/* Thông tin & Tách phí & ActionPanel */}
        <div className="p-4 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-sans font-semibold text-lg text-[var(--text)] line-clamp-2 break-words">
                {item.meta?.name || item.lot}
              </h2>
              <div className="text-xs text-[var(--muted)] mt-0.5">
                {region ? `${region}, ${item.lot}` : item.lot}
              </div>
            </div>

            {item.listing?.status === 'active' ? (
              <span className="badge badge-accent shrink-0">{t('explore.exploreListed')}</span>
            ) : item.listing?.status === 'suspended' ? (
              <span className="badge badge-warn shrink-0" title={t('explore.exploreSuspendedNote')}>
                {t('explore.exploreSuspended')}
              </span>
            ) : item.listing?.status === 'unverified' ? (
              <span className="badge badge-warn shrink-0" title={t('explore.exploreUnverifiedNote')}>
                {t('explore.exploreUnverified')}
              </span>
            ) : item.listing ? (
              <span className="badge badge-warn shrink-0">{t('explore.exploreInvalidBadge')}</span>
            ) : (
              <span className="badge shrink-0">{t('explore.exploreUnlistedBadge')}</span>
            )}
          </div>

          {item.meta?.description && (
            <p className="text-xs text-[var(--muted)] line-clamp-2 leading-relaxed">
              {localizeNftDescription(item.meta.description, lang)}
            </p>
          )}

          {/* Người bán / Chủ sở hữu */}
          <div className="flex items-center justify-between text-xs py-2 border-y border-[var(--hairline)]">
            <span className="text-[var(--muted)]">
              {item.listing ? t('explore.exploreInspectorSeller') : t('explore.exploreInspectorOwner')}
            </span>
            <div className="flex items-center gap-1.5">
              {partyHref ? (
                <a
                  href={partyHref}
                  target="_blank"
                  rel="noreferrer"
                  className="tabular font-mono text-[var(--text)] hover:text-[var(--accent)] inline-flex items-center gap-1"
                >
                  <span>{shortAddr(partyAddress)}</span>
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              ) : (
                <span className="tabular font-mono text-[var(--text)]">
                  {shortAddr(partyAddress)}
                </span>
              )}
              {isSellerSelf && <span className="badge badge-accent">{t('explore.exploreYouBadge')}</span>}
            </div>
          </div>

          {/* Tách phí bằng lib/fee.ts (KHÔNG có dòng Ước tính gas) */}
          <div className="bg-[var(--raised)] border border-[var(--hairline)] rounded-[6px] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">{t('explore.explorePriceLabel')}</span>
              <span
                className="tabular font-mono font-semibold text-[var(--text)]"
                title={item.listing ? `${item.listing.priceWei.toString()} wei` : undefined}
              >
                {item.listing ? `${formatEth(item.listing.priceWei)} ETH` : '—'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">
                {t('explore.exploreFeeLabel', { percent: feePercent })}
              </span>
              <span className="tabular font-mono text-[var(--muted)]">
                {feeSplit ? `${formatEthExact(feeSplit.feeWei)} ETH` : '—'}
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--hairline)]">
              <span className="text-[var(--muted)]">{t('explore.exploreInspectorSellerReceives')}</span>
              <span className="tabular font-mono text-[var(--text)] font-medium">
                {feeSplit ? `${formatEthExact(feeSplit.sellerWei)} ETH` : '—'}
              </span>
            </div>
          </div>

          {/* Component ActionPanel dùng chung (§7.3) */}
          <ActionPanel
            token={item}
            onSuccess={() => void loadData(true)}
            buyTrigger={buyShortcutTick}
          />

          <div className="text-center">
            <Link
              to={`/item/${item.tokenId}`}
              className="text-xs text-[var(--muted)] hover:text-[var(--accent)] transition-colors duration-180 inline-flex items-center gap-1 py-1"
            >
              <span>{t('explore.exploreViewDetailProfile')}</span>
              <ExternalLink size={11} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* 8 event gần nhất toàn sàn */}
        <div className="border-t border-[var(--hairline)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--text)]">
              {t('explore.exploreRecentActivityHeading')}
            </h3>
            <Link
              to="/activity"
              className="text-xs text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
            >
              {t('explore.exploreViewAllActivity')}
            </Link>
          </div>

          {events.length === 0 ? (
            <p className="text-xs text-[var(--muted)] py-2">{t('explore.exploreNoEventsYet')}</p>
          ) : (
            <ul className="divide-y divide-[var(--hairline)] text-xs">
              {events.map((evt) => {
                const key = `${evt.txHash}:${evt.logIndex}`
                const isNew = newEventKeys.has(key)
                const href = txLink(evt.txHash)

                return (
                  <li
                    key={key}
                    className={`py-2 flex items-center justify-between gap-2 ${
                      isNew ? 'anim-event-in' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <EventTypeIcon type={evt.type} />
                      <Link
                        to={`/item/${evt.tokenId}`}
                        className="text-[var(--text)] hover:text-[var(--accent)] truncate"
                      >
                        {formatShortEventLabel(evt, t)}
                      </Link>
                      {isNew && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] anim-pulse-once shrink-0"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular font-mono text-[11px] text-[var(--muted)]">
                      {evt.priceWei !== undefined && (
                        <span className="text-[var(--text)]">{formatEth(evt.priceWei)} ETH</span>
                      )}
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          title={t('explore.exploreViewTxTitle', { hash: evt.txHash })}
                          className="text-[var(--muted)] hover:text-[var(--accent)] inline-flex items-center"
                        >
                          <ExternalLink size={11} aria-hidden="true" />
                          <span className="sr-only">{t('explore.exploreViewTxSr')}</span>
                        </a>
                      ) : (
                        <span title={evt.txHash}>{evt.txHash.slice(0, 6)}</span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-4 flex-1">
      <div className="xl:grid xl:grid-cols-[240px_minmax(0,1fr)_360px] xl:gap-5 xl:items-start">
        {/* =========================================================
            CỘT TRÁI (≥1280px): BỘ LỌC 240px
            ========================================================= */}
        <aside
          aria-label={t('explore.exploreAsideFilterAria')}
          className="hidden xl:block panel-surface p-4 space-y-5 sticky top-[72px]"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[var(--text)]">
              {t('explore.exploreFilterTitle')}
            </h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
              >
                {t('explore.exploreClearFilter')}
              </button>
            )}
          </div>

          {/* Trạng thái */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-[var(--muted)] mb-1">
              {t('explore.exploreStatusLabel')}
            </legend>
            {[
              { value: 'active' as const, label: t('explore.exploreStatusActive') },
              { value: 'all' as const, label: t('explore.exploreStatusAll') },
              { value: 'invalid' as const, label: t('explore.exploreInvalidBadge') },
            ].map((opt) => (
              <label
                key={opt.value}
                className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer py-0.5"
              >
                <input
                  type="radio"
                  name="desk-status"
                  value={opt.value}
                  checked={statusFilter === opt.value}
                  onChange={() =>
                    updateQueryParam({ status: opt.value === 'active' ? null : opt.value })
                  }
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </fieldset>

          {/* Danh mục */}
          <fieldset className="space-y-1.5 pt-2 border-t border-[var(--hairline)]">
            <legend className="text-xs font-medium text-[var(--muted)] mb-1">
              {t('explore.exploreCategoryLabel')}
            </legend>
            <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer py-0.5">
              <input
                type="radio"
                name="desk-category"
                value=""
                checked={categoryFilter === null}
                onChange={() => updateQueryParam({ category: null })}
                className="accent-[var(--accent)] cursor-pointer"
              />
              <span>{t('common.all')}</span>
            </label>
            {CATEGORIES.map((cat) => (
              <label
                key={cat.id}
                className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer py-0.5"
              >
                <input
                  type="radio"
                  name="desk-category"
                  value={cat.id}
                  checked={categoryFilter === cat.id}
                  onChange={() => updateQueryParam({ category: cat.id })}
                  className="accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="truncate">{categoryLabel(cat.id, lang)}</span>
              </label>
            ))}
          </fieldset>

          {/* Khoảng giá (ETH) */}
          <div className="space-y-2 pt-2 border-t border-[var(--hairline)]">
            <span className="block text-xs font-medium text-[var(--muted)]">
              {t('explore.explorePriceEthLabel')}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="filter-min-eth" className="sr-only">
                  {t('explore.exploreMinEthLabel')}
                </label>
                <input
                  id="filter-min-eth"
                  type="text"
                  inputMode="decimal"
                  placeholder={t('explore.exploreMinEthPlaceholder')}
                  value={minEthStr}
                  onChange={(e) => updateQueryParam({ min: e.target.value })}
                  className="w-full h-8 px-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label htmlFor="filter-max-eth" className="sr-only">
                  {t('explore.exploreMaxEthLabel')}
                </label>
                <input
                  id="filter-max-eth"
                  type="text"
                  inputMode="decimal"
                  placeholder={t('explore.exploreMaxEthPlaceholder')}
                  value={maxEthStr}
                  onChange={(e) => updateQueryParam({ max: e.target.value })}
                  className="w-full h-8 px-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </div>

          {/* Chỉ của tôi */}
          <div className="pt-2 border-t border-[var(--hairline)]">
            <label
              className={`flex items-center gap-2 text-xs ${
                address ? 'text-[var(--text)] cursor-pointer' : 'text-[var(--muted)] cursor-not-allowed opacity-60'
              }`}
            >
              <input
                type="checkbox"
                checked={mineOnly}
                disabled={!address}
                onChange={(e) => updateQueryParam({ mine: e.target.checked ? '1' : null })}
                className="accent-[var(--accent)] rounded cursor-pointer"
              />
              <span>{t('explore.exploreMineShort')}</span>
            </label>
            {!address && (
              <p className="text-xs text-[var(--muted)] mt-1">{t('explore.exploreMineConnectHint')}</p>
            )}
          </div>

          {/* Sắp xếp */}
          <div className="space-y-1.5 pt-2 border-t border-[var(--hairline)]">
            <label htmlFor="filter-sort" className="block text-xs font-medium text-[var(--muted)]">
              {t('explore.exploreSortLabel')}
            </label>
            <select
              id="filter-sort"
              value={sortOption}
              onChange={(e) =>
                updateQueryParam({
                  sort: e.target.value === 'price_asc' ? null : e.target.value,
                })
              }
              className="w-full h-9 px-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="price_asc">{t('explore.exploreSortPriceAsc')}</option>
              <option value="price_desc">{t('explore.exploreSortPriceDesc')}</option>
              <option value="recent">{t('explore.exploreSortRecent')}</option>
              <option value="lot">{t('explore.exploreSortLot')}</option>
              <option value="lot_desc">{t('explore.exploreSortLotDesc')}</option>
            </select>
          </div>
        </aside>

        {/* =========================================================
            CỘT GIỮA (1fr): BỘ LỌC (<1280px) + TOOLBAR + LƯỚI/BẢNG
            ========================================================= */}
        <section ref={listTopRef} aria-label={t('explore.exploreListSectionAria')} className="min-w-0 space-y-4">
          {/* < 768 px: Thanh gọn gồm nút Bộ lọc (mở bottom sheet) + Sắp xếp */}
          <div className="md:hidden flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              className="btn-secondary min-h-[40px] px-3 text-xs"
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>{t('explore.exploreFilterBtn')}</span>
              {activeFilterCount > 0 && (
                <span className="tabular font-mono px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-xs">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <select
              aria-label={t('explore.exploreSortAria')}
              value={sortOption}
              onChange={(e) =>
                updateQueryParam({
                  sort: e.target.value === 'price_asc' ? null : e.target.value,
                })
              }
              className="h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="price_asc">{t('explore.exploreSortPriceAsc')}</option>
              <option value="price_desc">{t('explore.exploreSortPriceDesc')}</option>
              <option value="recent">{t('explore.exploreSortRecent')}</option>
              <option value="lot">{t('explore.exploreSortLotSimple')}</option>
            </select>
          </div>

          {/* 768–1279 px: Bộ lọc dạng chip */}
          <div className="hidden md:flex xl:hidden panel-surface p-2.5 flex-wrap items-center gap-2">
            {[
              { value: 'active' as const, label: t('explore.exploreStatusActive') },
              { value: 'all' as const, label: t('explore.exploreStatusAll') },
              { value: 'invalid' as const, label: t('explore.exploreInvalidBadge') },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  updateQueryParam({ status: opt.value === 'active' ? null : opt.value })
                }
                className={`px-2.5 py-1.5 rounded-[6px] text-xs border transition-colors duration-180 cursor-pointer ${
                  statusFilter === opt.value
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                    : 'bg-[var(--raised)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {address && (
              <button
                type="button"
                onClick={() => updateQueryParam({ mine: mineOnly ? null : '1' })}
                className={`px-2.5 py-1.5 rounded-[6px] text-xs border transition-colors duration-180 cursor-pointer ${
                  mineOnly
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                    : 'bg-[var(--raised)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {t('explore.exploreMineShort')}
              </button>
            )}

            <div className="flex items-center gap-1.5 ml-auto">
              <input
                type="text"
                inputMode="decimal"
                placeholder="Min ETH"
                aria-label={t('explore.exploreMinEthLabel')}
                value={minEthStr}
                onChange={(e) => updateQueryParam({ min: e.target.value })}
                className="w-20 h-8 px-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
              />
              <span className="text-xs text-[var(--muted)]">–</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Max ETH"
                aria-label={t('explore.exploreMaxEthLabel')}
                value={maxEthStr}
                onChange={(e) => updateQueryParam({ max: e.target.value })}
                className="w-20 h-8 px-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
              />
              <select
                aria-label={t('explore.exploreSortAria')}
                value={sortOption}
                onChange={(e) =>
                  updateQueryParam({
                    sort: e.target.value === 'price_asc' ? null : e.target.value,
                  })
                }
                className="h-8 px-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
              >
                <option value="price_asc">{t('explore.exploreSortPriceAsc')}</option>
                <option value="price_desc">{t('explore.exploreSortPriceDesc')}</option>
                <option value="recent">{t('explore.exploreSortRecent')}</option>
                <option value="lot">{t('explore.exploreSortLotSimple')}</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-2 h-8 rounded-[6px] text-xs text-[var(--accent)] hover:bg-[var(--raised)] cursor-pointer"
                >
                  {t('explore.exploreClearFilter')}
                </button>
              )}
            </div>
          </div>

          {/* Thanh công cụ trên phòng tranh */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              {/* Chuyển Lưới | Bảng (ẩn dưới 768 px) */}
              <div
                role="group"
                aria-label={t('explore.exploreViewModeAria')}
                className="hidden md:inline-flex bg-[var(--panel)] border border-[var(--edge)] rounded-[6px] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => updateQueryParam({ view: null })}
                  aria-pressed={viewMode === 'grid'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs transition-colors duration-180 cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[var(--raised)] text-[var(--text)] font-medium'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <LayoutGrid size={14} aria-hidden="true" />
                  <span>{t('explore.exploreViewGridLabel')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateQueryParam({ view: 'table' })}
                  aria-pressed={viewMode === 'table'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs transition-colors duration-180 cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-[var(--raised)] text-[var(--text)] font-medium'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Table2 size={14} aria-hidden="true" />
                  <span>{t('explore.exploreViewTableLabel')}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-[var(--muted)] font-sans">
                <span>
                  {t(
                    filteredTokens.length === 1
                      ? 'explore.exploreResultsWord_one'
                      : 'explore.exploreResultsWord_other',
                    { count: filteredTokens.length },
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadData(false)}
                disabled={loading}
                aria-label={t('explore.exploreReloadAria')}
                className="btn-secondary h-8 px-2.5 text-xs"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
                <span className="hidden sm:inline">{t('common.refresh')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                aria-label={t('explore.exploreShortcutsBtnAria')}
                title={t('explore.exploreShortcutsTitle')}
                className="btn-secondary h-8 w-8 p-0 text-xs"
              >
                <HelpCircle size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Hàng chip danh mục ngang (cuộn ngang trên màn hẹp) */}
          <div
            role="group"
            aria-label={t('explore.exploreCatFilterAria')}
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
            <button
              type="button"
              aria-pressed={categoryFilter === null}
              onClick={() => updateQueryParam({ category: null })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs border whitespace-nowrap shrink-0 transition-colors duration-180 cursor-pointer ${
                categoryFilter === null
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                  : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Layers size={13} aria-hidden="true" />
              <span>{t('common.all')}</span>
              <span className="tabular font-mono text-[11px] opacity-80">
                {tokensBeforeCategory.length}
              </span>
            </button>

            {CATEGORIES.map((cat) => {
              const Icon = cat.icon
              const count = categoryCounts.get(cat.id) ?? 0
              const active = categoryFilter === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    updateQueryParam({ category: active ? null : cat.id })
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs border whitespace-nowrap shrink-0 transition-colors duration-180 cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                      : count === 0
                      ? 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] opacity-45 hover:opacity-75'
                      : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  <span>{categoryLabel(cat.id, lang)}</span>
                  <span className="tabular font-mono text-[11px] opacity-80">
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Nội dung chính: Loading / Error / Empty / Gallery Grid / Table */}
          {loading ? (
            <div className="panel-surface p-4 space-y-4">
              {syncProgress && (
                <div className="flex items-center justify-between text-xs font-mono text-[var(--muted)] pb-1">
                  <span>
                    {t('explore.exploreSyncProgress', {
                      from: syncProgress.fromBlock,
                      to: syncProgress.toBlock,
                      percent: syncProgress.percent,
                    })}
                  </span>
                </div>
              )}
              {viewMode === 'table' ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="h-[72px] w-full skeleton-shimmer rounded-[6px]" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4 sm:gap-5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                      <div className="aspect-square w-full skeleton-shimmer rounded-[4px]" />
                      <div className="h-4 w-3/4 skeleton-shimmer rounded-[4px]" />
                      <div className="h-3 w-1/2 skeleton-shimmer rounded-[4px]" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : error ? (
            <div className="panel-surface p-8 text-center space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-xs text-[var(--down)]">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{error}</span>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void loadData(false)}
                  className="btn-secondary text-xs"
                >
                  {t('common.retry')}
                </button>
              </div>
            </div>
          ) : filteredTokens.length === 0 ? (
            <div className="panel-surface p-12 text-center space-y-3">
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                fill="none"
                aria-hidden="true"
                className="mx-auto text-[var(--muted)]"
              >
                <rect x="4" y="4" width="36" height="36" rx="8" stroke="currentColor" strokeWidth="1.5" />
                <polygon points="22,12 31,22 22,32 13,22" stroke="var(--accent)" strokeWidth="1.5" />
              </svg>
              <p className="text-sm font-medium text-[var(--text)]">
                {hasActiveFilters
                  ? t('explore.exploreEmptyFilterTitle')
                  : t('explore.exploreEmptyNoneTitle')}
              </p>
              <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
                {hasActiveFilters
                  ? t('explore.exploreEmptyFilterDesc')
                  : t('explore.exploreEmptyNoneDesc')}
              </p>
              <div className="pt-1 flex justify-center gap-2">
                {hasActiveFilters && (
                  <button type="button" onClick={clearFilters} className="btn-secondary text-xs">
                    {t('explore.exploreClearFilter')}
                  </button>
                )}
                {address && (
                  <Link to="/portfolio" className="btn-primary text-xs">
                    {t('explore.exploreGoToPortfolioList')}
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Chế độ LƯỚI: mặc định trên mọi màn hình, và là chế độ duy nhất dưới 768 px */}
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-4 gap-y-6 sm:gap-x-5 sm:gap-y-7'
                    : 'grid grid-cols-2 gap-x-4 gap-y-6 md:hidden'
                }
              >
                {pagedTokens.map((token, idx) => {
                  const isSelected = selectedTokenId === token.tokenId
                  const isActive = token.listing?.status === 'active'
                  const isSuspended = token.listing?.status === 'suspended'
                  const isUnverified = token.listing?.status === 'unverified'
                  const isInvalid =
                    token.listing?.status === 'stale' || token.listing?.status === 'unapproved'
                  const name = token.meta?.name || token.lot
                  const region = localizeRegion(getAttr(token.meta, 'Vùng cảm hứng'), lang)
                  const cat = categoryInfo(categoryOf(token.meta), lang)
                  const CatIcon = cat.icon

                  return (
                    <button
                      key={token.tokenId}
                      type="button"
                      onClick={() => {
                        const isCompact = window.innerWidth < 1280
                        handleSelectItem(token.tokenId, isCompact)
                      }}
                      onDoubleClick={() => navigate(`/item/${token.tokenId}`)}
                      style={
                        animateFirstRows && idx < 12
                          ? { animationDelay: `${idx * 24}ms` }
                          : undefined
                      }
                      className={`group text-left bg-transparent border-0 p-0 rounded-[4px] cursor-pointer ${
                        animateFirstRows && idx < 12 ? 'anim-row-enter' : ''
                      }`}
                    >
                      {/* Tranh tự là khung (không nền thẻ, không viền thừa); chọn -> viền cobalt 2px */}
                      <div
                        className={`aspect-square w-full bg-[#E7E3D8] overflow-hidden rounded-[4px] transition-shadow duration-180 ${
                          isSelected
                            ? 'ring-2 ring-[var(--accent)]'
                            : 'group-hover:ring-1 group-hover:ring-[var(--edge)]'
                        }`}
                      >
                        <div className="w-full h-full brightness-[0.92] transition-transform duration-[250ms] ease-terminal group-hover:scale-[1.03]">
                          <ArtworkThumb token={token} />
                        </div>
                      </div>

                      {/* Nhãn bảo tàng */}
                      <div className="pt-2.5 space-y-0.5 min-w-0">
                        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline gap-x-2 gap-y-0.5 min-w-0">
                          <span
                            title={name}
                            className="order-1 text-[14px] leading-[1.35] font-semibold text-[var(--text)] truncate"
                          >
                            {name}
                          </span>
                          <span className="order-2 sm:order-3 sm:col-span-2 inline-flex items-center gap-1 text-xs text-[var(--muted)] min-w-0">
                            <CatIcon size={12} className="shrink-0" aria-hidden="true" />
                            <span className="truncate">{cat.label}</span>
                          </span>
                          {region && (
                            <span className="order-3 sm:order-4 sm:col-span-2 text-xs text-[var(--muted)] truncate">
                              {region}
                            </span>
                          )}
                          {isActive && token.listing && (
                            <span
                              title={`${token.listing.priceWei.toString()} wei`}
                              className="order-4 sm:order-2 tabular font-mono text-xs font-medium text-[var(--text)] shrink-0"
                            >
                              {formatEth(token.listing.priceWei)} ETH
                            </span>
                          )}
                        </div>

                        {isSuspended ? (
                          <div className="pt-1">
                            <span className="badge badge-warn" title={t('explore.exploreSuspendedNote')}>
                              {t('explore.exploreSuspended')}
                            </span>
                          </div>
                        ) : isUnverified ? (
                          <div className="pt-1">
                            <span className="badge badge-warn" title={t('explore.exploreUnverifiedNote')}>
                              {t('explore.exploreUnverified')}
                            </span>
                          </div>
                        ) : isInvalid ? (
                          <div className="pt-1">
                            <span className="badge badge-warn">{t('explore.exploreInvalidBadge')}</span>
                          </div>
                        ) : !token.listing ? (
                          <div className="pt-1">
                            <span className="badge">{t('explore.exploreUnlistedBadge')}</span>
                          </div>
                        ) : null}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Chế độ BẢNG (chỉ ≥768px khi ?view=table) */}
              {viewMode === 'table' && (
                <div className="hidden md:block panel-surface relative overflow-x-auto">
                  {/* Vạch cobalt 3px trượt theo dòng đang chọn (§9) */}
                  {indicatorStyle.visible && (
                    <div
                      aria-hidden="true"
                      className="absolute left-0 w-[3px] bg-[var(--accent)] pointer-events-none transition-transform duration-180 ease-terminal z-10"
                      style={{
                        height: `${indicatorStyle.height}px`,
                        transform: `translateY(${indicatorStyle.top}px)`,
                      }}
                    />
                  )}

                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--hairline)] bg-[var(--raised)] text-xs font-semibold text-[var(--muted)] select-none whitespace-nowrap [&>th]:font-semibold">
                        <th className="py-2.5 pl-4 pr-3">{t('explore.exploreColWork')}</th>
                        {showSellerColumn && (
                          <th className="py-2.5 px-3">{t('explore.exploreColSeller')}</th>
                        )}
                        <th
                          aria-sort={getAriaSort('price')}
                          className={`py-2.5 text-right ${
                            statusFilter === 'active' ? 'pl-3 pr-4 lg:pr-3' : 'px-3'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleColumnSort('price')}
                            className="inline-flex items-center justify-end gap-1 hover:text-[var(--text)] cursor-pointer ml-auto"
                          >
                            <span>{t('explore.exploreColPrice')}</span>
                            {renderSortIcon('price')}
                          </button>
                        </th>
                        <th
                          aria-sort={getAriaSort('recent')}
                          className={`py-2.5 text-right hidden lg:table-cell ${
                            statusFilter === 'active' ? 'pl-3 pr-4' : 'px-3'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleColumnSort('recent')}
                            className="inline-flex items-center justify-end gap-1 hover:text-[var(--text)] cursor-pointer ml-auto"
                          >
                            <span>{t('explore.exploreColListedAt')}</span>
                            {renderSortIcon('recent')}
                          </button>
                        </th>
                        {statusFilter !== 'active' && (
                          <th className="py-2.5 pl-3 pr-4 text-right">
                            {t('explore.exploreColStatus')}
                          </th>
                        )}
                      </tr>
                    </thead>

                    <tbody ref={tbodyRef} className="divide-y divide-[var(--hairline)] text-[13px]">
                      {pagedTokens.map((token, idx) => {
                        const isSelected = selectedTokenId === token.tokenId
                        const partyAddr = token.listing ? token.listing.seller : token.owner
                        const isSelf = Boolean(
                          address && partyAddr.toLowerCase() === address.toLowerCase(),
                        )
                        const partyHref = addrLink(partyAddr)
                        const isSuspended = token.listing?.status === 'suspended'
                        const isUnverified = token.listing?.status === 'unverified'
                        const isInvalid =
                          token.listing?.status === 'stale' ||
                          token.listing?.status === 'unapproved'
                        const flash = priceFlashes.get(token.tokenId)
                        const listedTs = token.listing
                          ? listTimestampByKey.get(`${token.tokenId}:${token.listing.listedAtBlock}`)
                          : undefined
                        const name = token.meta?.name || token.lot
                        const region = localizeRegion(getAttr(token.meta, 'Vùng cảm hứng'), lang)

                        return (
                          <tr
                            key={token.tokenId}
                            ref={(el) => {
                              if (el) rowRefs.current.set(token.tokenId, el)
                              else rowRefs.current.delete(token.tokenId)
                            }}
                            onClick={() => {
                              const isCompact = window.innerWidth < 1280
                              handleSelectItem(token.tokenId, isCompact)
                            }}
                            onDoubleClick={() => navigate(`/item/${token.tokenId}`)}
                            style={
                              animateFirstRows && idx < 12
                                ? { animationDelay: `${idx * 24}ms` }
                                : undefined
                            }
                            className={`cursor-pointer transition-colors duration-180 ${
                              animateFirstRows && idx < 12 ? 'anim-row-enter' : ''
                            } ${
                              isSelected
                                ? 'bg-[var(--raised)]'
                                : 'hover:bg-[var(--raised)]'
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-14 h-14 shrink-0 rounded-[4px] overflow-hidden bg-[#E7E3D8] brightness-[0.92]">
                                  <ArtworkThumb token={token} />
                                </div>
                                <div className="min-w-0">
                                  <div
                                    className="font-semibold text-[var(--text)] truncate max-w-[360px]"
                                    title={name}
                                  >
                                    {name}
                                  </div>
                                  <div className="text-xs text-[var(--muted)] truncate mt-0.5">
                                    {region ? `${token.lot}, ${region}` : token.lot}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {showSellerColumn && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {partyHref ? (
                                    <a
                                      href={partyHref}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="tabular font-mono text-xs text-[var(--muted)] hover:text-[var(--text)] hover:underline inline-flex items-center gap-1"
                                    >
                                      <span>{shortAddr(partyAddr)}</span>
                                      <ExternalLink size={10} aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span className="tabular font-mono text-xs text-[var(--muted)]">
                                      {shortAddr(partyAddr)}
                                    </span>
                                  )}
                                  {isSelf && (
                                    <span className="badge badge-accent">
                                      {t('explore.exploreYouBadge')}
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}

                            <td
                              className={`py-2.5 text-right tabular font-mono whitespace-nowrap ${
                                statusFilter === 'active' ? 'pl-3 pr-4 lg:pr-3' : 'px-3'
                              } ${
                                flash?.direction === 'up'
                                  ? 'anim-flash-up'
                                  : flash?.direction === 'down'
                                  ? 'anim-flash-down'
                                  : ''
                              }`}
                            >
                              {token.listing ? (
                                <span
                                  title={`${token.listing.priceWei.toString()} wei`}
                                  className="inline-flex items-center justify-end gap-1 font-semibold text-[var(--text)]"
                                >
                                  {flash && (
                                    <span
                                      className={
                                        flash.direction === 'up'
                                          ? 'text-[var(--up)]'
                                          : 'text-[var(--down)]'
                                      }
                                    >
                                      {flash.direction === 'up' ? '▲' : '▼'}
                                    </span>
                                  )}
                                  <span>{formatEth(token.listing.priceWei)} ETH</span>
                                </span>
                              ) : (
                                <span className="text-[var(--muted)]">—</span>
                              )}
                            </td>

                            <td
                              className={`py-2.5 text-right text-xs text-[var(--muted)] hidden lg:table-cell whitespace-nowrap ${
                                statusFilter === 'active' ? 'pl-3 pr-4' : 'px-3'
                              }`}
                            >
                              {token.listing ? (
                                listedTs != null ? (
                                  <span title={formatDate(listedTs * 1000)}>
                                    {timeAgo(listedTs, lang)}
                                  </span>
                                ) : (
                                  <span className="tabular font-mono">
                                    {t('explore.activityBlockNum', {
                                      block: token.listing.listedAtBlock,
                                    })}
                                  </span>
                                )
                              ) : (
                                '—'
                              )}
                            </td>

                            {statusFilter !== 'active' && (
                              <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                                {token.listing?.status === 'active' ? null : isSuspended ? (
                                  <span
                                    className="badge badge-warn"
                                    title={t('explore.exploreSuspendedNote')}
                                  >
                                    {t('explore.exploreSuspended')}
                                  </span>
                                ) : isUnverified ? (
                                  <span
                                    className="badge badge-warn"
                                    title={t('explore.exploreUnverifiedNote')}
                                  >
                                    {t('explore.exploreUnverified')}
                                  </span>
                                ) : isInvalid ? (
                                  <span className="badge badge-warn">
                                    <AlertTriangle size={11} aria-hidden="true" />
                                    <span>{t('explore.exploreInvalidBadge')}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs text-[var(--muted)]">
                                    {t('explore.exploreUnlistedBadge')}
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <Pagination
                page={page}
                totalPages={totalPages}
                totalItems={filteredTokens.length}
                pageSize={pageSize}
                onPageChange={(next) => setPage(next)}
              />
            </>
          )}
        </section>

        {/* =========================================================
            CỘT PHẢI (≥1280px): INSPECTOR 360px
            ========================================================= */}
        <aside
          aria-label={t('explore.exploreInspectorAsideAria')}
          className="hidden xl:block panel-surface overflow-hidden sticky top-[72px]"
        >
          {renderInspectorBody(selectedToken)}
        </aside>
      </div>

      {/* =========================================================
          DRAWER (768px–1279px) & BOTTOM SHEET (<768px) CHO INSPECTOR
          ========================================================= */}
      {drawerOpen && selectedToken && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('explore.exploreInspectLotAria', { lot: selectedToken.lot })}
          className="xl:hidden fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-[var(--overlay)]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full md:w-[380px] max-h-[88dvh] md:max-h-none md:h-full bg-[var(--panel)] border-t md:border-t-0 md:border-l border-[var(--hairline)] rounded-t-[10px] md:rounded-none overflow-y-auto float-shadow anim-sheet-up md:anim-drawer-right"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-2.5 bg-[var(--panel)] border-b border-[var(--hairline)]">
              <span className="text-xs text-[var(--muted)]">{selectedToken.lot}</span>
              <button
                type="button"
                autoFocus
                onClick={() => setDrawerOpen(false)}
                aria-label={t('explore.exploreCloseInspectorAria')}
                className="p-1.5 rounded-[6px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {renderInspectorBody(selectedToken)}
          </div>
        </div>
      )}

      {/* =========================================================
          BOTTOM SHEET BỘ LỌC (<768px)
          ========================================================= */}
      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('explore.exploreMobileFilterTitle')}
          className="md:hidden fixed inset-0 z-50 flex items-end bg-[var(--overlay)]"
          onClick={() => setMobileFiltersOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] bg-[var(--panel)] border-t border-[var(--hairline)] rounded-t-[10px] overflow-y-auto float-shadow anim-sheet-up p-4 space-y-4"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[var(--hairline)]">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                {t('explore.exploreMobileFilterTitle')}
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() => setMobileFiltersOpen(false)}
                aria-label={t('explore.exploreCloseFilterAria')}
                className="p-1.5 rounded-[6px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Trạng thái */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--muted)]">
                {t('explore.exploreStatusLabel')}
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: 'active' as const, label: t('explore.exploreStatusActive') },
                  { value: 'all' as const, label: t('explore.exploreStatusAll') },
                  { value: 'invalid' as const, label: t('explore.exploreInvalidBadge') },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={statusFilter === opt.value}
                    onClick={() =>
                      updateQueryParam({ status: opt.value === 'active' ? null : opt.value })
                    }
                    className={`min-h-[36px] px-3 py-1.5 rounded-[6px] text-xs border transition-colors duration-180 cursor-pointer ${
                      statusFilter === opt.value
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-medium'
                        : 'bg-[var(--raised)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Danh mục */}
            <fieldset className="space-y-1.5 pt-2 border-t border-[var(--hairline)]">
              <legend className="text-xs font-medium text-[var(--muted)] mb-1">
                {t('explore.exploreCategoryLabel')}
              </legend>
              <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer py-1">
                <input
                  type="radio"
                  name="mobile-category"
                  value=""
                  checked={categoryFilter === null}
                  onChange={() => updateQueryParam({ category: null })}
                  className="accent-[var(--accent)] cursor-pointer"
                />
                <span>{t('common.all')}</span>
              </label>
              {CATEGORIES.map((cat) => (
                <label
                  key={cat.id}
                  className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer py-1"
                >
                  <input
                    type="radio"
                    name="mobile-category"
                    value={cat.id}
                    checked={categoryFilter === cat.id}
                    onChange={() => updateQueryParam({ category: cat.id })}
                    className="accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                  <span>{categoryLabel(cat.id, lang)}</span>
                </label>
              ))}
            </fieldset>

            {/* Khoảng giá (ETH) */}
            <div className="space-y-2 pt-2 border-t border-[var(--hairline)]">
              <span className="block text-xs font-medium text-[var(--muted)]">
                {t('explore.explorePriceRangeLabel')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="mobile-filter-min-eth" className="sr-only">
                    {t('explore.exploreMinEthLabel')}
                  </label>
                  <input
                    id="mobile-filter-min-eth"
                    type="text"
                    inputMode="decimal"
                    placeholder={t('explore.exploreMinEthPlaceholder')}
                    value={minEthStr}
                    onChange={(e) => updateQueryParam({ min: e.target.value })}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="mobile-filter-max-eth" className="sr-only">
                    {t('explore.exploreMaxEthLabel')}
                  </label>
                  <input
                    id="mobile-filter-max-eth"
                    type="text"
                    inputMode="decimal"
                    placeholder={t('explore.exploreMaxEthPlaceholder')}
                    value={maxEthStr}
                    onChange={(e) => updateQueryParam({ max: e.target.value })}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            </div>

            {/* Chỉ của tôi */}
            <div className="pt-2 border-t border-[var(--hairline)]">
              <label
                className={`flex items-center gap-2.5 text-xs py-1 ${
                  address ? 'text-[var(--text)] cursor-pointer' : 'text-[var(--muted)] cursor-not-allowed opacity-60'
                }`}
              >
                <input
                  type="checkbox"
                  checked={mineOnly}
                  disabled={!address}
                  onChange={(e) => updateQueryParam({ mine: e.target.checked ? '1' : null })}
                  className="accent-[var(--accent)] rounded cursor-pointer"
                />
                <span>{t('explore.exploreMineOnly')}</span>
              </label>
            </div>

            {/* Sắp xếp */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--hairline)]">
              <label htmlFor="mobile-filter-sort" className="block text-xs font-medium text-[var(--muted)]">
                {t('explore.exploreSortLabel')}
              </label>
              <select
                id="mobile-filter-sort"
                value={sortOption}
                onChange={(e) =>
                  updateQueryParam({
                    sort: e.target.value === 'price_asc' ? null : e.target.value,
                  })
                }
                className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
              >
                <option value="price_asc">{t('explore.exploreSortPriceAsc')}</option>
                <option value="price_desc">{t('explore.exploreSortPriceDesc')}</option>
                <option value="recent">{t('explore.exploreSortRecent')}</option>
                <option value="lot">{t('explore.exploreSortLot')}</option>
                <option value="lot_desc">{t('explore.exploreSortLotDesc')}</option>
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn-secondary flex-1 min-h-[44px]"
                >
                  {t('explore.exploreClearFilter')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="btn-primary flex-1 min-h-[44px]"
              >
                {t(
                  filteredTokens.length === 1
                    ? 'explore.exploreMobileSeeResults_one'
                    : 'explore.exploreMobileSeeResults_other',
                  { count: filteredTokens.length },
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          HỘP THOẠI PHÍM TẮT (?)
          ========================================================= */}
      <ModalDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title={t('explore.exploreShortcutsGalleryTitle')}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-2.5 text-xs">
          {[
            { key: '/', desc: t('explore.exploreShortcutSearch') },
            { key: 'J / K', desc: t('explore.exploreShortcutMove') },
            { key: 'Enter', desc: t('explore.exploreShortcutEnter') },
            { key: 'B', desc: t('explore.exploreShortcutBuy') },
            { key: 'Esc', desc: t('explore.exploreShortcutEsc') },
            { key: '?', desc: t('explore.exploreShortcutHelp') },
          ].map((row) => (
            <div
              key={row.key}
              className="flex items-center justify-between py-1.5 border-b border-[var(--hairline)] last:border-b-0"
            >
              <span className="text-[var(--muted)]">{row.desc}</span>
              <kbd className="font-mono text-[11px] px-2 py-0.5 bg-[var(--raised)] border border-[var(--hairline)] rounded text-[var(--text)]">
                {row.key}
              </kbd>
            </div>
          ))}
        </div>
      </ModalDialog>
    </div>
  )
}
