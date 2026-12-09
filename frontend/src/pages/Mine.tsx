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
} from 'lucide-react'
import { useWallet } from '../context/WalletContext'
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
import { copyText } from '../lib/clipboard'
import GenerativeArt, {
  PATTERNS,
  type ArtPattern,
  type CustomArtAttribute,
  createNftMetadataDataUri,
  getByteSize,
} from '../components/GenerativeArt'
import TxStatusBanner from '../components/TxStatusBanner'
import HiddenArtPlaceholder from '../components/HiddenArtPlaceholder'
import ModalDialog from '../components/ModalDialog'
import ListingModal from '../components/ListingModal'

type PortfolioTab = 'owned' | 'listed' | 'mint'
type MintSourceMode = 'generative' | 'uri'

// Ngưỡng khuyến nghị cho tokenURI on-chain: metadata của bộ sưu tập Địa hình nằm trong 1.8–3.1 KB.
const MAX_RECOMMENDED_BYTES = 4096

const TABS: { id: PortfolioTab; label: string }[] = [
  { id: 'owned', label: 'Đang sở hữu' },
  { id: 'listed', label: 'Đang niêm yết' },
  { id: 'mint', label: 'Mint mới' },
]

function validateExternalTokenUri(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return 'Vui lòng nhập đường dẫn tokenURI (ipfs:// hoặc https://).'
  }
  if (!trimmed.startsWith('ipfs://') && !trimmed.startsWith('https://')) {
    return 'URI phải bắt đầu bằng ipfs:// hoặc https://.'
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
  const {
    signer,
    address,
    balanceEth,
    isWrongNetwork,
    isConnecting,
    connect,
    switchNetwork,
  } = useWallet()
  const { paused } = useMarketplaceConfig()

  const mintTx = useTx()
  const cancelTx = useTx()
  const withdrawTx = useTx()

  const [activeTab, setActiveTab] = useState<PortfolioTab>('owned')
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const [myTokens, setMyTokens] = useState<NftItem[]>([])
  const [proceeds, setProceeds] = useState<bigint | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [copiedAddress, setCopiedAddress] = useState(false)

  // Modal niêm yết / đổi giá 2 bước & modal hủy niêm yết
  const [listingModal, setListingModal] = useState<{
    token: NftItem
    mode: 'list' | 'relist'
  } | null>(null)
  const [cancellingToken, setCancellingToken] = useState<NftItem | null>(null)

  // Mint mới state
  const [mintMode, setMintMode] = useState<MintSourceMode>('generative')
  const [mintName, setMintName] = useState('')
  const [mintNameError, setMintNameError] = useState<string | null>(null)
  const [mintDesc, setMintDesc] = useState('')
  const [selectedPattern, setSelectedPattern] = useState<ArtPattern>('vinh')
  const [mintSeed, setMintSeed] = useState<number>(1)
  const [customAttrs, setCustomAttrs] = useState<CustomArtAttribute[]>([])
  const [customUri, setCustomUri] = useState('')
  const [customUriError, setCustomUriError] = useState<string | null>(null)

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
      setLoadError(null)
    }
    try {
      const [mine, p] = await Promise.all([
        dataSource.getNftsByOwner(address),
        dataSource.getProceeds(address),
      ])
      if (addressRef.current !== address) return
      setMyTokens(mine)
      setProceeds(p)
      setLoadError(null)
    } catch (err) {
      if (!silent && addressRef.current === address) {
        setLoadError(decodeErrorText(err))
      }
    } finally {
      loadInFlightRef.current = false
      if (!silent && addressRef.current === address) {
        setLoading(false)
      }
    }
  }, [address])

  useEffect(() => {
    document.title = 'Danh mục — Atelier'
    if (address) {
      void load()
    }
  }, [address, load])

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

  const generatedDataUri = useMemo(
    () =>
      createNftMetadataDataUri(
        mintName,
        mintDesc,
        mintSeed,
        selectedPattern,
        customAttrs,
      ),
    [mintName, mintDesc, mintSeed, selectedPattern, customAttrs],
  )

  const selectedMotif = PATTERNS.find((p) => p.id === selectedPattern) ?? PATTERNS[0]

  const metadataByteSize = useMemo(
    () => getByteSize(generatedDataUri),
    [generatedDataUri],
  )
  const isOversizedMetadata = metadataByteSize > MAX_RECOMMENDED_BYTES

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

  // ==========================================
  // 1. Mint NFT mới (đọc tokenId từ event NFTMinted)
  // ==========================================
  const handleMint = async () => {
    if (!signer || !address || isWrongNetwork) return

    let finalUri = ''
    if (mintMode === 'generative') {
      if (!mintName.trim()) {
        setMintNameError('Vui lòng nhập tên tác phẩm trước khi mint.')
        return
      }
      setMintNameError(null)
      finalUri = generatedDataUri
    } else {
      const uriErr = validateExternalTokenUri(customUri)
      if (uriErr) {
        setCustomUriError(uriErr)
        return
      }
      setCustomUriError(null)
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
        signingTitle: 'Mint tác phẩm mới',
        pendingTitle: `Đang mint trên ${ACTIVE_NETWORK.name}…`,
        errorTitle: 'Mint thất bại',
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
              title: `Đã mint ${mintedLot}`,
              message: `${mintedLot} đã được ghi nhận vào ví của bạn.`,
              invalidateTokenId: mintedTokenId,
              action: {
                label: 'Niêm yết ngay',
                onClick: () => {
                  void handleOpenListAfterMint(mintedTokenId!)
                },
              },
            }
          }

          return {
            title: 'Đã mint tác phẩm mới',
            message: 'Tác phẩm mới đã được ghi nhận vào ví của bạn.',
          }
        },
        onConfirmed: () => {
          setMintName('')
          setMintNameError(null)
          setMintDesc('')
          setCustomAttrs([])
          setCustomUri('')
          setCustomUriError(null)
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
        signingTitle: `Hủy niêm yết ${lot}`,
        pendingTitle: `Đang hủy niêm yết ${lot}…`,
        successTitle: `Đã hủy niêm yết ${lot}`,
        successMessage: `${lot} đã được gỡ khỏi phòng tranh.`,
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
        signingTitle: 'Rút về ví',
        pendingTitle: 'Đang chuyển tiền bán về ví…',
        successTitle: `Đã rút ${formatEthExact(amountToWithdraw)} ETH về ví`,
        successMessage: 'Toàn bộ tiền bán chờ rút đã chuyển vào ví của bạn.',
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
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="panel-surface p-8 space-y-4">
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">Danh mục</h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            Nối ví để xem tác phẩm bạn đang sở hữu, quản lý niêm yết, rút tiền bán và mint tác phẩm mới.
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
                <span>{isConnecting ? 'Đang nối ví…' : 'Nối ví'}</span>
              </button>
            ) : (
              <a
                href="https://metamask.io/download/"
                target="_blank"
                rel="noreferrer"
                className="btn-primary px-5 py-2.5"
              >
                <span>Cài MetaMask</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    )
  }

  const getTabCount = (id: PortfolioTab): number | null => {
    if (id === 'owned') return ownedTokens.length
    if (id === 'listed') return listedTokens.length
    return null
  }

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6">
      {/* Đầu trang */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">Danh mục</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Quản lý tác phẩm sở hữu, niêm yết, tiền bán chờ rút và mint tác phẩm mới.
          </p>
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
          <span>Làm mới</span>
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
            <span>
              Ví đang ở mạng khác. Hãy chuyển sang {ACTIVE_NETWORK.name} để thực hiện niêm yết, hủy, rút tiền hoặc mint.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void switchNetwork()}
            className="btn-warn shrink-0"
          >
            Chuyển sang {ACTIVE_NETWORK.name}
          </button>
        </div>
      )}

      {paused && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3.5 rounded-[10px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)]"
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Sàn đang tạm dừng: chức năng niêm yết mới bị khóa. Hủy niêm yết và rút về ví vẫn hoạt động.
          </span>
        </div>
      )}

      {/* 3 Thẻ đầu trang: Địa chỉ + Số dư | Tổng quan | Tiền bán chờ rút */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Thẻ 1: Địa chỉ & Số dư ETH */}
        <div className="panel-surface p-4 space-y-2">
          <div className="text-xs text-[var(--muted)]">Ví đang kết nối</div>
          <div className="flex items-center gap-2">
            <span title={address} className="tabular font-mono text-lg font-semibold text-[var(--text)]">
              {shortAddr(address)}
            </span>
            <button
              type="button"
              onClick={copyWalletAddress}
              aria-label="Sao chép địa chỉ ví"
              title="Sao chép địa chỉ ví"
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
            Số dư:{' '}
            <span className="tabular font-mono text-[var(--text)] font-medium">
              {balanceEth ?? '—'} ETH
            </span>
          </div>
        </div>

        {/* Thẻ 2: Tác phẩm */}
        <div className="panel-surface p-4 space-y-2">
          <div className="text-xs text-[var(--muted)]">Tác phẩm của bạn</div>
          <div className="flex items-baseline gap-2">
            <span className="tabular font-mono text-xl font-bold text-[var(--text)]">
              {ownedTokens.length}
            </span>
            <span className="text-xs text-[var(--muted)]">đang sở hữu</span>
          </div>
          <div className="text-xs text-[var(--muted)]">
            Đang niêm yết:{' '}
            <span className="tabular font-mono text-[var(--accent)] font-medium">
              {listedTokens.length}
            </span>
          </div>
        </div>

        {/* Thẻ 3: Tiền bán chờ rút (proceeds(account)) */}
        <div className="panel-surface p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--muted)]">Tiền bán chờ rút</div>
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
                  ? `Hãy chuyển sang ${ACTIVE_NETWORK.name}`
                  : proceeds === 0n
                  ? 'Chưa có tiền bán để rút'
                  : undefined
              }
              className="btn-primary shrink-0"
            >
              {withdrawTx.isBusy ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Đang rút…</span>
                </>
              ) : (
                <span>Rút về ví</span>
              )}
            </button>
          </div>

          {proceeds === 0n && (
            <p className="text-xs text-[var(--muted)]">
              Chưa có tiền bán để rút (tiền thu từ giao dịch bán sẽ cộng vào mục này).
            </p>
          )}

          <TxStatusBanner state={withdrawTx.state} />
        </div>
      </div>

      {/* Thanh Tab (role="tablist" chuẩn a11y, phím mũi tên) */}
      <div className="border-b border-[var(--hairline)]">
        <div role="tablist" aria-label="Phân mục danh mục" className="flex flex-wrap gap-1">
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
                <span>{tab.label}</span>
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

      {/* Lỗi tải danh mục */}
      {loadError && (
        <div
          role="alert"
          className="panel-surface p-5 border-[var(--down-border)] bg-[var(--down-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2 text-[var(--down)]">
            <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>Không đọc được danh mục: {loadError}</span>
          </div>
          <button type="button" onClick={() => void load()} className="btn-secondary shrink-0">
            <RefreshCw size={13} aria-hidden="true" />
            <span>Thử lại</span>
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
                Bạn chưa sở hữu tác phẩm nào
              </p>
              <p className="text-xs text-[var(--muted)] max-w-md mx-auto leading-relaxed">
                Bạn có thể mint tác phẩm mới ngay tại đây hoặc mua tác phẩm từ Phòng tranh.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('mint')}
                  className="btn-primary"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Mint mới</span>
                </button>
                <Link to="/" className="btn-secondary">
                  Khám phá Phòng tranh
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
                      <th className="py-2.5 px-4">Lot</th>
                      <th className="py-2.5 px-3">Tác phẩm</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 px-3 text-right">Giá niêm yết</th>
                      <th className="py-2.5 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)] text-[13px]">
                    {ownedTokens.map((token) => {
                      const name = token.meta?.name || token.lot
                      const isSelfSeller = Boolean(
                        token.listing &&
                          token.listing.seller.toLowerCase() === address.toLowerCase(),
                      )
                      const isActiveSelf =
                        isSelfSeller && token.listing?.status === 'active'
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
                              <span className="badge badge-accent">Đang bán</span>
                            ) : isInvalidSelf ? (
                              <span className="badge badge-warn">Không hợp lệ</span>
                            ) : (
                              <span className="badge">Chưa niêm yết</span>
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
                                    disabled={Boolean(paused) || isWrongNetwork}
                                    title={
                                      paused
                                        ? 'Sàn đang tạm dừng: không thể đổi giá'
                                        : undefined
                                    }
                                    onClick={() => setListingModal({ token, mode: 'relist' })}
                                    className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    Đổi giá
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
                                    Hủy niêm yết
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
                                  Hủy niêm yết cũ
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(paused) || isWrongNetwork}
                                  title={
                                    paused
                                      ? 'Sàn đang tạm dừng: không thể niêm yết'
                                      : undefined
                                  }
                                  onClick={() => setListingModal({ token, mode: 'list' })}
                                  className="btn-primary py-1 px-3 min-h-[32px] text-xs"
                                >
                                  <Tag size={13} aria-hidden="true" />
                                  <span>Niêm yết</span>
                                </button>
                              )}

                              <Link
                                to={`/item/${token.tokenId}`}
                                className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                Chi tiết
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
                {ownedTokens.map((token) => {
                  const name = token.meta?.name || token.lot
                  const isSelfSeller = Boolean(
                    token.listing &&
                      token.listing.seller.toLowerCase() === address.toLowerCase(),
                  )
                  const isActiveSelf = isSelfSeller && token.listing?.status === 'active'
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
                              <span className="badge badge-accent">Đang bán</span>
                            ) : isInvalidSelf ? (
                              <span className="badge badge-warn">Không hợp lệ</span>
                            ) : (
                              <span className="badge">Chưa niêm yết</span>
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
                          <span className="text-[var(--muted)]">Giá niêm yết</span>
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
                              disabled={Boolean(paused) || isWrongNetwork}
                              onClick={() => setListingModal({ token, mode: 'relist' })}
                              className="btn-secondary flex-1 min-h-[44px]"
                            >
                              Đổi giá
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
                              Hủy niêm yết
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
                            Hủy niêm yết cũ
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(paused) || isWrongNetwork}
                            onClick={() => setListingModal({ token, mode: 'list' })}
                            className="btn-primary flex-1 min-h-[44px]"
                          >
                            Niêm yết
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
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
                Bạn chưa có tác phẩm nào đang niêm yết
              </p>
              <p className="text-xs text-[var(--muted)]">
                Chọn một tác phẩm ở mục Đang sở hữu để đặt giá mở bán trên sàn.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('owned')}
                  className="btn-primary"
                >
                  Xem tác phẩm đang sở hữu
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="hidden md:block panel-surface overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--raised)] text-xs font-semibold text-[var(--muted)] select-none [&>th]:font-semibold">
                      <th className="py-2.5 px-4">Lot</th>
                      <th className="py-2.5 px-3">Tác phẩm</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 px-3 text-right">Giá niêm yết</th>
                      <th className="py-2.5 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)] text-[13px]">
                    {listedTokens.map((token) => {
                      const listing = token.listing!
                      const name = token.meta?.name || token.lot
                      const isActive = listing.status === 'active'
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
                                    {isStale
                                      ? 'NFT đã rời ví của bạn (StaleListing)'
                                      : 'Sàn chưa được cấp quyền chuyển NFT'}
                                  </div>
                                )}
                              </div>
                            </Link>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isActive ? (
                              <span className="badge badge-accent">Đang bán</span>
                            ) : (
                              <span className="badge badge-warn">Không hợp lệ</span>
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
                                    disabled={Boolean(paused) || isWrongNetwork}
                                    title={
                                      paused
                                        ? 'Sàn đang tạm dừng: không thể đổi giá'
                                        : undefined
                                    }
                                    onClick={() => setListingModal({ token, mode: 'relist' })}
                                    className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                                  >
                                    Đổi giá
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
                                    Hủy niêm yết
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
                                  Hủy niêm yết cũ
                                </button>
                              )}
                              <Link
                                to={`/item/${token.tokenId}`}
                                className="btn-secondary py-1 px-2.5 min-h-[32px] text-xs"
                              >
                                Chi tiết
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
                {listedTokens.map((token) => {
                  const listing = token.listing!
                  const name = token.meta?.name || token.lot
                  const isActive = listing.status === 'active'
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
                              <span className="badge badge-accent">Đang bán</span>
                            ) : (
                              <span className="badge badge-warn">Không hợp lệ</span>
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
                          {isStale
                            ? 'NFT đã rời ví của bạn (StaleListing).'
                            : 'Sàn chưa được cấp quyền chuyển NFT.'}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-xs border-t border-[var(--line)] pt-2.5">
                        <span className="text-[var(--muted)]">Giá niêm yết</span>
                        <span className="tabular font-mono font-semibold text-[var(--text)]">
                          {formatEth(listing.priceWei)} ETH
                        </span>
                      </div>

                      <div className="flex gap-2">
                        {isActive ? (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(paused) || isWrongNetwork}
                              onClick={() => setListingModal({ token, mode: 'relist' })}
                              className="btn-secondary flex-1 min-h-[44px]"
                            >
                              Đổi giá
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
                              Hủy niêm yết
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
                            Hủy niêm yết cũ
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* =========================================================
          TAB 3: MINT MỚI
          ========================================================= */}
      {activeTab === 'mint' && (
        <section id="panel-mint" role="tabpanel" aria-labelledby="tab-mint" className="space-y-5">
          {/* Chuyển chế độ nguồn metadata */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMintMode('generative')}
              className={`px-3.5 py-2 text-xs font-medium rounded-[6px] border transition-colors duration-180 cursor-pointer ${
                mintMode === 'generative'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)]'
                  : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Trình tạo SVG nhúng on-chain
            </button>
            <button
              type="button"
              onClick={() => setMintMode('uri')}
              className={`px-3.5 py-2 text-xs font-medium rounded-[6px] border transition-colors duration-180 cursor-pointer ${
                mintMode === 'uri'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)]'
                  : 'bg-[var(--panel)] border-[var(--edge)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              Dùng URI có sẵn
            </button>
          </div>

          {mintMode === 'generative' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Cột trái: Biểu mẫu */}
              <div className="lg:col-span-7 panel-surface p-5 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label htmlFor="mint-name" className="block font-medium text-[var(--text)]">
                    Tên tác phẩm <span aria-hidden="true" className="text-[var(--down)]">*</span>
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
                      if (mintNameError && e.target.value.trim()) {
                        setMintNameError(null)
                      }
                    }}
                    onBlur={() => {
                      if (!mintName.trim()) {
                        setMintNameError('Vui lòng nhập tên tác phẩm.')
                      }
                    }}
                    placeholder="Ví dụ: Vịnh đá vôi lúc chiều"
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
                  <label htmlFor="mint-desc" className="block font-medium text-[var(--text)]">
                    Mô tả
                  </label>
                  <textarea
                    id="mint-desc"
                    rows={2}
                    value={mintDesc}
                    onChange={(e) => setMintDesc(e.target.value)}
                    placeholder="Ghi chú ngắn về bố cục hoặc ý tưởng tác phẩm"
                    className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--edge)] rounded-[6px] text-sm text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--accent)] transition-colors duration-180"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span id="mint-motif-label" className="block font-medium text-[var(--text)]">
                      Mô-típ
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {PATTERNS.length} mô-típ của bộ sưu tập Địa hình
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
                          title={`${p.name} · ${p.region}`}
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
                    Seed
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
                      <span>Ngẫu nhiên</span>
                    </button>
                  </div>
                </div>

                {/* Thuộc tính tùy chọn */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--hairline)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text)]">Thuộc tính tùy chọn</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomAttrs((prev) => [...prev, { trait_type: '', value: '' }])
                      }
                      className="btn-secondary py-1 px-2.5 min-h-[30px] text-xs"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Thêm thuộc tính</span>
                    </button>
                  </div>

                  {customAttrs.length > 0 && (
                    <div className="space-y-2">
                      {customAttrs.map((attr, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            aria-label={`Tên thuộc tính ${idx + 1}`}
                            placeholder="Tên thuộc tính"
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
                            aria-label={`Giá trị thuộc tính ${idx + 1}`}
                            placeholder="Giá trị"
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
                            aria-label={`Xóa thuộc tính ${idx + 1}`}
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
                    disabled={mintTx.isBusy || isWrongNetwork || !mintName.trim()}
                    className="btn-primary w-full py-2.5"
                  >
                    {mintTx.isBusy ? (
                      <>
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        <span>Đang mint…</span>
                      </>
                    ) : (
                      <span>Mint</span>
                    )}
                  </button>
                  <TxStatusBanner state={mintTx.state} />
                </div>
              </div>

              {/* Cột phải: Xem trước & kích thước data-URI */}
              <div className="lg:col-span-5 panel-surface p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text)]">
                    Xem trước tác phẩm
                  </span>
                  <span className="text-xs text-[var(--muted)]">
                    Seed <span className="tabular font-mono text-[var(--text)]">{mintSeed}</span>
                  </span>
                </div>

                <div className="aspect-square w-full max-w-[300px] mx-auto bg-[#E7E3D8] border border-[var(--line)] rounded-[10px] overflow-hidden">
                  <GenerativeArt
                    tokenId={mintSeed}
                    pattern={selectedPattern}
                    label={`Xem trước: ${selectedMotif.name}, hạt giống ${mintSeed}`}
                  />
                </div>
                <p className="text-center text-xs text-[var(--muted)]">
                  <span className="block text-sm text-[var(--text)] font-medium">{selectedMotif.name}</span>
                  Cảm hứng từ {selectedMotif.region}
                </p>

                <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">Kích thước metadata</span>
                    <span
                      className={`tabular font-mono font-semibold ${
                        isOversizedMetadata ? 'text-[var(--warn)]' : 'text-[var(--up)]'
                      }`}
                    >
                      {metadataByteSize.toLocaleString('vi-VN')} byte
                    </span>
                  </div>

                  <div
                    className="w-full h-1.5 rounded-full bg-[var(--panel)] overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full transition-all duration-180 ${
                        isOversizedMetadata ? 'bg-[var(--warn)]' : 'bg-[var(--accent)]'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((metadataByteSize / MAX_RECOMMENDED_BYTES) * 100))}%`,
                      }}
                    />
                  </div>

                  <p className="text-[var(--muted)]">
                    Ngưỡng khuyến nghị: ≤{' '}
                    <span className="tabular font-mono text-[var(--text)]">4 096</span> byte (4 KB).
                  </p>
                </div>

                {isOversizedMetadata && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-[6px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
                  >
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Metadata vượt quá 4 KB nên phí gas khi mint sẽ cao. Rút ngắn mô tả hoặc bớt thuộc tính tùy chọn để giảm dung lượng.
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-xl panel-surface p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label htmlFor="mint-custom-uri" className="block font-medium text-[var(--text)]">
                  Token URI (<span className="font-mono">ipfs://</span> hoặc{' '}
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
                    if (customUriError) {
                      setCustomUriError(validateExternalTokenUri(next))
                    }
                  }}
                  onBlur={() => {
                    if (customUri.trim()) {
                      setCustomUriError(validateExternalTokenUri(customUri))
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
                  Token sẽ được mint trực tiếp về ví đang kết nối (
                  <span className="tabular font-mono text-[var(--text)]">{shortAddr(address)}</span>).
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleMint()}
                disabled={mintTx.isBusy || isWrongNetwork || !customUri.trim()}
                className="btn-primary w-full py-2.5"
              >
                {mintTx.isBusy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>Đang mint…</span>
                  </>
                ) : (
                  <span>Mint</span>
                )}
              </button>

              <TxStatusBanner state={mintTx.state} />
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
          cancellingToken?.listing?.status !== 'active' ? 'Hủy niêm yết cũ' : 'Hủy niêm yết'
        }
        subtitle={cancellingToken?.lot}
        maxWidthClass="max-w-sm"
      >
        {cancellingToken && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--muted)] leading-relaxed">
              <strong className="text-[var(--text)]">{cancellingToken.lot}</strong> sẽ được gỡ khỏi phòng tranh. NFT vẫn nằm trong ví của bạn và bạn có thể niêm yết lại bất cứ lúc nào.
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
                Giữ lại
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                disabled={cancelTx.isBusy || isWrongNetwork}
                className="btn-danger flex-1"
              >
                {cancelTx.isBusy ? 'Đang xử lý…' : 'Hủy niêm yết'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  )
}
