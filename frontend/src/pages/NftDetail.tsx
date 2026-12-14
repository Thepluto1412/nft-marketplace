import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { ZeroAddress } from 'ethers'
import {
  ArrowLeft,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Copy,
  Check,
  ChevronDown,
  Sparkles,
  Tag,
  X,
  TrendingUp,
  ArrowRight,
  Flag,
  EyeOff,
  Eye,
  ScanEye,
  Share2,
} from 'lucide-react'
import { useWallet } from '../context/WalletContext'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useI18n, type I18nKey } from '../i18n'
import { errorText } from '../lib/errorText'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { useRuntimeConfig } from '../hooks/useRuntimeConfig'
import FiatSandboxBox from '../components/FiatSandboxBox'
import {
  DATA_SOURCE_MODE,
  dataSource,
  type ActivityEvent,
  type ActivityType,
  type NftItem,
} from '../data'
import { getMyNftAddress } from '../chain/contracts'
import { decodeErrorText } from '../chain/errors'
import { addrLink, txLink } from '../chain/networks'
import { splitFee } from '../lib/fee'
import { embeddedImageSrc, formatEth, formatEthExact, formatLot, getAttr, shortAddr, timeAgo } from '../lib/format'
import { categoryInfo, categoryOf } from '../lib/categories'
import { localizeNftDescription, localizeRegion, localizeTraitType, localizeTraitValue } from '../lib/contentI18n'
import { copyText } from '../lib/clipboard'
import { dedupeSaleTransfers } from '../lib/activity'
import { adminHideNft, adminUnhideNft } from '../lib/supportApi'
import GenerativeArt from '../components/GenerativeArt'
import HiddenArtPlaceholder from '../components/HiddenArtPlaceholder'
import ActionPanel from '../components/ActionPanel'
import ModalDialog from '../components/ModalDialog'
import ReportNftModal from '../components/ReportNftModal'
import ModerationNoteModal from '../components/ModerationNoteModal'
import OnChainContentModal from '../components/OnChainContentModal'

function decodeRawMetadataJson(token: NftItem): string | null {
  const uri = token.tokenURI
  try {
    if (uri.startsWith('data:application/json;base64,')) {
      const b64 = uri.slice('data:application/json;base64,'.length)
      const binary = atob(b64)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      const jsonStr = new TextDecoder('utf-8').decode(bytes)
      return JSON.stringify(JSON.parse(jsonStr), null, 2)
    }
    if (uri.startsWith('data:application/json')) {
      const commaIdx = uri.indexOf(',')
      if (commaIdx >= 0) {
        const rawPayload = uri.slice(commaIdx + 1)
        const jsonStr = rawPayload.startsWith('{') ? rawPayload : decodeURIComponent(rawPayload)
        return JSON.stringify(JSON.parse(jsonStr), null, 2)
      }
    }
  } catch {
    // Fallback sang token.meta bên dưới nếu URI gốc lỗi định dạng
  }
  if (token.meta) {
    return JSON.stringify(token.meta, null, 2)
  }
  return null
}

function truncateMiddle(text: string, head = 38, tail = 16): string {
  if (text.length <= head + tail + 3) return text
  return `${text.slice(0, head)}…${text.slice(-tail)}`
}

const ACTIVITY_META: Record<
  ActivityType,
  { labelKey: I18nKey; badgeClass: string; iconColor: string }
> = {
  mint: { labelKey: 'nft.activityMint', badgeClass: 'badge', iconColor: 'text-[var(--muted)]' },
  list: { labelKey: 'nft.activityList', badgeClass: 'badge badge-accent', iconColor: 'text-[var(--accent)]' },
  cancel: { labelKey: 'nft.activityCancel', badgeClass: 'badge', iconColor: 'text-[var(--muted)]' },
  sale: { labelKey: 'nft.activitySale', badgeClass: 'badge badge-up', iconColor: 'text-[var(--up)]' },
  transfer: { labelKey: 'nft.activityTransfer', badgeClass: 'badge', iconColor: 'text-[var(--muted)]' },
}

function ActivityGlyph({ type }: { type: ActivityType }) {
  const cls = ACTIVITY_META[type].iconColor
  if (type === 'sale') return <TrendingUp size={13} className={cls} aria-hidden="true" />
  if (type === 'list') return <Tag size={13} className={cls} aria-hidden="true" />
  if (type === 'cancel') return <X size={13} className={cls} aria-hidden="true" />
  if (type === 'mint') return <Sparkles size={13} className={cls} aria-hidden="true" />
  return <ArrowRight size={13} className={cls} aria-hidden="true" />
}

export default function NftDetail() {
  const { id } = useParams<{ id: string }>()
  const tokenId = Number(id)
  const navigate = useNavigate()

  const { t, lang, formatDate, formatNumber } = useI18n()
  const { address } = useWallet()
  const { status: authStatus, user: authUser } = useAuth()
  const { config: runtimeConfig } = useRuntimeConfig()
  const { showToast } = useToast()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()

  const [token, setToken] = useState<NftItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [isNonExistent, setIsNonExistent] = useState(false)
  const [isRpcError, setIsRpcError] = useState(false)
  const [rpcErrorObj, setRpcErrorObj] = useState<unknown>(null)
  const [imgError, setImgError] = useState(false)

  const [history, setHistory] = useState<ActivityEvent[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyErrorObj, setHistoryErrorObj] = useState<unknown>(null)

  const [metaExpanded, setMetaExpanded] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [hideModalOpen, setHideModalOpen] = useState(false)
  const [unhideOpen, setUnhideOpen] = useState(false)
  const [unhiding, setUnhiding] = useState(false)
  const [unhideError, setUnhideError] = useState<string | null>(null)
  const [onChainModalOpen, setOnChainModalOpen] = useState(false)

  const validTokenId = Number.isInteger(tokenId) && tokenId >= 0
  const lotText = validTokenId ? formatLot(tokenId) : ''

  const loadInFlightRef = useRef(false)
  const tokenIdRef = useRef(tokenId)
  tokenIdRef.current = tokenId

  const handleCopyField = useCallback((key: string, value: string) => {
    void copyText(value).then((ok) => {
      if (!ok) return
      setCopiedField(key)
      setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev))
      }, 1800)
    })
  }, [])

  const loadHistory = useCallback(async () => {
    if (!validTokenId) return
    setHistoryLoading(true)
    setHistoryErrorObj(null)
    try {
      const evts = await dataSource.getNftHistory(tokenId)
      const chronological = dedupeSaleTransfers(evts)
        .sort((a, b) => a.block - b.block || a.logIndex - b.logIndex)
      setHistory(chronological)
    } catch (err) {
      setHistoryErrorObj(err)
    } finally {
      setHistoryLoading(false)
    }
  }, [tokenId, validTokenId])

  const load = useCallback(async (silent = false) => {
    if (!validTokenId) {
      if (!silent) {
        setIsNonExistent(true)
        setLoading(false)
      }
      return
    }
    if (silent && loadInFlightRef.current) return

    loadInFlightRef.current = true
    if (!silent) {
      setLoading(true)
      setIsNonExistent(false)
      setIsRpcError(false)
      setRpcErrorObj(null)
      setImgError(false)
      setHistoryErrorObj(null)
    }

    try {
      const [itemResult, historyResult] = await Promise.allSettled([
        dataSource.getNft(tokenId),
        dataSource.getNftHistory(tokenId),
      ])

      if (tokenIdRef.current !== tokenId) return

      if (itemResult.status === 'rejected') {
        if (!silent) {
          throw itemResult.reason
        }
        return
      }

      setIsRpcError(false)
      setRpcErrorObj(null)
      const item = itemResult.value
      if (!item) {
        setIsNonExistent(true)
        setToken(null)
      } else {
        setIsNonExistent(false)
        setToken(item)
      }

      if (historyResult.status === 'fulfilled') {
        const chronological = dedupeSaleTransfers(historyResult.value)
          .sort((a, b) => a.block - b.block || a.logIndex - b.logIndex)
        setHistory(chronological)
        setHistoryErrorObj(null)
      } else if (!silent) {
        setHistory([])
        setHistoryErrorObj(historyResult.reason)
      }
    } catch (err) {
      if (!silent && tokenIdRef.current === tokenId) {
        setIsRpcError(true)
        setRpcErrorObj(err)
      }
    } finally {
      loadInFlightRef.current = false
      if (!silent && tokenIdRef.current === tokenId) {
        setLoading(false)
      }
    }
  }, [tokenId, validTokenId])

  useEffect(() => {
    if (isNonExistent) {
      document.title = t('nft.detailNotMintedPageTitle')
    } else if (token) {
      document.title = t('nft.detailItemPageTitle', { name: token.meta?.name || lotText })
    } else {
      document.title = t('nft.detailFallbackTitle')
    }
  }, [isNonExistent, token, lotText, t])

  const rpcErrorMsg = rpcErrorObj ? decodeErrorText(rpcErrorObj, lang) : ''
  const historyError = historyErrorObj ? decodeErrorText(historyErrorObj, lang) : null

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (DATA_SOURCE_MODE !== 'api') return
    return dataSource.subscribe(() => {
      void load(true)
    })
  }, [load])

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6">
        <div className="h-4 w-40 skeleton-shimmer rounded-[6px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          <div className="lg:col-span-6 aspect-square w-full skeleton-shimmer rounded-[10px]" />
          <div className="lg:col-span-6 space-y-5">
            <div className="h-10 w-2/3 skeleton-shimmer rounded-[6px]" />
            <div className="h-20 w-full skeleton-shimmer rounded-[10px]" />
            <div className="h-44 w-full skeleton-shimmer rounded-[10px]" />
            <div className="h-36 w-full skeleton-shimmer rounded-[10px]" />
          </div>
        </div>
      </div>
    )
  }

  if (isNonExistent) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="panel-surface p-8 space-y-4">
          <span className="badge badge-down">{t('nft.detailNotExistBadge')}</span>
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">
            {t('nft.detailNotMintedHeading')}
          </h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            {validTokenId
              ? t('nft.detailNotMintedBody', { lot: lotText, id: tokenId })
              : t('nft.detailInvalidTokenId')}
          </p>
          <div className="pt-2">
            <Link to="/" className="btn-secondary">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{t('nft.detailBackToGallery')}</span>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (isRpcError || !token) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="panel-surface p-8 space-y-4">
          <AlertCircle size={28} className="mx-auto text-[var(--down)]" aria-hidden="true" />
          <h1 className="font-sans font-bold text-2xl text-[var(--text)]">
            {t('nft.detailRpcErrorHeading')}
          </h1>
          <p className="text-sm text-[var(--muted)] leading-relaxed">{rpcErrorMsg}</p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => void load()} className="btn-primary">
              <RefreshCw size={15} aria-hidden="true" />
              <span>{t('common.retry')}</span>
            </button>
            <Link to="/" className="btn-secondary">
              {t('nft.detailBackToGallery')}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const name = token.meta?.name || lotText
  const imageSrc = embeddedImageSrc(token.meta?.image)
  const region = localizeRegion(getAttr(token.meta, 'Vùng cảm hứng'), lang)
  const cat = categoryInfo(categoryOf(token.meta), lang)
  const CatIcon = cat.icon
  const isOwner = Boolean(address && token.owner.toLowerCase() === address.toLowerCase())
  const isListingActive = token.listing?.status === 'active'
  const isStaleListing = token.listing?.status === 'stale'
  const isUnapprovedListing = token.listing?.status === 'unapproved'
  // Nhãn trạng thái ở đầu trang: tạm ngừng bán (ví bị khóa) và chờ xác minh KYC có nhãn riêng
  const statusBadge = !token.listing
    ? { className: 'badge', label: t('nft.detailUnlistedStatus') }
    : isListingActive
    ? { className: 'badge badge-accent', label: t('nft.detailStatusListed') }
    : token.listing.status === 'suspended'
    ? { className: 'badge badge-warn', label: t('nft.suspendedLabel') }
    : token.listing.status === 'unverified'
    ? { className: 'badge badge-warn', label: t('nft.unverifiedLabel') }
    : { className: 'badge badge-warn', label: t('nft.detailStatusInvalid') }

  const feeSplit =
    token.listing && feeBps !== null ? splitFee(token.listing.priceWei, feeBps) : null

  const ownerHref = addrLink(token.owner)
  const sellerHref = token.listing?.seller ? addrLink(token.listing.seller) : null
  const myNftAddress = getMyNftAddress()
  const myNftHref = addrLink(myNftAddress)
  const rawMetadataJson = decodeRawMetadataJson(token)

  const canReport =
    !token.hidden &&
    runtimeConfig?.features.reports === true &&
    (authStatus === 'anonymous' || authStatus === 'authenticated') &&
    !authUser?.isAdmin
  const showAdminModeration = Boolean(authUser?.isAdmin && DATA_SOURCE_MODE === 'api')

  const handleShare = async () => {
    const url = `${window.location.origin}/item/${token.tokenId}`
    if (window.isSecureContext && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: document.title, url })
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    const ok = await copyText(url)
    if (ok) {
      showToast('success', t('nft.detailShareCopied'))
    } else {
      showToast('error', t('nft.detailShareFailed'), url)
    }
  }

  const handleConfirmUnhide = async () => {
    if (unhiding) return
    setUnhideError(null)
    setUnhiding(true)
    try {
      await adminUnhideNft(token.tokenId)
      showToast('success', t('nft.detailUnhideSuccess', { lot: lotText }))
      setUnhideOpen(false)
      dataSource.reloadFromServer?.()
      void load(true)
    } catch (err) {
      setUnhideError(errorText(err, t, 'nft.detailUnhideFailed'))
    } finally {
      setUnhiding(false)
    }
  }

  return (
    <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 py-6 space-y-6">
      {/* Breadcrumb: Phòng tranh / Lot 003 */}
      <nav aria-label={t('nft.detailBreadcrumbAria')} className="flex items-center gap-2 text-xs text-[var(--muted)]">
        <Link
          to="/"
          className="hover:text-[var(--text)] transition-colors duration-180 inline-flex items-center gap-1.5"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{t('nft.detailGalleryCrumb')}</span>
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-[var(--text)]">{lotText}</span>
      </nav>

      {/* Bố cục hai cột ≥1024px, một cột dưới 1024px (tranh lên trên) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* BÊN TRÁI: Tranh lớn sticky, tỷ lệ 1:1, sáng 100%, nền bone tinh giản (§8b) */}
        <div className="lg:col-span-6 lg:sticky lg:top-[104px] space-y-2.5">
          <div className="aspect-square w-full bg-[#E7E3D8] border border-[var(--hairline)] rounded-[10px] overflow-hidden">
            {token.hidden ? (
              <HiddenArtPlaceholder />
            ) : imageSrc && !imgError ? (
              <img
                src={imageSrc}
                alt={name}
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <GenerativeArt tokenId={token.tokenId} />
            )}
          </div>

          {token.hidden && (
            <div
              role="note"
              className="flex items-start gap-2.5 p-3.5 rounded-[10px] bg-[var(--raised)] border border-[var(--line)] text-xs text-[var(--muted)] leading-relaxed"
            >
              <EyeOff size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="text-[var(--text)]">
                  {t('nft.detailHiddenTermsPrefix')}
                  <Link to="/terms" className="text-[var(--accent)] hover:underline">
                    {t('nft.detailTermsLink')}
                  </Link>
                  {t('nft.detailHiddenTermsSuffix')}
                </p>
                <p className="text-[var(--text)] whitespace-pre-wrap break-words">
                  {t('nft.hiddenReasonPrefix')} {token.hidden.reason}
                </p>
                <p>
                  {t('nft.detailHiddenAtNote', { date: formatDate(token.hidden.hiddenAt) })}
                </p>
              </div>
            </div>
          )}

          {!token.hidden && token.metaError && (
            <p className="flex items-start gap-2 text-xs text-[var(--warn)]">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {t('nft.detailMetaErrorFallback', { error: token.metaError, lot: lotText })}
              </span>
            </p>
          )}
        </div>

        {/* BÊN PHẢI: Chi tiết, Hành động, Thuộc tính, Lịch sử, Metadata gốc */}
        <div className="lg:col-span-6 space-y-5 min-w-0">
          {/* Tiêu đề & Vùng cảm hứng & Trạng thái */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--muted)]">{lotText}</span>
              <span className={statusBadge.className}>{statusBadge.label}</span>
            </div>

            <h1 className="font-sans font-bold text-[32px] leading-[1.2] tracking-[-0.01em] text-[var(--text)] break-words">
              {name}
            </h1>

            {!token.hidden && (
              <div>
                <Link
                  to={'/?category=' + cat.id}
                  aria-label={t('nft.detailCategoryLinkAria', { category: cat.label })}
                  className="badge hover:border-[var(--accent)] hover:text-[var(--text)] transition-colors duration-180"
                >
                  <CatIcon size={12} aria-hidden="true" />
                  <span>{cat.label}</span>
                </Link>
              </div>
            )}

            {region && (
              <p className="text-sm text-[var(--muted)]">{region}</p>
            )}

            {token.meta?.description && (
              <p className="text-sm text-[var(--muted)] leading-relaxed break-words pt-1">
                {localizeNftDescription(token.meta.description, lang)}
              </p>
            )}

            {(!token.hidden || canReport || showAdminModeration) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {!token.hidden && (
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="btn-secondary py-1.5 px-3 text-xs min-h-[30px]"
                  >
                    <Share2 size={13} aria-hidden="true" />
                    <span>{t('nft.detailShareBtn')}</span>
                  </button>
                )}

                {canReport && (
                  <button
                    type="button"
                    onClick={() => {
                      if (authStatus === 'anonymous') {
                        navigate(`/login?next=/item/${token.tokenId}`)
                      } else {
                        setReportOpen(true)
                      }
                    }}
                    className="btn-secondary py-1.5 px-3 text-xs min-h-[30px]"
                  >
                    <Flag size={13} aria-hidden="true" />
                    <span>{t('nft.detailReportBtn')}</span>
                  </button>
                )}

                {showAdminModeration && !token.hidden && (
                  <button
                    type="button"
                    onClick={() => setHideModalOpen(true)}
                    className="btn-danger py-1.5 px-3 text-xs min-h-[30px]"
                  >
                    <EyeOff size={13} aria-hidden="true" />
                    <span>{t('nft.detailHideNftBtn')}</span>
                  </button>
                )}

                {showAdminModeration && token.hidden && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setUnhideError(null)
                        setUnhideOpen(true)
                      }}
                      className="btn-secondary py-1.5 px-3 text-xs min-h-[30px]"
                    >
                      <Eye size={13} aria-hidden="true" />
                      <span>{t('nft.detailUnhideBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnChainModalOpen(true)}
                      className="btn-secondary py-1.5 px-3 text-xs min-h-[30px]"
                    >
                      <ScanEye size={13} aria-hidden="true" />
                      <span>{t('nft.detailViewOnChainBtn')}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Banner --warn cho listing stale / unapproved (§6.2) */}
          {isStaleListing && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-[10px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
            >
              <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t('nft.detailStaleBanner')}</span>
            </div>
          )}

          {isUnapprovedListing && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-[10px] bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn)] leading-relaxed"
            >
              <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t('nft.detailUnapprovedBanner')}</span>
            </div>
          )}

          {/* Hàng thông tin: Chủ sở hữu / Token ID / Contract (nhãn/giá trị, KHÔNG ghép ·) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 panel-surface p-4">
            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--muted)]">{t('nft.detailOwnerLabel')}</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ownerHref ? (
                  <a
                    href={ownerHref}
                    target="_blank"
                    rel="noreferrer"
                    title={token.owner}
                    className="tabular font-mono text-sm text-[var(--text)] hover:text-[var(--accent)] hover:underline inline-flex items-center gap-1 transition-colors duration-180"
                  >
                    <span>{shortAddr(token.owner)}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  <span title={token.owner} className="tabular font-mono text-sm text-[var(--text)]">
                    {shortAddr(token.owner)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyField('owner', token.owner)}
                  aria-label={t('nft.detailCopyOwnerAria')}
                  title={t('nft.detailCopyOwnerAria')}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
                >
                  {copiedField === 'owner' ? (
                    <Check size={13} className="text-[var(--up)]" aria-hidden="true" />
                  ) : (
                    <Copy size={13} aria-hidden="true" />
                  )}
                </button>
                {isOwner && <span className="badge badge-accent">{t('nft.detailYouBadge')}</span>}
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--muted)]">{t('nft.detailTokenIdLabel')}</div>
              <div className="flex items-center gap-1.5">
                <span className="tabular font-mono text-sm text-[var(--text)]">{token.tokenId}</span>
                <button
                  type="button"
                  onClick={() => handleCopyField('tokenId', String(token.tokenId))}
                  aria-label={t('nft.detailCopyTokenIdAria')}
                  title={t('nft.detailCopyTokenIdAria')}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
                >
                  {copiedField === 'tokenId' ? (
                    <Check size={13} className="text-[var(--up)]" aria-hidden="true" />
                  ) : (
                    <Copy size={13} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--muted)]">{t('nft.detailContractLabel')}</div>
              <div className="flex items-center gap-1.5">
                {myNftHref ? (
                  <a
                    href={myNftHref}
                    target="_blank"
                    rel="noreferrer"
                    title={myNftAddress}
                    className="tabular font-mono text-sm text-[var(--text)] hover:text-[var(--accent)] hover:underline inline-flex items-center gap-1 transition-colors duration-180"
                  >
                    <span>{shortAddr(myNftAddress)}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  <span title={myNftAddress} className="tabular font-mono text-sm text-[var(--text)]">
                    {shortAddr(myNftAddress)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyField('contract', myNftAddress)}
                  aria-label={t('nft.detailCopyContractAria')}
                  title={t('nft.detailCopyContractAria')}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
                >
                  {copiedField === 'contract' ? (
                    <Check size={13} className="text-[var(--up)]" aria-hidden="true" />
                  ) : (
                    <Copy size={13} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Bảng hành động (§7.3 dùng chung ActionPanel) + tách phí */}
          <section aria-label={t('nft.detailTradeSectionAria')} className="panel-surface p-5 space-y-4">
            {token.listing && (
              <div className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-[var(--muted)]">{t('nft.detailPriceLabel')}</span>
                  <span
                    className="tabular font-mono text-xl font-bold text-[var(--text)]"
                    title={`${token.listing.priceWei.toString()} wei`}
                  >
                    {formatEth(token.listing.priceWei)} ETH
                  </span>
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-[var(--muted)]">{t('nft.detailSellerLabel')}</span>
                  {sellerHref ? (
                    <a
                      href={sellerHref}
                      target="_blank"
                      rel="noreferrer"
                      title={token.listing.seller}
                      className="tabular font-mono text-[var(--text)] hover:text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      <span>{shortAddr(token.listing.seller)}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ) : (
                    <span title={token.listing.seller} className="tabular font-mono text-[var(--text)]">
                      {shortAddr(token.listing.seller)}
                    </span>
                  )}
                </div>

                <div className="flex justify-between items-center gap-2">
                  <span className="text-[var(--muted)]">
                    {t('nft.actionBuyFeeWithPct', { percent: feePercent })}
                  </span>
                  <span
                    className="tabular font-mono text-[var(--muted)]"
                    title={feeSplit ? `${feeSplit.feeWei.toString()} wei` : undefined}
                  >
                    {feeSplit ? `${formatEthExact(feeSplit.feeWei)} ETH` : '—'}
                  </span>
                </div>

                <div className="pt-2 border-t border-[var(--line)] flex justify-between items-center gap-2">
                  <span className="text-[var(--muted)]">{t('nft.actionBuySellerReceives')}</span>
                  <span
                    className="tabular font-mono font-medium text-[var(--text)]"
                    title={feeSplit ? `${feeSplit.sellerWei.toString()} wei` : undefined}
                  >
                    {feeSplit ? `${formatEthExact(feeSplit.sellerWei)} ETH` : '—'}
                  </span>
                </div>
              </div>
            )}

            <ActionPanel token={token} onSuccess={() => void load()} />
          </section>

          {token.listing && token.listing.status === 'active' && !token.hidden && (
            <FiatSandboxBox
              tokenId={token.tokenId}
              priceWei={token.listing.priceWei}
              seller={token.listing.seller}
              disabled={paused === true}
            />
          )}

          {/* Thuộc tính (attributes) dạng lưới chip */}
          <section aria-labelledby="attributes-heading" className="panel-surface p-5 space-y-3">
            <h2 id="attributes-heading" className="font-sans font-semibold text-base text-[var(--text)]">
              {t('nft.detailAttributesHeading')}
            </h2>

            {token.meta?.attributes && token.meta.attributes.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {token.meta.attributes.map((attr, idx) => (
                  <div
                    key={`${attr.trait_type}-${idx}`}
                    className="bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-2.5 space-y-1 min-w-0"
                  >
                    <div className="text-xs text-[var(--muted)] break-words">{localizeTraitType(attr.trait_type, lang)}</div>
                    <div
                      className={`text-sm font-medium text-[var(--text)] break-words ${
                        typeof attr.value === 'number' ? 'tabular font-mono' : ''
                      }`}
                    >
                      {localizeTraitValue(attr.trait_type, attr.value, lang)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)]">{t('nft.detailNoAttributes')}</p>
            )}
          </section>

          {/* Lịch sử timeline từ getNftHistory (không nuốt lỗi) */}
          <section aria-labelledby="history-heading" className="panel-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="history-heading" className="font-sans font-semibold text-base text-[var(--text)]">
                {t('nft.detailHistoryShort')}
              </h2>
              {!historyError && (
                <span className="text-xs text-[var(--muted)]">
                  <span className="tabular font-mono text-[var(--text)]">
                    {formatNumber(history.length)}
                  </span>{' '}
                  {t(history.length === 1 ? 'nft.detailEventUnit_one' : 'nft.detailEventUnit_other')}
                </span>
              )}
            </div>

            {historyLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-16 w-full skeleton-shimmer rounded-[6px]" />
                ))}
              </div>
            ) : historyError ? (
              <div
                role="alert"
                className="p-4 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2 text-[var(--down)]">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{t('nft.detailHistoryError', { error: historyError })}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadHistory()}
                  className="btn-secondary shrink-0"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>{t('common.retry')}</span>
                </button>
              </div>
            ) : history.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                {t('nft.detailNoHistoryForLot', { lot: lotText })}
              </p>
            ) : (
              <ol className="relative space-y-3 before:content-[''] before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-[var(--line)]">
                {history.map((ev, idx) => {
                  const meta = ACTIVITY_META[ev.type]
                  const evTxHref = txLink(ev.txHash)
                  const showFrom = Boolean(ev.from && ev.from !== ZeroAddress)
                  const showTo = Boolean(ev.to && ev.to !== ZeroAddress)

                  return (
                    <li
                      key={`${ev.txHash}-${ev.logIndex}-${idx}`}
                      className="relative flex items-start gap-3"
                    >
                      <span className="w-7 h-7 rounded-full border border-[var(--line)] bg-[var(--raised)] flex items-center justify-center shrink-0 relative z-10 mt-1">
                        <ActivityGlyph type={ev.type} />
                      </span>

                      <div className="flex-1 min-w-0 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={meta.badgeClass}>{t(meta.labelKey)}</span>
                          {ev.priceWei !== undefined && (
                            <span
                              className="tabular font-mono font-semibold text-[var(--text)]"
                              title={`${ev.priceWei.toString()} wei`}
                            >
                              {formatEthExact(ev.priceWei)} ETH
                            </span>
                          )}
                        </div>

                        {(showFrom || showTo) && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--muted)]">
                            {showFrom && ev.from && (
                              <span className="inline-flex items-center gap-1">
                                <span>{t('nft.detailHistoryFrom')}</span>
                                <span title={ev.from} className="tabular font-mono text-[var(--text)]">
                                  {shortAddr(ev.from)}
                                </span>
                              </span>
                            )}
                            {showTo && ev.to && (
                              <span className="inline-flex items-center gap-1">
                                <span>{t('nft.detailHistoryTo')}</span>
                                <span title={ev.to} className="tabular font-mono text-[var(--text)]">
                                  {shortAddr(ev.to)}
                                </span>
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--muted)]">
                          <span>
                            {ev.timestamp !== undefined ? (
                              timeAgo(ev.timestamp, lang)
                            ) : (
                              <>
                                {t('nft.detailHistoryBlock')}{' '}
                                <span className="tabular font-mono">{ev.block}</span>
                              </>
                            )}
                          </span>

                          {evTxHref ? (
                            <a
                              href={evTxHref}
                              target="_blank"
                              rel="noreferrer"
                              title={ev.txHash}
                              className="tabular font-mono text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                            >
                              <span>{shortAddr(ev.txHash)}</span>
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          ) : (
                            <span title={ev.txHash} className="tabular font-mono">
                              {shortAddr(ev.txHash)}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          {/* Metadata gốc có thể mở rộng (§6.2) */}
          {!token.hidden && (
          <section className="panel-surface overflow-hidden">
            <button
              type="button"
              aria-expanded={metaExpanded}
              aria-controls="raw-metadata-panel"
              onClick={() => setMetaExpanded((prev) => !prev)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[var(--raised)] transition-colors duration-180 cursor-pointer"
            >
              <span className="font-sans font-semibold text-base text-[var(--text)]">
                {t('nft.detailRawMetadataHeading')}
              </span>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={`text-[var(--muted)] transition-transform duration-180 ${
                  metaExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {metaExpanded && (
              <div
                id="raw-metadata-panel"
                className="px-5 pb-5 pt-3 border-t border-[var(--line)] space-y-3 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">{t('nft.detailTokenUriLabel')}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyField('tokenURI', token.tokenURI)}
                      className="btn-secondary py-1 px-2.5 min-h-[28px] text-xs"
                    >
                      {copiedField === 'tokenURI' ? (
                        <>
                          <Check size={12} className="text-[var(--up)]" aria-hidden="true" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} aria-hidden="true" />
                          <span>{t('nft.detailCopyUriBtn')}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p
                    title={token.tokenURI}
                    className="font-mono text-[var(--text)] bg-[var(--raised)] border border-[var(--line)] rounded-[6px] px-3 py-2 break-all"
                  >
                    {token.tokenURI ? truncateMiddle(token.tokenURI, 44, 20) : '—'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[var(--muted)]">{t('nft.detailDecodedJsonLabel')}</span>
                  {rawMetadataJson ? (
                    <pre className="p-3 bg-[var(--raised)] border border-[var(--line)] rounded-[6px] font-mono text-xs text-[var(--text)] overflow-x-auto max-h-72 leading-relaxed">
                      {rawMetadataJson}
                    </pre>
                  ) : (
                    <p className="text-[var(--muted)]">
                      {token.metaError || t('nft.detailDecodeJsonFailed')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
          )}
        </div>
      </div>

      <ReportNftModal
        open={reportOpen}
        tokenId={token.tokenId}
        lot={lotText}
        onClose={() => setReportOpen(false)}
        onSubmitted={() => {}}
      />

      <ModerationNoteModal
        open={hideModalOpen}
        mode="hide"
        lot={lotText}
        onClose={() => setHideModalOpen(false)}
        onConfirm={async (reason) => {
          await adminHideNft({ tokenId: token.tokenId, reason })
          showToast('success', t('nft.detailHideSuccess', { lot: lotText }))
          dataSource.reloadFromServer?.()
          void load(true)
        }}
      />

      <ModalDialog
        open={unhideOpen}
        onClose={() => {
          if (!unhiding) setUnhideOpen(false)
        }}
        disableClose={unhiding}
        title={t('nft.detailUnhideModalTitle', { lot: lotText })}
      >
        <div className="space-y-4 text-xs">
          {unhideError && (
            <div
              role="alert"
              className="p-3 rounded-[6px] bg-[var(--down-soft)] border border-[var(--down-border)] text-[var(--down)]"
            >
              {unhideError}
            </div>
          )}
          <p className="text-[var(--muted)] leading-relaxed">
            {t('nft.detailUnhideModalBody')}
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setUnhideOpen(false)}
              disabled={unhiding}
              className="btn-secondary flex-1"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmUnhide()}
              disabled={unhiding}
              className="btn-primary flex-1"
            >
              {unhiding ? t('nft.reportSubmittingBtn') : t('nft.detailUnhideBtn')}
            </button>
          </div>
        </div>
      </ModalDialog>

      <OnChainContentModal
        open={onChainModalOpen}
        tokenId={token.tokenId}
        lot={lotText}
        onClose={() => setOnChainModalOpen(false)}
      />
    </div>
  )
}
