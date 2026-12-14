import { useEffect, useState, useCallback, useMemo, useRef, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  RefreshCw,
  Tag,
  Loader2,
  Plus,
  Shuffle,
  Trash2,
  Copy,
  Check,
  AlertTriangle,
  AlertCircle,
  Wallet,
  ExternalLink,
  Sparkles,
  Gamepad2,
  Ticket,
  Music,
  Link as LinkIcon,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useWallet } from '../context/WalletContext'
import { useI18n, type I18nKey } from '../i18n'
import { fetchMyVndOrders } from '../lib/shopApi'
import { useTradeGate } from '../hooks/useTradeGate'
import { useTx } from '../hooks/useTx'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { DATA_SOURCE_MODE, dataSource, type NftItem } from '../data'
import {
  getMyNftAddress,
  getWriteMarketContract,
  getWriteNftContract,
  nftInterface,
} from '../chain/contracts'
import { decodeErrorText } from '../chain/errors'
import { ACTIVE_NETWORK } from '../chain/networks'
import { getInjectedEthereum } from '../chain/provider'
import { embeddedImageSrc, formatEth, formatEthExact, formatLot, shortAddr } from '../lib/format'
import { categoryLabel, type CategoryId } from '../lib/categories'
import {
  GAME_ITEM_TYPE_KEYS,
  GAME_RARITY_KEYS,
  MUSIC_GENRE_KEYS,
  TICKET_TIER_KEYS,
  localizeRegion,
} from '../lib/contentI18n'
import { copyText } from '../lib/clipboard'
import GenerativeArt, {
  PATTERNS,
  type ArtPattern,
  type CustomArtAttribute,
  createNftMetadataDataUri,
  getByteSize,
} from '../components/GenerativeArt'
import {
  GAME_ITEM_TYPES,
  GAME_RARITIES,
  MUSIC_GENRES,
  TICKET_TIERS,
  buildEventTicketMetadata,
  buildGameItemMetadata,
  buildMusicCoverMetadata,
  createEventTicketMetadataUri,
  createGameItemMetadataUri,
  createMusicCoverMetadataUri,
  isValidDuration,
  ticketCodeFromSeed,
  type GameItemType,
  type GameRarity,
  type MusicGenre,
  type TemplateMetadata,
  type TicketTier,
} from '../lib/templateArt'
import TxStatusBanner from '../components/TxStatusBanner'
import HiddenArtPlaceholder from '../components/HiddenArtPlaceholder'
import ModalDialog from '../components/ModalDialog'
import ListingModal from '../components/ListingModal'
import ShopOrdersSection from '../components/ShopOrdersSection'
import Pagination from '../components/Pagination'
import { scrollToPageTop } from '../hooks/usePageParam'

const PORTFOLIO_PAGE_SIZE = 12

type PortfolioTab = 'owned' | 'listed' | 'mint' | 'vnd-shop'
type MintSourceMode = 'generative' | 'game' | 've-su-kien' | 'am-nhac' | 'uri'

// Keep on-chain metadata values in Vietnamese for backend/categoryOf compatibility; translate UI labels via categoryLabel.
const GENERATIVE_CATEGORY_OPTIONS: { value: string; categoryId: CategoryId }[] = [
  { value: 'Nghệ thuật sinh tự động', categoryId: 'nghe-thuat-sinh' },
  { value: 'Nghệ thuật số', categoryId: 'nghe-thuat-so' },
  { value: 'Sưu tầm, ảnh đại diện', categoryId: 'suu-tam' },
  { value: 'Đất ảo', categoryId: 'dat-ao' },
]

const MINT_CONTENT_OPTIONS: {
  id: MintSourceMode
  labelKey: I18nKey
  icon: typeof Sparkles
}[] = [
  { id: 'generative', labelKey: 'nft.mineMintOptGenerative', icon: Sparkles },
  { id: 'game', labelKey: 'nft.mineTemplateKindGame', icon: Gamepad2 },
  { id: 've-su-kien', labelKey: 'nft.mineTemplateKindTicket', icon: Ticket },
  { id: 'am-nhac', labelKey: 'nft.mineTemplateKindMusic', icon: Music },
  { id: 'uri', labelKey: 'nft.mineMintOptUri', icon: LinkIcon },
]

// Ngưỡng khuyến nghị cho tokenURI on-chain: metadata của bộ sưu tập Địa hình nằm trong 1.8–3.1 KB.
const MAX_RECOMMENDED_BYTES = 4096

function MetadataSizeCard({ byteSize }: { byteSize: number }) {
  const { t, formatNumber } = useI18n()
  const isOversized = byteSize > MAX_RECOMMENDED_BYTES
  return (
    <>
      <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--muted)]">{t('nft.mineMetaSizeLabel')}</span>
          <span
            className={`tabular font-mono font-semibold ${
              isOversized ? 'text-[var(--warn)]' : 'text-[var(--up)]'
            }`}
          >
            {t('nft.mineMetaSizeBytes', { count: formatNumber(byteSize) })}
          </span>
        </div>

        <div
          className="w-full h-1.5 rounded-full bg-[var(--panel)] overflow-hidden"
          aria-hidden="true"
        >
          <div
            className={`h-full transition-all duration-180 ${
              isOversized ? 'bg-[var(--warn)]' : 'bg-[var(--accent)]'
            }`}
            style={{
              width: `${Math.min(100, Math.round((byteSize / MAX_RECOMMENDED_BYTES) * 100))}%`,
            }}
          />
        </div>

        <p className="text-[var(--muted)]">
          {t('nft.mineMetaSizeRecommendedPrefix')}
          <span className="tabular font-mono text-[var(--text)]">
            {formatNumber(MAX_RECOMMENDED_BYTES)}
          </span>
          {t('nft.mineMetaSizeRecommendedSuffix')}
        </p>
      </div>

      {isOversized && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t('nft.mineMetaSizeOversizedWarn')}</span>
        </div>
      )}
    </>
  )
}

const TABS: { id: PortfolioTab; labelKey: I18nKey }[] = [
  { id: 'owned', labelKey: 'nft.mineTabOwnedShort' },
  { id: 'listed', labelKey: 'nft.mineTabListedShort' },
  { id: 'mint', labelKey: 'nft.mineTabMintShort' },
  { id: 'vnd-shop', labelKey: 'nft.mineTabVndShop' },
]

function validateExternalTokenUri(raw: string): I18nKey | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return 'nft.mineUriEmptyError'
  }
  if (!trimmed.startsWith('ipfs://') && !trimmed.startsWith('https://')) {
    return 'nft.mineUriProtocolError'
  }
  return null
}

function TokenThumb({ token }: { token: NftItem }) {
  const [imgErr, setImgErr] = useState(false)
  if (token.hidden) return <HiddenArtPlaceholder compact />
  const rawImg = embeddedImageSrc(token.meta?.image)

  if (!rawImg || imgErr) {
    return <GenerativeArt tokenId={token.tokenId} />
  }

  return (
    <img
      src={rawImg}
      alt={token.meta?.name || token.lot}
      loading="lazy"
      onError={() => setImgErr(true)}
      className="w-full h-full object-cover"
    />
  )
}

export default function Mine() {
  const { t, lang } = useI18n()
  const { status: authStatus } = useAuth()
  const {
    signer,
    address,
    balanceEth,
    isWrongNetwork,
    isConnecting,
    connect,
    switchNetwork,
  } = useWallet()
  const gate = useTradeGate()
  const { paused } = useMarketplaceConfig()

  const mintTx = useTx()
  const cancelTx = useTx()
  const withdrawTx = useTx()

  const [activeTab, setActiveTab] = useState<PortfolioTab>('owned')
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const [myTokens, setMyTokens] = useState<NftItem[]>([])
  const [proceeds, setProceeds] = useState<bigint | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadErrorObj, setLoadErrorObj] = useState<unknown>(null)
  const [copiedAddress, setCopiedAddress] = useState(false)
  const [vndOwnedCount, setVndOwnedCount] = useState<number | null>(null)
  const [ownedPage, setOwnedPage] = useState(1)
  const [listedPage, setListedPage] = useState(1)
  const listSectionRef = useRef<HTMLDivElement>(null)

  // Modal niêm yết / đổi giá 2 bước & modal hủy niêm yết
  const [listingModal, setListingModal] = useState<{
    token: NftItem
    mode: 'list' | 'relist'
  } | null>(null)
  const [cancellingToken, setCancellingToken] = useState<NftItem | null>(null)

  // Mint mới state
  const [mintMode, setMintMode] = useState<MintSourceMode>('generative')
  const [mintName, setMintName] = useState('')
  const [mintNameErrorKey, setMintNameErrorKey] = useState<I18nKey | null>(null)
  const [mintDesc, setMintDesc] = useState('')
  const [generativeCategory, setGenerativeCategory] = useState<string>('Nghệ thuật sinh tự động')
  const [selectedPattern, setSelectedPattern] = useState<ArtPattern>('vinh')
  const [mintSeed, setMintSeed] = useState<number>(1)
  const [customAttrs, setCustomAttrs] = useState<CustomArtAttribute[]>([])
  const [customUri, setCustomUri] = useState('')
  const [customUriErrorKey, setCustomUriErrorKey] = useState<I18nKey | null>(null)

  // State mẫu Vật phẩm game
  const [gameName, setGameName] = useState('')
  const [gameNameErrorKey, setGameNameErrorKey] = useState<I18nKey | null>(null)
  const [gameTitle, setGameTitle] = useState('Atalier Quest')
  const [gameType, setGameType] = useState<GameItemType>('Vũ khí')
  const [gameRarity, setGameRarity] = useState<GameRarity>('Hiếm')
  const [gamePower, setGamePower] = useState<string>('50')
  const [gamePowerErrorKey, setGamePowerErrorKey] = useState<I18nKey | null>(null)
  const [gameSeed, setGameSeed] = useState<number>(1)

  // State mẫu Vé sự kiện
  const [eventName, setEventName] = useState('')
  const [eventNameErrorKey, setEventNameErrorKey] = useState<I18nKey | null>(null)
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [eventDateErrorKey, setEventDateErrorKey] = useState<I18nKey | null>(null)
  const [eventVenue, setEventVenue] = useState('')
  const [eventVenueErrorKey, setEventVenueErrorKey] = useState<I18nKey | null>(null)
  const [ticketTier, setTicketTier] = useState<TicketTier>('Phổ thông')
  const [ticketCode, setTicketCode] = useState(() => ticketCodeFromSeed(1))
  const [ticketCodeErrorKey, setTicketCodeErrorKey] = useState<I18nKey | null>(null)

  // State mẫu Bìa nhạc
  const [musicTitle, setMusicTitle] = useState('')
  const [musicTitleErrorKey, setMusicTitleErrorKey] = useState<I18nKey | null>(null)
  const [musicArtist, setMusicArtist] = useState('')
  const [musicArtistErrorKey, setMusicArtistErrorKey] = useState<I18nKey | null>(null)
  const [musicGenre, setMusicGenre] = useState<MusicGenre>('Pop')
  const [musicDuration, setMusicDuration] = useState('3:45')
  const [musicDurationErrorKey, setMusicDurationErrorKey] = useState<I18nKey | null>(null)
  const [musicSeed, setMusicSeed] = useState<number>(1)

  const hasInjected = Boolean(getInjectedEthereum())
  const loadInFlightRef = useRef(false)
  const addressRef = useRef(address)
  addressRef.current = address

  const load = useCallback(async (silent = false) => {
    if (!address) return
    if (silent && loadInFlightRef.current) return

    loadInFlightRef.current = true
    if (!silent) {
      setLoading(true)
      setLoadErrorObj(null)
    }
    try {
      const [mine, p] = await Promise.all([
        dataSource.getNftsByOwner(address),
        dataSource.getProceeds(address),
      ])
      if (addressRef.current !== address) return
      setMyTokens(mine)
      setProceeds(p)
      setLoadErrorObj(null)
    } catch (err) {
      if (!silent && addressRef.current === address) {
        setLoadErrorObj(err)
      }
    } finally {
      loadInFlightRef.current = false
      if (!silent && addressRef.current === address) {
        setLoading(false)
      }
    }
  }, [address])

  useEffect(() => {
    document.title = t('nft.minePageTitle')
  }, [t])

  useEffect(() => {
    if (address) {
      void load()
    }
  }, [address, load])

  const loadError = loadErrorObj ? decodeErrorText(loadErrorObj, lang) : null
  const mintNameError = mintNameErrorKey ? t(mintNameErrorKey) : null
  const customUriError = customUriErrorKey ? t(customUriErrorKey) : null
  const gameNameError = gameNameErrorKey ? t(gameNameErrorKey) : null
  const gamePowerError = gamePowerErrorKey ? t(gamePowerErrorKey) : null
  const eventNameError = eventNameErrorKey ? t(eventNameErrorKey) : null
  const eventDateError = eventDateErrorKey ? t(eventDateErrorKey) : null
  const eventVenueError = eventVenueErrorKey ? t(eventVenueErrorKey) : null
  const ticketCodeError = ticketCodeErrorKey ? t(ticketCodeErrorKey) : null
  const musicTitleError = musicTitleErrorKey ? t(musicTitleErrorKey) : null
  const musicArtistError = musicArtistErrorKey ? t(musicArtistErrorKey) : null
  const musicDurationError = musicDurationErrorKey ? t(musicDurationErrorKey) : null

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      setVndOwnedCount(null)
      return
    }
    let alive = true
    void fetchMyVndOrders({ limit: 1 })
      .then((res) => {
        if (alive) {
          setVndOwnedCount(res.counts?.completed ?? res.items.filter((o) => o.status === 'completed').length)
        }
      })
      .catch(() => {
        // Bỏ qua khi không tải được số lượng sơ bộ; tab sẽ báo lỗi chi tiết nếu cần.
      })
    return () => {
      alive = false
    }
  }, [authStatus])

  useEffect(() => {
    if (DATA_SOURCE_MODE !== 'api' || !address) return
    return dataSource.subscribe(() => {
      void load(true)
    })
  }, [address, load])

  const copyWalletAddress = () => {
    if (!address) return
    void copyText(address).then((ok) => {
      if (!ok) return
      setCopiedAddress(true)
      setTimeout(() => setCopiedAddress(false), 1800)
    })
  }

  const ownedTokens = useMemo(() => {
    if (!address) return []
    const lower = address.toLowerCase()
    return myTokens.filter((t) => t.owner.toLowerCase() === lower)
  }, [myTokens, address])

  const listedTokens = useMemo(() => {
    if (!address) return []
    const lower = address.toLowerCase()
    return myTokens.filter(
      (t) => Boolean(t.listing) && t.listing!.seller.toLowerCase() === lower,
    )
  }, [myTokens, address])

  const ownedTotalPages = Math.max(1, Math.ceil(ownedTokens.length / PORTFOLIO_PAGE_SIZE))
  const safeOwnedPage = Math.min(ownedPage, ownedTotalPages)
  const pagedOwnedTokens = useMemo(() => {
    const start = (safeOwnedPage - 1) * PORTFOLIO_PAGE_SIZE
    return ownedTokens.slice(start, start + PORTFOLIO_PAGE_SIZE)
  }, [ownedTokens, safeOwnedPage])

  const listedTotalPages = Math.max(1, Math.ceil(listedTokens.length / PORTFOLIO_PAGE_SIZE))
  const safeListedPage = Math.min(listedPage, listedTotalPages)
  const pagedListedTokens = useMemo(() => {
    const start = (safeListedPage - 1) * PORTFOLIO_PAGE_SIZE
    return listedTokens.slice(start, start + PORTFOLIO_PAGE_SIZE)
  }, [listedTokens, safeListedPage])

  useEffect(() => {
    if (ownedPage > ownedTotalPages) setOwnedPage(ownedTotalPages)
  }, [ownedPage, ownedTotalPages])

  useEffect(() => {
    if (listedPage > listedTotalPages) setListedPage(listedTotalPages)
  }, [listedPage, listedTotalPages])

  const scrollToListTop = () => {
    scrollToPageTop(listSectionRef.current)
  }

  const generatedDataUri = useMemo(
    () =>
      createNftMetadataDataUri(
        mintName,
        mintDesc,
        mintSeed,
        selectedPattern,
        customAttrs,
        generativeCategory,
      ),
    [mintName, mintDesc, mintSeed, selectedPattern, customAttrs, generativeCategory],
  )

  const selectedMotif = PATTERNS.find((p) => p.id === selectedPattern) ?? PATTERNS[0]

  const metadataByteSize = useMemo(
    () => getByteSize(generatedDataUri),
    [generatedDataUri],
  )

  const parsedGamePower = useMemo(() => {
    const n = Number(gamePower)
    return Number.isInteger(n) && n >= 1 && n <= 100 ? n : 50
  }, [gamePower])

  const templatePreviewMeta: TemplateMetadata | null = useMemo(() => {
    if (mintMode === 'game') {
      return buildGameItemMetadata({
        name: gameName,
        game: gameTitle,
        type: gameType,
        rarity: gameRarity,
        power: parsedGamePower,
        seed: gameSeed,
        description: mintDesc,
      })
    }
    if (mintMode === 've-su-kien') {
      return buildEventTicketMetadata({
        eventName,
        date: eventDate,
        venue: eventVenue,
        tier: ticketTier,
        ticketCode,
        description: mintDesc,
      })
    }
    if (mintMode === 'am-nhac') {
      return buildMusicCoverMetadata({
        title: musicTitle,
        artist: musicArtist,
        genre: musicGenre,
        duration: musicDuration,
        seed: musicSeed,
        description: mintDesc,
      })
    }
    return null
  }, [
    mintMode,
    gameName,
    gameTitle,
    gameType,
    gameRarity,
    parsedGamePower,
    gameSeed,
    eventName,
    eventDate,
    eventVenue,
    ticketTier,
    ticketCode,
    musicTitle,
    musicArtist,
    musicGenre,
    musicDuration,
    musicSeed,
    mintDesc,
  ])

  const templateDataUri = useMemo(() => {
    if (mintMode === 'game') {
      return createGameItemMetadataUri({
        name: gameName,
        game: gameTitle,
        type: gameType,
        rarity: gameRarity,
        power: parsedGamePower,
        seed: gameSeed,
        description: mintDesc,
      })
    }
    if (mintMode === 've-su-kien') {
      return createEventTicketMetadataUri({
        eventName,
        date: eventDate,
        venue: eventVenue,
        tier: ticketTier,
        ticketCode,
        description: mintDesc,
      })
    }
    if (mintMode === 'am-nhac') {
      return createMusicCoverMetadataUri({
        title: musicTitle,
        artist: musicArtist,
        genre: musicGenre,
        duration: musicDuration,
        seed: musicSeed,
        description: mintDesc,
      })
    }
    return ''
  }, [
    mintMode,
    gameName,
    gameTitle,
    gameType,
    gameRarity,
    parsedGamePower,
    gameSeed,
    eventName,
    eventDate,
    eventVenue,
    ticketTier,
    ticketCode,
    musicTitle,
    musicArtist,
    musicGenre,
    musicDuration,
    musicSeed,
    mintDesc,
  ])

  const templateByteSize = useMemo(
    () => (templateDataUri ? getByteSize(templateDataUri) : 0),
    [templateDataUri],
  )

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = TABS.length - 1

    if (nextIdx !== null) {
      e.preventDefault()
      setActiveTab(TABS[nextIdx].id)
      tabRefs.current[nextIdx]?.focus()
    }
  }

  const handleOpenListAfterMint = useCallback(async (tokenId: number) => {
    setActiveTab('owned')
    try {
      const item = await dataSource.getNft(tokenId)
      if (item) {
        setListingModal({ token: item, mode: 'list' })
      }
    } catch {
      // Nếu lỗi mạng khi mở nhanh từ toast, người dùng vẫn thấy token trong tab Đang sở hữu
    }
  }, [])

  const validateGamePower = (raw: string): I18nKey | null => {
    if (!/^\d+$/.test(raw.trim())) return 'nft.mineGamePowerError'
    const n = Number(raw.trim())
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      return 'nft.mineGamePowerError'
    }
    return null
  }

  // ==========================================
  // 1. Mint NFT mới (đọc tokenId từ event NFTMinted)
  // ==========================================
  const handleMint = async () => {
    if (!signer || !address || isWrongNetwork || gate.blocked) return

    let finalUri = ''
    if (mintMode === 'generative') {
      if (!mintName.trim()) {
        setMintNameErrorKey('nft.mineMintNameRequiredBeforeMint')
        return
      }
      setMintNameErrorKey(null)
      finalUri = generatedDataUri
    } else if (mintMode === 'game') {
      const nameErr: I18nKey | null = !gameName.trim() ? 'nft.mineGameNameRequired' : null
      const powerErr = validateGamePower(gamePower)
      setGameNameErrorKey(nameErr)
      setGamePowerErrorKey(powerErr)
      if (nameErr || powerErr) return
      finalUri = templateDataUri
    } else if (mintMode === 've-su-kien') {
      const evNameErr: I18nKey | null = !eventName.trim() ? 'nft.mineEventNameRequired' : null
      const dateErr: I18nKey | null = !eventDate.trim() ? 'nft.mineEventDateRequired' : null
      const venueErr: I18nKey | null = !eventVenue.trim() ? 'nft.mineEventVenueRequired' : null
      const codeErr: I18nKey | null = !/^AT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(
        ticketCode.trim().toUpperCase(),
      )
        ? 'nft.mineTicketCodeError'
        : null
      setEventNameErrorKey(evNameErr)
      setEventDateErrorKey(dateErr)
      setEventVenueErrorKey(venueErr)
      setTicketCodeErrorKey(codeErr)
      if (evNameErr || dateErr || venueErr || codeErr) return
      finalUri = templateDataUri
    } else if (mintMode === 'am-nhac') {
      const titleErr: I18nKey | null = !musicTitle.trim() ? 'nft.mineMusicTitleRequired' : null
      const artistErr: I18nKey | null = !musicArtist.trim() ? 'nft.mineMusicArtistRequired' : null
      const durErr: I18nKey | null = !isValidDuration(musicDuration)
        ? 'nft.mineMusicDurationError'
        : null
      setMusicTitleErrorKey(titleErr)
      setMusicArtistErrorKey(artistErr)
      setMusicDurationErrorKey(durErr)
      if (titleErr || artistErr || durErr) return
      finalUri = templateDataUri
    } else {
      const uriErr = validateExternalTokenUri(customUri)
      if (uriErr) {
        setCustomUriErrorKey(uriErr)
        return
      }
      setCustomUriErrorKey(null)
      finalUri = customUri.trim()
    }

    const nft = getWriteNftContract(signer)
    await mintTx.run(
      {
        contract: nft,
        method: 'mint',
        args: [address, finalUri],
      },
      {
        signingTitle: t('nft.mineTxMintSigningTitle'),
        pendingTitle: t('nft.mineTxMintPendingTitle', { network: ACTIVE_NETWORK.name }),
        errorTitle: t('nft.mineTxMintErrorTitle'),
        resolveSuccess: ({ receipt }) => {
          let mintedTokenId: number | undefined
          for (const log of receipt.logs) {
            try {
              const parsed = nftInterface.parseLog({
                topics: [...log.topics],
                data: log.data,
              })
              if (parsed && parsed.name === 'NFTMinted') {
                mintedTokenId = Number(parsed.args.tokenId)
                break
              }
            } catch {
              // Bỏ qua log không thuộc MyNFT
            }
          }

          if (mintedTokenId !== undefined) {
            const mintedLot = formatLot(mintedTokenId)
            return {
              title: t('nft.mineTxMintSuccessLotTitle', { lot: mintedLot }),
              message: t('nft.mineTxMintSuccessLotMsg', { lot: mintedLot }),
              invalidateTokenId: mintedTokenId,
              action: {
                label: t('nft.mineTxMintListNow'),
                onClick: () => {
                  void handleOpenListAfterMint(mintedTokenId!)
                },
              },
            }
          }

          return {
            title: t('nft.mineTxMintSuccessGenericTitle'),
            message: t('nft.mineTxMintSuccessGenericMsg'),
          }
        },
        onConfirmed: () => {
          setMintName('')
          setMintNameErrorKey(null)
          setMintDesc('')
          setCustomAttrs([])
          setCustomUri('')
          setCustomUriErrorKey(null)
          setGameName('')
          setGameNameErrorKey(null)
          setGamePower('50')
          setGamePowerErrorKey(null)
          setEventName('')
          setEventNameErrorKey(null)
          setEventVenue('')
          setEventVenueErrorKey(null)
          setTicketCodeErrorKey(null)
          setMusicTitle('')
          setMusicTitleErrorKey(null)
          setMusicArtist('')
          setMusicArtistErrorKey(null)
          setMusicDuration('3:45')
          setMusicDurationErrorKey(null)
          setActiveTab('owned')
          void load()
        },
      },
    )
  }

  // ==========================================
  // 2. Hủy niêm yết (active hoặc stale/unapproved)
  // ==========================================
  const handleConfirmCancel = async () => {
    if (!signer || !cancellingToken || isWrongNetwork) return
    const lot = cancellingToken.lot
    const mkt = getWriteMarketContract(signer)

    await cancelTx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(cancellingToken.tokenId)],
      },
      {
        signingTitle: t('nft.txCancelSigningTitle', { lot }),
        pendingTitle: t('nft.txCancelPendingTitle', { lot }),
        successTitle: t('nft.actionCancelSuccessTitle', { lot }),
        successMessage: t('nft.mineTxCancelSuccessMsg', { lot }),
        invalidateTokenId: cancellingToken.tokenId,
        onConfirmed: () => {
          setCancellingToken(null)
          void load()
        },
      },
    )
  }

  // ==========================================
  // 3. Rút tiền bán chờ rút (Pull-Payment)
  // ==========================================
  const handleWithdraw = async () => {
    if (!signer || isWrongNetwork || !proceeds || proceeds === 0n) return
    const amountToWithdraw = proceeds
    const mkt = getWriteMarketContract(signer)

    await withdrawTx.run(
      {
        contract: mkt,
        method: 'withdrawProceeds',
        args: [],
      },
      {
        signingTitle: t('nft.mineWithdrawShortBtn'),
        pendingTitle: t('nft.mineTxWithdrawPendingTitle'),
        successTitle: t('nft.mineTxWithdrawSuccessTitle', {
          amount: formatEthExact(amountToWithdraw),
        }),
        successMessage: t('nft.mineTxWithdrawSuccessMsg'),
        onConfirmed: () => {
          void load()
        },
      },
    )
  }

  // ==========================================
  // Chưa nối ví -> màn hình mời nối ví có 1 nút hành động (§6.3)
  // ==========================================
  if (!address) {
    return (
      <div
        className={
          authStatus === 'authenticated'
            ? 'max-w-4xl mx-auto px-4 py-10 space-y-6'
            : 'max-w-lg mx-auto px-4 py-20 text-center'
        }
      >
        <div
          className={`panel-surface p-8 space-y-4 text-center ${
            authStatus === 'authenticated' ? 'max-w-xl mx-auto' : ''
          }`}
        >
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">{t('nft.mineTitle')}</h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            {t('nft.mineNotConnectedDesc')}
          </p>
          <div className="pt-2">
            {hasInjected ? (
              <button
                type="button"
                onClick={connect}
                disabled={isConnecting}
                className="btn-primary px-5 py-2.5"
              >
                <Wallet size={15} aria-hidden="true" />
                <span>{isConnecting ? t('nft.mineConnectingBtn') : t('nft.mineConnectShortBtn')}</span>
              </button>
            ) : (
              <a
                href="https://metamask.io/download/"
                target="_blank"
                rel="noreferrer"
                className="btn-primary px-5 py-2.5"
              >
                <span>{t('nft.mineInstallMetamaskShort')}</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        {authStatus === 'authenticated' && (
          <ShopOrdersSection
            defaultFilter="completed"
            onCompletedCountChange={setVndOwnedCount}
          />
        )}
      </div>
    )
  }

  const getTabCount = (id: PortfolioTab): number | null => {
    if (id === 'owned') return ownedTokens.length
    if (id === 'listed') return listedTokens.length
    if (id === 'vnd-shop') return authStatus === 'authenticated' ? vndOwnedCount : null
    return null
  }

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6">
      {/* Đầu trang */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">{t('nft.mineTitle')}</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">{t('nft.mineConnectedSubtitle')}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            void dataSource.refresh().then(() => load())
          }}
          disabled={loading}
          className="btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{t('nft.mineRefreshBtn')}</span>
        </button>
      </div>

      {/* Cảnh báo sai mạng hoặc sàn tạm dừng */}
      {isWrongNetwork && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[10px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('nft.mineWrongNetworkAlert', { network: ACTIVE_NETWORK.name })}</span>
          </div>
          <button
            type="button"
            onClick={() => void switchNetwork()}
            className="btn-warn shrink-0"
          >
            {t('nft.mineWrongNetworkBtn', { network: ACTIVE_NETWORK.name })}
          </button>
        </div>
      )}

      {paused && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3.5 rounded-[10px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]"
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t('nft.minePausedAlert')}</span>
        </div>
      )}

      {/* 3 Thẻ đầu trang: Địa chỉ + Số dư | Tổng quan | Tiền bán chờ rút */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Thẻ 1: Địa chỉ & Số dư ETH */}
        <div className="panel-surface p-4 space-y-2">
          <div className="text-xs text-[var(--muted)]">{t('nft.mineCardWalletLabel')}</div>
          <div className="flex items-center gap-2">
            <span title={address} className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              {shortAddr(address)}
            </span>
            <button
              type="button"
              onClick={copyWalletAddress}
              aria-label={t('nft.mineCopyWalletAria')}
              title={t('nft.mineCopyWalletAria')}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
            >
              {copiedAddress ? (
                <Check size={14} className="text-[var(--up)]" aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="text-xs text-[var(--muted)]">
            {t('nft.mineCardBalanceLabel')}{' '}
            <span className="tabular font-mono text-[var(--text)] font-medium">
              {balanceEth ?? '—'} ETH
            </span>
          </div>
        </div>

        {/* Thẻ 2: Tác phẩm */}
        <div className="panel-surface p-4 space-y-2">
          <div className="text-xs text-[var(--muted)]">{t('nft.mineCardWorksLabel')}</div>
          <div className="flex items-baseline gap-2">
            <span className="tabular font-mono text-xl font-bold text-[var(--text)]">
              {ownedTokens.length}
            </span>
            <span className="text-xs text-[var(--muted)]">{t('nft.mineCardOwnedUnit')}</span>
          </div>
          <div className="text-xs text-[var(--muted)]">
            {t('nft.mineCardListedLabel')}{' '}
            <span className="tabular font-mono text-[var(--accent)] font-medium">
              {listedTokens.length}
            </span>
          </div>
        </div>

        {/* Thẻ 3: Tiền bán chờ rút (proceeds(account)) */}
        <div className="panel-surface p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--muted)]">{t('nft.mineProceedsTitle')}</div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className="tabular font-mono text-xl font-bold text-[var(--up)]"
                  title={proceeds !== null ? `${proceeds.toString()} wei` : undefined}
                >
                  {proceeds !== null ? formatEthExact(proceeds) : '—'}
                </span>
                <span className="text-xs text-[var(--muted)]">ETH</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleWithdraw()}
              disabled={
                proceeds === null ||
                proceeds === 0n ||
                withdrawTx.isBusy ||
                isWrongNetwork
              }
              title={
                isWrongNetwork
                  ? t('nft.mineSwitchToNetworkTitle', { network: ACTIVE_NETWORK.name })
                  : proceeds === 0n
                  ? t('nft.mineNoProceedsTitle')
                  : undefined
              }
              className="btn-primary shrink-0"
            >
              {withdrawTx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>{t('nft.mineWithdrawingBtn')}</span>
                </>
              ) : (
                <span>{t('nft.mineWithdrawShortBtn')}</span>
              )}
            </button>
          </div>

          {proceeds === 0n && (
            <p className="text-xs text-[var(--muted)]">{t('nft.mineNoProceedsHint')}</p>
          )}

          <TxStatusBanner state={withdrawTx.state} />
        </div>
      </div>

      {/* Thanh Tab (role="tablist" chuẩn a11y, phím mũi tên) */}
      <div ref={listSectionRef} className="border-b border-[var(--hairline)]">
        <div role="tablist" aria-label={t('nft.mineTablistAria')} className="flex flex-wrap gap-1">
          {TABS.map((tab, idx) => {
            const count = getTabCount(tab.id)
            const selected = activeTab === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el
                }}
                id={`tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors duration-180 cursor-pointer flex items-center gap-2 ${
                  selected
                    ? 'border-[var(--accent)] text-[var(--text)]'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <span>{t(tab.labelKey)}</span>
                {count !== null && (
                  <span
                    className={`tabular font-mono text-xs px-1.5 py-0.5 rounded-[6px] ${
                      selected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--raised)] text-[var(--muted)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Lỗi tải danh sách NFT của tôi */}
      {loadError && (
        <div
          role="alert"
          className="panel-surface p-5 border-[var(--down-border)] bg-[var(--down-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2 text-[var(--down)]">
            <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('nft.mineLoadError', { error: loadError })}</span>
          </div>
          <button type="button" onClick={() => void load()} className="btn-secondary shrink-0">
            <RefreshCw size={13} aria-hidden="true" />
            <span>{t('common.retry')}</span>
          </button>
        </div>
      )}

      {/* =========================================================
          TAB 1: ĐANG SỞ HỮU
          ========================================================= */}
      {activeTab === 'owned' && (
        <section id="panel-owned" role="tabpanel" aria-labelledby="tab-owned" className="space-y-4">
          {loading ? (
            <div className="panel-surface p-4 space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
              ))}
            </div>
          ) : ownedTokens.length === 0 ? (
            <div className="panel-surface p-10 text-center space-y-3">
              <p className="font-sans font-semibold text-base text-[var(--text)]">
                {t('nft.mineEmptyOwnedTitle')}
              </p>
              <p className="text-xs text-[var(--muted)] max-w-md mx-auto leading-relaxed">
                {t('nft.mineEmptyOwnedDesc')}
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('mint')}
                  className="btn-primary"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{t('nft.mineTabMintShort')}</span>
                </button>
                <Link to="/" className="btn-secondary">
                  {t('nft.mineExploreGalleryBtn')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Bảng ≥768px */}
              <div className="hidden md:block panel-surface overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--raised)] text-xs font-semibold text-[var(--muted)] select-none [&>th]:font-semibold">
                      <th className="py-2.5 px-4">{t('nft.mineColLot')}</th>
                      <th className="py-2.5 px-3">{t('nft.mineColWork')}</th>
                      <th className="py-2.5 px-3">{t('nft.mineColStatus')}</th>
                      <th className="py-2.5 px-3 text-right">{t('nft.detailPriceLabel')}</th>
                      <th className="py-2.5 px-4 text-right">{t('nft.mineColActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)] text-[13px]">
                    {pagedOwnedTokens.map((token) => {
                      const name = token.meta?.name || token.lot
                      const isSelfSeller = Boolean(
                        token.listing &&
                          token.listing.seller.toLowerCase() === address.toLowerCase(),
                      )
                      const isActiveSelf =
                        isSelfSeller && token.listing?.status === 'active'
                      const isSuspendedSelf =
                        isSelfSeller && token.listing?.status === 'suspended'
                      const isUnverifiedSelf =
                        isSelfSeller && token.listing?.status === 'unverified'
                      const isInvalidSelf =
                        isSelfSeller &&
                        (token.listing?.status === 'stale' ||
                          token.listing?.status === 'unapproved')

                      return (
                        <tr
                          key={token.tokenId}
                          className="h-[52px] hover:bg-[var(--raised)] transition-colors duration-180"
                        >
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <Link
                              to={`/item/${token.tokenId}`}
                              className="text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                            >
                              {token.lot}
                            </Link>
                          </td>
                          <td className="py-2.5 px-3">
                            <Link
                              to={`/item/${token.tokenId}`}
                              className="flex items-center gap-3 min-w-0 group"
                            >
                              <div className="w-10 h-10 shrink-0 bg-[#E7E3D8] border border-[var(--hairline)] rounded-[6px] overflow-hidden brightness-[0.92]">
                                <TokenThumb token={token} />
                              </div>
                              <span
                                title={name}
                                className="font-medium text-[var(--text)] group-hover:text-[var(--accent)] truncate max-w-[320px] transition-colors duration-180"
                              >
                                {name}
                              </span>
                            </Link>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isActiveSelf ? (
                              <span className="badge badge-accent">{t('nft.detailStatusListed')}</span>
                            ) : isSuspendedSelf ? (
                              <span className="badge badge-warn" title={t('nft.suspendedNote')}>
                                {t('nft.suspendedLabel')}
                              </span>
                            ) : isUnverifiedSelf ? (
                              <span className="badge badge-warn" title={t('nft.unverifiedSelfNote')}>
                                {t('nft.unverifiedLabel')}
                              </span>
                            ) : isInvalidSelf ? (
                              <span className="badge badge-warn">{t('nft.detailStatusInvalid')}</span>
                            ) : (
                              <span className="badge">{t('nft.detailUnlistedStatus')}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular font-mono whitespace-nowrap">
                            {isSelfSeller && token.listing ? (
                              <span title={`${token.listing.priceWei.toString()} wei`}>
                                {formatEth(token.listing.priceWei)} ETH
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isActiveSelf ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                                    title={
                                      gate.blocked
                                        ? (gate.note ?? undefined)
                                        : paused
                                        ? t('nft.listingPausedRelistTitle')
                                        : undefined
                                    }
                                    onClick={() => setListingModal({ token, mode: 'relist' })}
                                    className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.listingRelistBtn')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isWrongNetwork}
                                    onClick={() => {
                                      cancelTx.reset()
                                      setCancellingToken(token)
                                    }}
                                    className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.actionCancelListing')}
                                  </button>
                                </>
                              ) : isSuspendedSelf ? (
                                <button
                                  type="button"
                                  disabled={isWrongNetwork}
                                  onClick={() => {
                                    cancelTx.reset()
                                    setCancellingToken(token)
                                  }}
                                  className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                >
                                  {t('nft.actionCancelListing')}
                                </button>
                              ) : isUnverifiedSelf ? (
                                <>
                                  <Link
                                    to="/account?tab=xac-minh"
                                    className="btn-primary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('common.bannerKycVerifyNow')}
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={isWrongNetwork}
                                    onClick={() => {
                                      cancelTx.reset()
                                      setCancellingToken(token)
                                    }}
                                    className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.actionCancelListing')}
                                  </button>
                                </>
                              ) : isInvalidSelf ? (
                                <button
                                  type="button"
                                  disabled={isWrongNetwork}
                                  onClick={() => {
                                    cancelTx.reset()
                                    setCancellingToken(token)
                                  }}
                                  className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                >
                                  {t('nft.actionCancelStaleBtn')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                                  title={
                                    gate.blocked
                                      ? (gate.note ?? undefined)
                                      : paused
                                      ? t('nft.listingPausedListTitle')
                                      : undefined
                                  }
                                  onClick={() => setListingModal({ token, mode: 'list' })}
                                  className="btn-primary py-1 px-3 min-h-[32px] text-xs"
                                >
                                  <Tag size={13} aria-hidden="true" />
                                  <span>{t('nft.mineListBtn')}</span>
                                </button>
                              )}

                              <Link
                                to={`/item/${token.tokenId}`}
                                className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                {t('nft.mineViewDetailBtn')}
                              </Link>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Danh sách thẻ <768px */}
              <div className="md:hidden space-y-3">
                {pagedOwnedTokens.map((token) => {
                  const name = token.meta?.name || token.lot
                  const isSelfSeller = Boolean(
                    token.listing &&
                      token.listing.seller.toLowerCase() === address.toLowerCase(),
                  )
                  const isActiveSelf = isSelfSeller && token.listing?.status === 'active'
                  const isSuspendedSelf = isSelfSeller && token.listing?.status === 'suspended'
                  const isUnverifiedSelf = isSelfSeller && token.listing?.status === 'unverified'
                  const isInvalidSelf =
                    isSelfSeller &&
                    (token.listing?.status === 'stale' ||
                      token.listing?.status === 'unapproved')

                  return (
                    <div key={token.tokenId} className="panel-surface p-3.5 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 shrink-0 bg-[#E7E3D8] border border-[var(--hairline)] rounded-[6px] overflow-hidden brightness-[0.92]">
                          <TokenThumb token={token} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-[var(--muted)]">
                              {token.lot}
                            </span>
                            {isActiveSelf ? (
                              <span className="badge badge-accent">{t('nft.detailStatusListed')}</span>
                            ) : isSuspendedSelf ? (
                              <span className="badge badge-warn" title={t('nft.suspendedNote')}>
                                {t('nft.suspendedLabel')}
                              </span>
                            ) : isUnverifiedSelf ? (
                              <span className="badge badge-warn" title={t('nft.unverifiedSelfNote')}>
                                {t('nft.unverifiedLabel')}
                              </span>
                            ) : isInvalidSelf ? (
                              <span className="badge badge-warn">{t('nft.detailStatusInvalid')}</span>
                            ) : (
                              <span className="badge">{t('nft.detailUnlistedStatus')}</span>
                            )}
                          </div>
                          <Link
                            to={`/item/${token.tokenId}`}
                            className="font-medium text-sm text-[var(--text)] hover:text-[var(--accent)] block truncate mt-0.5"
                          >
                            {name}
                          </Link>
                        </div>
                      </div>

                      {isSelfSeller && token.listing && (
                        <div className="flex items-center justify-between text-xs border-t border-[var(--line)] pt-2.5">
                          <span className="text-[var(--muted)]">{t('nft.detailPriceLabel')}</span>
                          <span className="tabular font-mono font-semibold text-[var(--text)]">
                            {formatEth(token.listing.priceWei)} ETH
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        {isActiveSelf ? (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                              title={
                                gate.blocked
                                  ? (gate.note ?? undefined)
                                  : paused
                                  ? t('nft.listingPausedRelistTitle')
                                  : undefined
                              }
                              onClick={() => setListingModal({ token, mode: 'relist' })}
                              className="btn-secondary flex-1 min-h-[44px]"
                            >
                              {t('nft.listingRelistBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={isWrongNetwork}
                              onClick={() => {
                                cancelTx.reset()
                                setCancellingToken(token)
                              }}
                              className="btn-danger flex-1 min-h-[44px]"
                            >
                              {t('nft.actionCancelListing')}
                            </button>
                          </>
                        ) : isSuspendedSelf ? (
                          <button
                            type="button"
                            disabled={isWrongNetwork}
                            onClick={() => {
                              cancelTx.reset()
                              setCancellingToken(token)
                            }}
                            className="btn-danger flex-1 min-h-[44px]"
                          >
                            {t('nft.actionCancelListing')}
                          </button>
                        ) : isUnverifiedSelf ? (
                          <>
                            <Link to="/account?tab=xac-minh" className="btn-primary flex-1 min-h-[44px]">
                              {t('common.bannerKycVerifyNow')}
                            </Link>
                            <button
                              type="button"
                              disabled={isWrongNetwork}
                              onClick={() => {
                                cancelTx.reset()
                                setCancellingToken(token)
                              }}
                              className="btn-danger flex-1 min-h-[44px]"
                            >
                              {t('nft.actionCancelListing')}
                            </button>
                          </>
                        ) : isInvalidSelf ? (
                          <button
                            type="button"
                            disabled={isWrongNetwork}
                            onClick={() => {
                              cancelTx.reset()
                              setCancellingToken(token)
                            }}
                            className="btn-danger flex-1 min-h-[44px]"
                          >
                            {t('nft.actionCancelStaleBtn')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                            title={
                              gate.blocked
                                ? (gate.note ?? undefined)
                                : paused
                                ? t('nft.listingPausedListTitle')
                                : undefined
                            }
                            onClick={() => setListingModal({ token, mode: 'list' })}
                            className="btn-primary flex-1 min-h-[44px]"
                          >
                            {t('nft.mineListBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <Pagination
                page={safeOwnedPage}
                totalPages={ownedTotalPages}
                totalItems={ownedTokens.length}
                pageSize={PORTFOLIO_PAGE_SIZE}
                onPageChange={(next) => {
                  setOwnedPage(next)
                  scrollToListTop()
                }}
              />
            </>
          )}
        </section>
      )}

      {/* =========================================================
          TAB 2: ĐANG NIÊM YẾT (gồm cả listing stale của mình để hủy)
          ========================================================= */}
      {activeTab === 'listed' && (
        <section id="panel-listed" role="tabpanel" aria-labelledby="tab-listed" className="space-y-4">
          {loading ? (
            <div className="panel-surface p-4 space-y-2.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-[52px] w-full skeleton-shimmer rounded-[6px]" />
              ))}
            </div>
          ) : listedTokens.length === 0 ? (
            <div className="panel-surface p-10 text-center space-y-3">
              <p className="font-sans font-semibold text-base text-[var(--text)]">
                {t('nft.mineEmptyListedTitle')}
              </p>
              <p className="text-xs text-[var(--muted)]">{t('nft.mineEmptyListedDesc')}</p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('owned')}
                  className="btn-primary"
                >
                  {t('nft.mineViewOwnedBtn')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="hidden md:block panel-surface overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--raised)] text-xs font-semibold text-[var(--muted)] select-none [&>th]:font-semibold">
                      <th className="py-2.5 px-4">{t('nft.mineColLot')}</th>
                      <th className="py-2.5 px-3">{t('nft.mineColWork')}</th>
                      <th className="py-2.5 px-3">{t('nft.mineColStatus')}</th>
                      <th className="py-2.5 px-3 text-right">{t('nft.detailPriceLabel')}</th>
                      <th className="py-2.5 px-4 text-right">{t('nft.mineColActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)] text-[13px]">
                    {pagedListedTokens.map((token) => {
                      const listing = token.listing!
                      const name = token.meta?.name || token.lot
                      const isActive = listing.status === 'active'
                      const isSuspended = listing.status === 'suspended'
                      const isUnverified = listing.status === 'unverified'
                      const isStale = listing.status === 'stale'

                      return (
                        <tr
                          key={token.tokenId}
                          className="h-[52px] hover:bg-[var(--raised)] transition-colors duration-180"
                        >
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <Link
                              to={`/item/${token.tokenId}`}
                              className="text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                            >
                              {token.lot}
                            </Link>
                          </td>
                          <td className="py-2.5 px-3">
                            <Link
                              to={`/item/${token.tokenId}`}
                              className="flex items-center gap-3 min-w-0 group"
                            >
                              <div className="w-10 h-10 shrink-0 bg-[#E7E3D8] border border-[var(--hairline)] rounded-[6px] overflow-hidden brightness-[0.92]">
                                <TokenThumb token={token} />
                              </div>
                              <div className="min-w-0">
                                <div
                                  title={name}
                                  className="font-medium text-[var(--text)] group-hover:text-[var(--accent)] truncate max-w-[300px] transition-colors duration-180"
                                >
                                  {name}
                                </div>
                                {!isActive && (
                                  <div className="text-xs text-[var(--warn)]">
                                    {isSuspended
                                      ? t('nft.suspendedNote')
                                      : isUnverified
                                      ? t('nft.unverifiedSelfNote')
                                      : isStale
                                      ? t('nft.mineListingStaleNote')
                                      : t('nft.mineListingUnapprovedNote')}
                                  </div>
                                )}
                              </div>
                            </Link>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isActive ? (
                              <span className="badge badge-accent">{t('nft.detailStatusListed')}</span>
                            ) : isSuspended ? (
                              <span className="badge badge-warn" title={t('nft.suspendedNote')}>
                                {t('nft.suspendedLabel')}
                              </span>
                            ) : isUnverified ? (
                              <span className="badge badge-warn" title={t('nft.unverifiedSelfNote')}>
                                {t('nft.unverifiedLabel')}
                              </span>
                            ) : (
                              <span className="badge badge-warn">{t('nft.detailStatusInvalid')}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular font-mono whitespace-nowrap">
                            <span title={`${listing.priceWei.toString()} wei`}>
                              {formatEth(listing.priceWei)} ETH
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isActive ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                                    title={
                                      gate.blocked
                                        ? (gate.note ?? undefined)
                                        : paused
                                        ? t('nft.listingPausedRelistTitle')
                                        : undefined
                                    }
                                    onClick={() => setListingModal({ token, mode: 'relist' })}
                                    className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.listingRelistBtn')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isWrongNetwork}
                                    onClick={() => {
                                      cancelTx.reset()
                                      setCancellingToken(token)
                                    }}
                                    className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.actionCancelListing')}
                                  </button>
                                </>
                              ) : isSuspended ? (
                                <button
                                  type="button"
                                  disabled={isWrongNetwork}
                                  onClick={() => {
                                    cancelTx.reset()
                                    setCancellingToken(token)
                                  }}
                                  className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                >
                                  {t('nft.actionCancelListing')}
                                </button>
                              ) : isUnverified ? (
                                <>
                                  <Link
                                    to="/account?tab=xac-minh"
                                    className="btn-primary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('common.bannerKycVerifyNow')}
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={isWrongNetwork}
                                    onClick={() => {
                                      cancelTx.reset()
                                      setCancellingToken(token)
                                    }}
                                    className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    {t('nft.actionCancelListing')}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isWrongNetwork}
                                  onClick={() => {
                                    cancelTx.reset()
                                    setCancellingToken(token)
                                  }}
                                  className="btn-danger py-1 px-2.5 min-h-[32px] text-xs"
                                >
                                  {t('nft.actionCancelStaleBtn')}
                                </button>
                              )}
                              <Link
                                to={`/item/${token.tokenId}`}
                                className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                {t('nft.mineViewDetailBtn')}
                              </Link>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Thẻ <768px */}
              <div className="md:hidden space-y-3">
                {pagedListedTokens.map((token) => {
                  const listing = token.listing!
                  const name = token.meta?.name || token.lot
                  const isActive = listing.status === 'active'
                  const isSuspended = listing.status === 'suspended'
                  const isUnverified = listing.status === 'unverified'
                  const isStale = listing.status === 'stale'

                  return (
                    <div key={token.tokenId} className="panel-surface p-3.5 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 shrink-0 bg-[#E7E3D8] border border-[var(--hairline)] rounded-[6px] overflow-hidden brightness-[0.92]">
                          <TokenThumb token={token} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-[var(--muted)]">
                              {token.lot}
                            </span>
                            {isActive ? (
                              <span className="badge badge-accent">{t('nft.detailStatusListed')}</span>
                            ) : isSuspended ? (
                              <span className="badge badge-warn" title={t('nft.suspendedNote')}>
                                {t('nft.suspendedLabel')}
                              </span>
                            ) : isUnverified ? (
                              <span className="badge badge-warn" title={t('nft.unverifiedSelfNote')}>
                                {t('nft.unverifiedLabel')}
                              </span>
                            ) : (
                              <span className="badge badge-warn">{t('nft.detailStatusInvalid')}</span>
                            )}
                          </div>
                          <Link
                            to={`/item/${token.tokenId}`}
                            className="font-medium text-sm text-[var(--text)] hover:text-[var(--accent)] block truncate mt-0.5"
                          >
                            {name}
                          </Link>
                        </div>
                      </div>

                      {!isActive && (
                        <p className="text-xs text-[var(--warn)]">
                          {isSuspended
                            ? t('nft.suspendedNote')
                            : isUnverified
                            ? t('nft.unverifiedSelfNote')
                            : isStale
                            ? t('nft.mineListingStaleNote')
                            : t('nft.mineListingUnapprovedNote')}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-xs border-t border-[var(--line)] pt-2.5">
                        <span className="text-[var(--muted)]">{t('nft.detailPriceLabel')}</span>
                        <span className="tabular font-mono font-semibold text-[var(--text)]">
                          {formatEth(listing.priceWei)} ETH
                        </span>
                      </div>

                      <div className="flex gap-2">
                        {isActive ? (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(paused) || gate.blocked || isWrongNetwork}
                              title={
                                gate.blocked
                                  ? (gate.note ?? undefined)
                                  : paused
                                  ? t('nft.listingPausedRelistTitle')
                                  : undefined
                              }
                              onClick={() => setListingModal({ token, mode: 'relist' })}
                              className="btn-secondary flex-1 min-h-[44px]"
                            >
                              {t('nft.listingRelistBtn')}
                            </button>
                            <button
                              type="button"
                              disabled={isWrongNetwork}
                              onClick={() => {
                                cancelTx.reset()
                                setCancellingToken(token)
                              }}
                              className="btn-danger flex-1 min-h-[44px]"
                            >
                              {t('nft.actionCancelListing')}
                            </button>
                          </>
                        ) : isSuspended ? (
                          <button
                            type="button"
                            disabled={isWrongNetwork}
                            onClick={() => {
                              cancelTx.reset()
                              setCancellingToken(token)
                            }}
                            className="btn-danger flex-1 min-h-[44px]"
                          >
                            {t('nft.actionCancelListing')}
                          </button>
                        ) : isUnverified ? (
                          <>
                            <Link to="/account?tab=xac-minh" className="btn-primary flex-1 min-h-[44px]">
                              {t('common.bannerKycVerifyNow')}
                            </Link>
                            <button
                              type="button"
                              disabled={isWrongNetwork}
                              onClick={() => {
                                cancelTx.reset()
                                setCancellingToken(token)
                              }}
                              className="btn-danger flex-1 min-h-[44px]"
                            >
                              {t('nft.actionCancelListing')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isWrongNetwork}
                            onClick={() => {
                              cancelTx.reset()
                              setCancellingToken(token)
                            }}
                            className="btn-danger flex-1 min-h-[44px]"
                          >
                            {t('nft.actionCancelStaleBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <Pagination
                page={safeListedPage}
                totalPages={listedTotalPages}
                totalItems={listedTokens.length}
                pageSize={PORTFOLIO_PAGE_SIZE}
                onPageChange={(next) => {
                  setListedPage(next)
                  scrollToListTop()
                }}
              />
            </>
          )}
        </section>
      )}

      {/* =========================================================
          TAB 3: MINT MỚI
          ========================================================= */}
      {activeTab === 'mint' && (
        <section id="panel-mint" role="tabpanel" aria-labelledby="tab-mint" className="space-y-5">
          {gate.blocked && gate.note && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]"
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{gate.note}</span>
            </div>
          )}

          {/* Lựa chọn Loại nội dung dạng segmented có icon */}
          <div className="space-y-2">
            <span id="mint-content-type-label" className="block text-xs font-medium text-[var(--muted)]">
              {t('nft.mineMintContentTypeLabel')}
            </span>
            <div
              role="group"
              aria-labelledby="mint-content-type-label"
              className="flex flex-wrap items-center gap-2"
            >
              {MINT_CONTENT_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = mintMode === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMintMode(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-[6px] border transition-colors duration-180 cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)]'
                        : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{t(opt.labelKey)}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {mintMode === 'generative' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Cột trái: Biểu mẫu */}
              <div className="lg:col-span-7 panel-surface p-5 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label htmlFor="mint-name" className="block font-medium text-[var(--text)]">
                    {t('nft.mineMintNameLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                  </label>
                  <input
                    id="mint-name"
                    type="text"
                    required
                    value={mintName}
                    aria-invalid={Boolean(mintNameError)}
                    aria-describedby={mintNameError ? 'mint-name-error' : undefined}
                    onChange={(e) => {
                      setMintName(e.target.value)
                      if (mintNameErrorKey && e.target.value.trim()) {
                        setMintNameErrorKey(null)
                      }
                    }}
                    onBlur={() => {
                      if (!mintName.trim()) {
                        setMintNameErrorKey('nft.mineMintNameRequired')
                      }
                    }}
                    placeholder={t('nft.mineMintGenNamePlaceholder')}
                    className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                      mintNameError
                        ? 'border-[var(--down)] focus:border-[var(--down)]'
                        : 'border-[var(--edge)] focus:border-[var(--accent)]'
                    }`}
                  />
                  {mintNameError && (
                    <p id="mint-name-error" role="alert" className="text-[var(--down)]">
                      {mintNameError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mint-gen-category" className="block font-medium text-[var(--text)]">
                    {t('nft.mineMintCategoryLabel')}
                  </label>
                  <select
                    id="mint-gen-category"
                    value={generativeCategory}
                    onChange={(e) => setGenerativeCategory(e.target.value)}
                    className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
                  >
                    {GENERATIVE_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {categoryLabel(opt.categoryId, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mint-desc" className="block font-medium text-[var(--text)]">
                    {t('nft.mineMintDescLabel')}
                  </label>
                  <textarea
                    id="mint-desc"
                    rows={2}
                    value={mintDesc}
                    onChange={(e) => setMintDesc(e.target.value)}
                    placeholder={t('nft.mineMintGenDescPlaceholder')}
                    className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span id="mint-motif-label" className="block font-medium text-[var(--text)]">
                      {t('nft.mineMintMotifHeading')}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {t('nft.mineMintMotifCount', { count: PATTERNS.length })}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-labelledby="mint-motif-label"
                    className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[340px] overflow-y-auto pr-1"
                  >
                    {PATTERNS.map((p) => {
                      const active = selectedPattern === p.id
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPattern(p.id)}
                          aria-pressed={active}
                          title={`${p.name} · ${localizeRegion(p.region, lang)}`}
                          className={`group flex flex-col rounded-[6px] border overflow-hidden text-left transition-colors duration-180 cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                              : 'border-[var(--edge)] hover:border-[var(--edge-hover)]'
                          }`}
                        >
                          <span className="block aspect-square w-full">
                            <GenerativeArt tokenId={mintSeed} pattern={p.id} />
                          </span>
                          <span
                            className={`block px-1.5 py-1 text-[12px] leading-tight truncate ${
                              active
                                ? 'bg-[var(--accent-soft)] text-[var(--text)] font-semibold'
                                : 'bg-[var(--raised)] text-[var(--muted)] group-hover:text-[var(--text)]'
                            }`}
                          >
                            {p.name}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mint-seed" className="block font-medium text-[var(--text)]">
                    {t('nft.mineMintSeedShort')}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="mint-seed"
                      type="number"
                      min={0}
                      step={1}
                      value={mintSeed}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        setMintSeed(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0)
                      }}
                      className="w-36 h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm tabular font-mono text-[var(--text)] focus:border-[var(--accent)] transition-colors duration-180"
                    />
                    <button
                      type="button"
                      onClick={() => setMintSeed(Math.floor(Math.random() * 10000))}
                      className="btn-secondary h-10"
                    >
                      <Shuffle size={14} aria-hidden="true" />
                      <span>{t('nft.mineMintRandomSeed')}</span>
                    </button>
                  </div>
                </div>

                {/* Thuộc tính tùy chọn */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--hairline)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text)]">
                      {t('nft.mineMintCustomAttrsLabel')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomAttrs((prev) => [...prev, { trait_type: '', value: '' }])
                      }
                      className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>{t('nft.mineMintAddAttrBtn')}</span>
                    </button>
                  </div>

                  {customAttrs.length > 0 && (
                    <div className="space-y-2">
                      {customAttrs.map((attr, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            aria-label={t('nft.mineMintAttrNameAria', { index: idx + 1 })}
                            placeholder={t('nft.mineMintAttrNamePlaceholder')}
                            value={attr.trait_type}
                            onChange={(e) => {
                              const next = customAttrs.slice()
                              next[idx] = { ...next[idx], trait_type: e.target.value }
                              setCustomAttrs(next)
                            }}
                            className="col-span-5 h-9 px-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                          />
                          <input
                            type="text"
                            aria-label={t('nft.mineMintAttrValueAria', { index: idx + 1 })}
                            placeholder={t('nft.mineMintAttrValuePlaceholder')}
                            value={attr.value}
                            onChange={(e) => {
                              const next = customAttrs.slice()
                              next[idx] = { ...next[idx], value: e.target.value }
                              setCustomAttrs(next)
                            }}
                            className="col-span-5 h-9 px-2.5 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-xs text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                          />
                          <button
                            type="button"
                            aria-label={t('nft.mineMintRemoveAttrAria', { index: idx + 1 })}
                            onClick={() =>
                              setCustomAttrs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="col-span-2 h-9 inline-flex items-center justify-center rounded-[6px] border border-[var(--edge)] bg-[var(--raised)] text-[var(--muted)] hover:text-[var(--down)] hover:border-[var(--down-border)] transition-colors duration-180 cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 space-y-3">
                  <button
                    type="button"
                    onClick={() => void handleMint()}
                    disabled={mintTx.isBusy || isWrongNetwork || gate.blocked || !mintName.trim()}
                    title={gate.blocked ? (gate.note ?? undefined) : undefined}
                    className="btn-primary w-full py-2.5"
                  >
                    {mintTx.isBusy ? (
                      <>
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        <span>{t('nft.mineMintingShortBtn')}</span>
                      </>
                    ) : (
                      <span>{t('nft.mineMintShortBtn')}</span>
                    )}
                  </button>
                  <TxStatusBanner state={mintTx.state} />
                </div>
              </div>

              {/* Cột phải: Xem trước & kích thước data-URI */}
              <div className="lg:col-span-5 panel-surface p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text)]">
                    {t('nft.minePreviewLabel')}
                  </span>
                  <span className="text-xs text-[var(--muted)]">
                    {t('nft.mineMintSeedShort')}{' '}
                    <span className="tabular font-mono text-[var(--text)]">{mintSeed}</span>
                  </span>
                </div>

                <div className="aspect-square w-full max-w-[300px] mx-auto bg-[#E7E3D8] border border-[var(--line)] rounded-[10px] overflow-hidden">
                  <GenerativeArt
                    tokenId={mintSeed}
                    pattern={selectedPattern}
                    label={t('nft.mineMintGenPreviewAria', {
                      name: selectedMotif.name,
                      seed: mintSeed,
                    })}
                  />
                </div>
                <p className="text-center text-xs text-[var(--muted)]">
                  <span className="block text-sm text-[var(--text)] font-medium">{selectedMotif.name}</span>
                  {t('nft.mineMintInspiredBy', { region: localizeRegion(selectedMotif.region, lang) })}
                </p>

                <MetadataSizeCard byteSize={metadataByteSize} />
              </div>
            </div>
          ) : mintMode === 'uri' ? (
            <div className="max-w-xl panel-surface p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label htmlFor="mint-custom-uri" className="block font-medium text-[var(--text)]">
                  {t('nft.mineUriPrefix')}
                  <span className="font-mono">ipfs://</span> {t('nft.mineUriOr')}{' '}
                  <span className="font-mono">https://</span>)
                </label>
                <input
                  id="mint-custom-uri"
                  type="text"
                  value={customUri}
                  aria-invalid={Boolean(customUriError)}
                  aria-describedby={customUriError ? 'mint-uri-error' : 'mint-uri-helper'}
                  onChange={(e) => {
                    const next = e.target.value
                    setCustomUri(next)
                    if (customUriErrorKey) {
                      setCustomUriErrorKey(validateExternalTokenUri(next))
                    }
                  }}
                  onBlur={() => {
                    if (customUri.trim()) {
                      setCustomUriErrorKey(validateExternalTokenUri(customUri))
                    }
                  }}
                  placeholder="ipfs://bafybeih.../metadata.json"
                  className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm font-mono text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                    customUriError
                      ? 'border-[var(--down)] focus:border-[var(--down)]'
                      : 'border-[var(--edge)] focus:border-[var(--accent)]'
                  }`}
                />
                {customUriError && (
                  <p id="mint-uri-error" role="alert" className="text-[var(--down)]">
                    {customUriError}
                  </p>
                )}
                <p id="mint-uri-helper" className="text-[var(--muted)]">
                  {t('nft.mineUriHelperPrefix')}
                  <span className="tabular font-mono text-[var(--text)]">{shortAddr(address)}</span>
                  {t('nft.mineUriHelperSuffix')}
                </p>
                <p className="text-[var(--muted)] leading-relaxed">{t('nft.mineUriSsrfNote')}</p>
              </div>

              <button
                type="button"
                onClick={() => void handleMint()}
                disabled={mintTx.isBusy || isWrongNetwork || gate.blocked || !customUri.trim()}
                title={gate.blocked ? (gate.note ?? undefined) : undefined}
                className="btn-primary w-full py-2.5"
              >
                {mintTx.isBusy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>{t('nft.mineMintingShortBtn')}</span>
                  </>
                ) : (
                  <span>{t('nft.mineMintShortBtn')}</span>
                )}
              </button>

              <TxStatusBanner state={mintTx.state} />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Cột trái: Biểu mẫu 3 mẫu on-chain mới */}
              <div className="lg:col-span-7 panel-surface p-5 space-y-4 text-xs">
                {mintMode === 'game' && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="game-name" className="block font-medium text-[var(--text)]">
                        {t('nft.mineGameNameLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                      </label>
                      <input
                        id="game-name"
                        type="text"
                        maxLength={40}
                        required
                        value={gameName}
                        aria-invalid={Boolean(gameNameError)}
                        aria-describedby={gameNameError ? 'game-name-error' : undefined}
                        onChange={(e) => {
                          setGameName(e.target.value)
                          if (gameNameErrorKey && e.target.value.trim()) setGameNameErrorKey(null)
                        }}
                        onBlur={() => {
                          if (!gameName.trim()) setGameNameErrorKey('nft.mineGameNameRequired')
                        }}
                        placeholder={t('nft.mineGameNamePlaceholder')}
                        className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] transition-colors duration-180 ${
                          gameNameError
                            ? 'border-[var(--down)] focus:border-[var(--down)]'
                            : 'border-[var(--edge)] focus:border-[var(--accent)]'
                        }`}
                      />
                      {gameNameError && (
                        <p id="game-name-error" role="alert" className="text-[var(--down)]">
                          {gameNameError}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="game-title" className="block font-medium text-[var(--text)]">
                          {t('nft.mineGameTitleLabel')}
                        </label>
                        <input
                          id="game-title"
                          type="text"
                          maxLength={30}
                          value={gameTitle}
                          onChange={(e) => setGameTitle(e.target.value)}
                          placeholder="Atalier Quest"
                          className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="game-type" className="block font-medium text-[var(--text)]">
                          {t('nft.mineGameTypeLabel')}
                        </label>
                        <select
                          id="game-type"
                          value={gameType}
                          onChange={(e) => setGameType(e.target.value as GameItemType)}
                          className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
                        >
                          {GAME_ITEM_TYPES.map((itemType) => (
                            <option key={itemType} value={itemType}>
                              {t(GAME_ITEM_TYPE_KEYS[itemType])}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="game-rarity" className="block font-medium text-[var(--text)]">
                          {t('nft.mineGameRarityLabel')}
                        </label>
                        <select
                          id="game-rarity"
                          value={gameRarity}
                          onChange={(e) => setGameRarity(e.target.value as GameRarity)}
                          className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
                        >
                          {GAME_RARITIES.map((r) => (
                            <option key={r} value={r}>
                              {t(GAME_RARITY_KEYS[r])}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="game-power" className="block font-medium text-[var(--text)]">
                          {t('nft.mineGamePowerLabel')}
                        </label>
                        <input
                          id="game-power"
                          type="number"
                          min={1}
                          max={100}
                          step={1}
                          value={gamePower}
                          aria-invalid={Boolean(gamePowerError)}
                          aria-describedby={gamePowerError ? 'game-power-error' : undefined}
                          onChange={(e) => {
                            setGamePower(e.target.value)
                            setGamePowerErrorKey(validateGamePower(e.target.value))
                          }}
                          className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm tabular font-mono text-[var(--text)] ${
                            gamePowerError
                              ? 'border-[var(--down)] focus:border-[var(--down)]'
                              : 'border-[var(--edge)] focus:border-[var(--accent)]'
                          }`}
                        />
                        {gamePowerError && (
                          <p id="game-power-error" role="alert" className="text-[var(--down)]">
                            {gamePowerError}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="game-seed" className="block font-medium text-[var(--text)]">
                        {t('nft.mineSeedWord')}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="game-seed"
                          type="number"
                          min={0}
                          step={1}
                          value={gameSeed}
                          onChange={(e) => {
                            const n = Number(e.target.value)
                            setGameSeed(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0)
                          }}
                          className="w-36 h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm tabular font-mono text-[var(--text)] focus:border-[var(--accent)]"
                        />
                        <button
                          type="button"
                          onClick={() => setGameSeed(Math.floor(Math.random() * 10000))}
                          className="btn-secondary h-10"
                        >
                          <Shuffle size={14} aria-hidden="true" />
                          <span>{t('nft.mineMintRandomSeed')}</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mintMode === 've-su-kien' && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="event-name" className="block font-medium text-[var(--text)]">
                        {t('nft.mineEventNameLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                      </label>
                      <input
                        id="event-name"
                        type="text"
                        maxLength={40}
                        required
                        value={eventName}
                        aria-invalid={Boolean(eventNameError)}
                        aria-describedby={eventNameError ? 'event-name-error' : undefined}
                        onChange={(e) => {
                          setEventName(e.target.value)
                          if (eventNameErrorKey && e.target.value.trim()) setEventNameErrorKey(null)
                        }}
                        onBlur={() => {
                          if (!eventName.trim()) setEventNameErrorKey('nft.mineEventNameRequired')
                        }}
                        placeholder={t('nft.mineEventNamePlaceholder')}
                        className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] ${
                          eventNameError
                            ? 'border-[var(--down)] focus:border-[var(--down)]'
                            : 'border-[var(--edge)] focus:border-[var(--accent)]'
                        }`}
                      />
                      {eventNameError && (
                        <p id="event-name-error" role="alert" className="text-[var(--down)]">
                          {eventNameError}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="event-date" className="block font-medium text-[var(--text)]">
                          {t('nft.mineEventDateLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                        </label>
                        <input
                          id="event-date"
                          type="date"
                          required
                          value={eventDate}
                          aria-invalid={Boolean(eventDateError)}
                          aria-describedby={eventDateError ? 'event-date-error' : undefined}
                          onChange={(e) => {
                            setEventDate(e.target.value)
                            if (eventDateErrorKey && e.target.value.trim()) setEventDateErrorKey(null)
                          }}
                          onBlur={() => {
                            if (!eventDate.trim()) setEventDateErrorKey('nft.mineEventDateRequired')
                          }}
                          className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm font-mono text-[var(--text)] ${
                            eventDateError
                              ? 'border-[var(--down)] focus:border-[var(--down)]'
                              : 'border-[var(--edge)] focus:border-[var(--accent)]'
                          }`}
                        />
                        {eventDateError && (
                          <p id="event-date-error" role="alert" className="text-[var(--down)]">
                            {eventDateError}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="event-tier" className="block font-medium text-[var(--text)]">
                          {t('nft.mineEventTierLabel')}
                        </label>
                        <select
                          id="event-tier"
                          value={ticketTier}
                          onChange={(e) => setTicketTier(e.target.value as TicketTier)}
                          className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
                        >
                          {TICKET_TIERS.map((tier) => (
                            <option key={tier} value={tier}>
                              {t(TICKET_TIER_KEYS[tier])}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="event-venue" className="block font-medium text-[var(--text)]">
                        {t('nft.mineEventVenueLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                      </label>
                      <input
                        id="event-venue"
                        type="text"
                        maxLength={40}
                        required
                        value={eventVenue}
                        aria-invalid={Boolean(eventVenueError)}
                        aria-describedby={eventVenueError ? 'event-venue-error' : undefined}
                        onChange={(e) => {
                          setEventVenue(e.target.value)
                          if (eventVenueErrorKey && e.target.value.trim()) setEventVenueErrorKey(null)
                        }}
                        onBlur={() => {
                          if (!eventVenue.trim()) setEventVenueErrorKey('nft.mineEventVenueRequired')
                        }}
                        placeholder={t('nft.mineEventVenuePlaceholder')}
                        className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] ${
                          eventVenueError
                            ? 'border-[var(--down)] focus:border-[var(--down)]'
                            : 'border-[var(--edge)] focus:border-[var(--accent)]'
                        }`}
                      />
                      {eventVenueError && (
                        <p id="event-venue-error" role="alert" className="text-[var(--down)]">
                          {eventVenueError}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="ticket-code" className="block font-medium text-[var(--text)]">
                        {t('nft.mineTicketCodeLabel')}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="ticket-code"
                          type="text"
                          maxLength={15}
                          value={ticketCode}
                          aria-invalid={Boolean(ticketCodeError)}
                          aria-describedby={ticketCodeError ? 'ticket-code-error' : undefined}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase()
                            setTicketCode(val)
                            if (ticketCodeErrorKey && /^AT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(val.trim())) {
                              setTicketCodeErrorKey(null)
                            }
                          }}
                          className={`w-48 h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm tabular font-mono text-[var(--text)] ${
                            ticketCodeError
                              ? 'border-[var(--down)] focus:border-[var(--down)]'
                              : 'border-[var(--edge)] focus:border-[var(--accent)]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextSeed = Math.floor(Math.random() * 1_000_000)
                            setTicketCode(ticketCodeFromSeed(nextSeed))
                            setTicketCodeErrorKey(null)
                          }}
                          className="btn-secondary h-10"
                        >
                          <Shuffle size={14} aria-hidden="true" />
                          <span>{t('nft.mineTicketRegenerateBtn')}</span>
                        </button>
                      </div>
                      {ticketCodeError && (
                        <p id="ticket-code-error" role="alert" className="text-[var(--down)]">
                          {ticketCodeError}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {mintMode === 'am-nhac' && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="music-title" className="block font-medium text-[var(--text)]">
                        {t('nft.mineMusicTitleLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                      </label>
                      <input
                        id="music-title"
                        type="text"
                        maxLength={40}
                        required
                        value={musicTitle}
                        aria-invalid={Boolean(musicTitleError)}
                        aria-describedby={musicTitleError ? 'music-title-error' : undefined}
                        onChange={(e) => {
                          setMusicTitle(e.target.value)
                          if (musicTitleErrorKey && e.target.value.trim()) setMusicTitleErrorKey(null)
                        }}
                        onBlur={() => {
                          if (!musicTitle.trim()) setMusicTitleErrorKey('nft.mineMusicTitleRequired')
                        }}
                        placeholder={t('nft.mineMusicTitlePlaceholder')}
                        className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] ${
                          musicTitleError
                            ? 'border-[var(--down)] focus:border-[var(--down)]'
                            : 'border-[var(--edge)] focus:border-[var(--accent)]'
                        }`}
                      />
                      {musicTitleError && (
                        <p id="music-title-error" role="alert" className="text-[var(--down)]">
                          {musicTitleError}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="music-artist" className="block font-medium text-[var(--text)]">
                          {t('nft.mineMusicArtistLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                        </label>
                        <input
                          id="music-artist"
                          type="text"
                          maxLength={30}
                          required
                          value={musicArtist}
                          aria-invalid={Boolean(musicArtistError)}
                          aria-describedby={musicArtistError ? 'music-artist-error' : undefined}
                          onChange={(e) => {
                            setMusicArtist(e.target.value)
                            if (musicArtistErrorKey && e.target.value.trim()) setMusicArtistErrorKey(null)
                          }}
                          onBlur={() => {
                            if (!musicArtist.trim()) setMusicArtistErrorKey('nft.mineMusicArtistRequired')
                          }}
                          placeholder={t('nft.mineMusicArtistPlaceholder')}
                          className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] ${
                            musicArtistError
                              ? 'border-[var(--down)] focus:border-[var(--down)]'
                              : 'border-[var(--edge)] focus:border-[var(--accent)]'
                          }`}
                        />
                        {musicArtistError && (
                          <p id="music-artist-error" role="alert" className="text-[var(--down)]">
                            {musicArtistError}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="music-genre" className="block font-medium text-[var(--text)]">
                          {t('nft.mineMusicGenreLabel')}
                        </label>
                        <select
                          id="music-genre"
                          value={musicGenre}
                          onChange={(e) => setMusicGenre(e.target.value as MusicGenre)}
                          className="w-full h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] focus:border-[var(--accent)] cursor-pointer"
                        >
                          {MUSIC_GENRES.map((g) => (
                            <option key={g} value={g}>
                              {t(MUSIC_GENRE_KEYS[g])}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="music-duration" className="block font-medium text-[var(--text)]">
                          {t('nft.mineMusicDurationLabel')} <span aria-hidden="true" className="text-[var(--down)]">*</span>
                        </label>
                        <input
                          id="music-duration"
                          type="text"
                          value={musicDuration}
                          aria-invalid={Boolean(musicDurationError)}
                          aria-describedby={musicDurationError ? 'music-duration-error' : undefined}
                          onChange={(e) => {
                            setMusicDuration(e.target.value)
                            setMusicDurationErrorKey(
                              isValidDuration(e.target.value)
                                ? null
                                : 'nft.mineMusicDurationError',
                            )
                          }}
                          placeholder="3:45"
                          className={`w-full h-10 px-3 bg-[var(--raised)] border rounded-[6px] text-sm tabular font-mono text-[var(--text)] placeholder-[var(--muted)] ${
                            musicDurationError
                              ? 'border-[var(--down)] focus:border-[var(--down)]'
                              : 'border-[var(--edge)] focus:border-[var(--accent)]'
                          }`}
                        />
                        {musicDurationError && (
                          <p id="music-duration-error" role="alert" className="text-[var(--down)]">
                            {musicDurationError}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="music-seed" className="block font-medium text-[var(--text)]">
                          {t('nft.mineSeedWord')}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="music-seed"
                            type="number"
                            min={0}
                            step={1}
                            value={musicSeed}
                            onChange={(e) => {
                              const n = Number(e.target.value)
                              setMusicSeed(Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0)
                            }}
                            className="w-32 h-10 px-3 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm tabular font-mono text-[var(--text)] focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            onClick={() => setMusicSeed(Math.floor(Math.random() * 10000))}
                            className="btn-secondary h-10"
                          >
                            <Shuffle size={14} aria-hidden="true" />
                            <span>{t('nft.mineMintRandomSeed')}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="template-desc" className="block font-medium text-[var(--text)]">
                    {t('nft.mineMintDescLabel')}
                  </label>
                  <textarea
                    id="template-desc"
                    rows={2}
                    value={mintDesc}
                    onChange={(e) => setMintDesc(e.target.value)}
                    placeholder={t('nft.mineTemplateDescPlaceholder')}
                    className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>

                <div className="pt-2 space-y-3">
                  <button
                    type="button"
                    onClick={() => void handleMint()}
                    disabled={mintTx.isBusy || isWrongNetwork || gate.blocked}
                    title={gate.blocked ? (gate.note ?? undefined) : undefined}
                    className="btn-primary w-full py-2.5"
                  >
                    {mintTx.isBusy ? (
                      <>
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        <span>{t('nft.mineMintingShortBtn')}</span>
                      </>
                    ) : (
                      <span>{t('nft.mineMintShortBtn')}</span>
                    )}
                  </button>
                  <TxStatusBanner state={mintTx.state} />
                </div>
              </div>

              {/* Cột phải: Xem trước SVG qua <img>, danh sách thuộc tính sẽ ghi, kích thước tokenURI */}
              {templatePreviewMeta && (
                <div className="lg:col-span-5 panel-surface p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text)]">
                      {t('nft.minePreviewLabel')}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {mintMode === 've-su-kien' ? (
                        <span className="tabular font-mono text-[var(--text)]">{ticketCode}</span>
                      ) : (
                        <>
                          {t('nft.mineSeedWord')}{' '}
                          <span className="tabular font-mono text-[var(--text)]">
                            {mintMode === 'game' ? gameSeed : musicSeed}
                          </span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="aspect-square w-full max-w-[300px] mx-auto bg-[var(--raised)] border border-[var(--line)] rounded-[10px] overflow-hidden">
                    <img
                      src={templatePreviewMeta.image}
                      alt={t('nft.mineTemplatePreviewAlt', {
                        name: templatePreviewMeta.name || t('nft.mineTemplateDefaultName'),
                      })}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[var(--text)]">
                      {t('nft.mineTemplateAttrsHeading')}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {templatePreviewMeta.attributes.map((attr) => (
                        <div
                          key={attr.trait_type}
                          className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-2 min-w-0"
                        >
                          <div className="text-[11px] text-[var(--muted)] truncate">
                            {attr.trait_type}
                          </div>
                          <div className="text-xs font-medium text-[var(--text)] truncate">
                            {String(attr.value)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <MetadataSizeCard byteSize={templateByteSize} />
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* =========================================================
          TAB 4: VẬT PHẨM ĐÃ MUA Ở CỬA HÀNG VND
          ========================================================= */}
      {activeTab === 'vnd-shop' && (
        <section id="panel-vnd-shop" role="tabpanel" aria-labelledby="tab-vnd-shop" className="space-y-4">
          {authStatus === 'authenticated' ? (
            <ShopOrdersSection onCompletedCountChange={setVndOwnedCount} />
          ) : (
            <div className="panel-surface p-6 text-center space-y-3 text-xs">
              <p className="text-[var(--muted)]">{t('nft.mineVndShopLoginNote')}</p>
              <Link to="/login?next=/portfolio" className="btn-primary inline-flex px-4 py-2">
                {t('nft.mineVndShopLoginBtn')}
              </Link>
            </div>
          )}
        </section>
      )}

      {/* =========================================================
          DIALOG NIÊM YẾT / ĐỔI GIÁ 2 BƯỚC (dùng chung ListingModal)
          ========================================================= */}
      <ListingModal
        open={listingModal !== null}
        token={listingModal?.token ?? null}
        mode={listingModal?.mode ?? 'list'}
        onClose={() => setListingModal(null)}
        onSuccess={() => void load()}
      />

      {/* =========================================================
          DIALOG XÁC NHẬN HỦY NIÊM YẾT
          ========================================================= */}
      <ModalDialog
        open={cancellingToken !== null}
        onClose={() => {
          if (!cancelTx.isBusy) {
            cancelTx.reset()
            setCancellingToken(null)
          }
        }}
        disableClose={cancelTx.isBusy}
        title={
          cancellingToken?.listing?.status === 'stale' ||
          cancellingToken?.listing?.status === 'unapproved'
            ? t('nft.actionCancelStaleBtn')
            : t('nft.actionCancelListing')
        }
        subtitle={cancellingToken?.lot}
        maxWidthClass="max-w-sm"
      >
        {cancellingToken && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--muted)] leading-relaxed">
              <strong className="text-[var(--text)]">{cancellingToken.lot}</strong>
              {t('nft.mineCancelDialogBodySuffix')}
            </p>

            <TxStatusBanner state={cancelTx.state} />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!cancelTx.isBusy) {
                    cancelTx.reset()
                    setCancellingToken(null)
                  }
                }}
                disabled={cancelTx.isBusy}
                className="btn-secondary flex-1"
              >
                {t('nft.actionKeepListingBtn')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                disabled={cancelTx.isBusy || isWrongNetwork}
                className="btn-danger flex-1"
              >
                {cancelTx.isBusy ? t('nft.actionProcessing') : t('nft.actionCancelListing')}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  )
}
