import { useEffect, useState, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, ExternalLink, ShoppingCart, RefreshCw, X, AlertCircle, TrendingUp, History, FileText } from 'lucide-react'
import { formatEther } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { useToast } from '../context/ToastContext'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import {
  fetchToken,
  fetchTokenProvenance,
  fetchTokenPriceHistory,
  estimateBuyGas,
  mktContract,
  type NftListing,
  type OnChainEvent,
  type PriceHistoryPoint,
} from '../services/contracts'
import {
  MYNFT_ADDRESS,
  MARKET_ADDRESS,
  CHAIN_ID,
  formatLot,
  shortAddr,
  ipfsUrl,
  addrLink,
  txLink,
  parseContractError,
} from '../config'
import GenerativeArt from '../components/GenerativeArt'

type DetailTab = 'history' | 'activity' | 'contract'

export default function NftDetail() {
  const { id } = useParams<{ id: string }>()
  const tokenId = Number(id)

  const { signer, address, chainId } = useWallet()
  const { showToast, updateToast, setCelebrationLot } = useToast()
  const { feeBps, feePercent, paused } = useMarketplaceConfig()

  const [token, setToken] = useState<NftListing | null>(null)
  const [loading, setLoading] = useState(true)
  const [isNonExistent, setIsNonExistent] = useState(false)
  const [isRpcError, setIsRpcError] = useState(false)
  const [rpcErrorMsg, setRpcErrorMsg] = useState('')
  const [imgError, setImgError] = useState(false)
  const [provenance, setProvenance] = useState<OnChainEvent[]>([])
  const [priceHistory, setPriceHistory] = useState<PriceHistoryPoint[]>([])
  const [activeTab, setActiveTab] = useState<DetailTab>('history')

  // Modal mua tác phẩm
  const [buyModalOpen, setBuyModalOpen] = useState(false)
  const [estimatedGasEth, setEstimatedGasEth] = useState<string>('~0.00018 ETH')
  const [estimatingGas, setEstimatingGas] = useState(false)
  const [isBuying, setIsBuying] = useState(false)

  const lotText = isNaN(tokenId) ? '' : formatLot(tokenId)

  const load = useCallback(async () => {
    if (isNaN(tokenId)) {
      setIsNonExistent(true)
      setLoading(false)
      return
    }

    setLoading(true)
    setIsNonExistent(false)
    setIsRpcError(false)
    setImgError(false)

    try {
      const res = await fetchToken(tokenId)
      if (res.isNonExistent) {
        setIsNonExistent(true)
      } else if (res.isRpcError) {
        setIsRpcError(true)
        setRpcErrorMsg(res.errorMessage || 'Lỗi kết nối RPC.')
      } else {
        setToken(res.token)
        document.title = `${res.token?.metadata?.name || lotText} — Atelier d'Art`
      }

      // Quét dòng sự kiện provenance và lịch sử giá song song
      const [evts, historyPoints] = await Promise.all([
        fetchTokenProvenance(tokenId).catch(() => []),
        fetchTokenPriceHistory(tokenId).catch(() => []),
      ])

      setProvenance(evts)
      setPriceHistory(historyPoints)
    } catch {
      setIsRpcError(true)
      setRpcErrorMsg('Không thể tải thông tin tác phẩm từ blockchain.')
    } finally {
      setLoading(false)
    }
  }, [tokenId, lotText])

  useEffect(() => {
    load()
  }, [load])

  // Chuẩn bị modal mua: ước tính gas thực tế
  const openBuyModal = async () => {
    if (!token || !signer) return
    setBuyModalOpen(true)
    setEstimatingGas(true)
    try {
      const est = await estimateBuyGas(tokenId, token.price, signer)
      setEstimatedGasEth(`~${est.estimatedFeeEth.slice(0, 8)} ETH`)
    } catch {
      setEstimatedGasEth('~0.00018 ETH')
    } finally {
      setEstimatingGas(false)
    }
  }

  const handleConfirmBuy = async () => {
    if (!signer || !token) return
    setIsBuying(true)
    const toastId = showToast('signing', `Đang chuẩn bị mua ${lotText}`, 'Vui lòng xác nhận giao dịch trên ví MetaMask.')

    try {
      const mkt = mktContract(signer)
      const tx = await mkt.buyItem(token.owner, BigInt(tokenId), { value: token.price })

      updateToast(toastId, 'pending', `Giao dịch mua ${lotText} đang xử lý`, 'Chờ xác nhận từ các khối Sepolia...', tx.hash)

      const receipt = await tx.wait()
      updateToast(toastId, 'success', `Mua ${lotText} thành công!`, 'Quyền sở hữu đã được chuyển vào ví của bạn.', receipt.hash)

      setBuyModalOpen(false)
      setCelebrationLot(lotText)
      load()
    } catch (err: unknown) {
      const parsed = parseContractError(err)
      updateToast(toastId, 'error', 'Giao dịch mua thất bại', parsed)
    } finally {
      setIsBuying(false)
    }
  }

  // Phân chia phí sàn
  const priceWei = token?.price ?? 0n
  const feeWei = (priceWei * feeBps) / 10000n
  const sellerReceivesWei = priceWei - feeWei

  const isOwner = Boolean(address && token?.owner && address.toLowerCase() === token.owner.toLowerCase())
  const isSeller = Boolean(address && token?.seller && address.toLowerCase() === token.seller.toLowerCase())
  const canBuy = Boolean(token?.isListed && !isOwner && !isSeller && !paused && chainId === CHAIN_ID)

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 text-center text-xs text-[var(--muted)] space-y-3">
        <div className="w-8 h-8 mx-auto border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
        <p className="font-mono">Đang đọc thông tin tác phẩm từ Sepolia...</p>
      </div>
    )
  }

  if (isNonExistent) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <span className="badge badge-down">Mã không tồn tại</span>
        <h2 className="font-serif text-2xl text-[var(--text)]">Tác phẩm không tồn tại</h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Token ID #{tokenId} chưa từng được đúc trên hợp đồng MyNFT hoặc đã bị thu hồi.
        </p>
        <div className="pt-4">
          <Link to="/" className="btn-secondary text-xs">
            <ArrowLeft size={14} /> Quay lại thị trường
          </Link>
        </div>
      </div>
    )
  }

  if (isRpcError || !token) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <AlertCircle size={28} className="mx-auto text-[var(--down)]" />
        <h2 className="font-serif text-2xl text-[var(--text)]">Lỗi kết nối RPC</h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed">{rpcErrorMsg}</p>
        <div className="pt-4 flex justify-center gap-3">
          <button onClick={load} className="btn-primary text-xs">
            <RefreshCw size={14} /> Thử tải lại
          </button>
          <Link to="/" className="btn-secondary text-xs">
            Quay lại thị trường
          </Link>
        </div>
      </div>
    )
  }

  const name = token.metadata?.name || `Tác phẩm #${tokenId}`

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Nút quay lại */}
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-xs text-[var(--muted)] hover:text-[var(--text)] transition-colors"
      >
        <ArrowLeft size={14} />
        <span>Quay lại thị trường</span>
      </Link>

      <div className="grid md:grid-cols-12 gap-8 items-start">
        {/* =========================================================
            BÊN TRÁI: TRANH LỚN
            ========================================================= */}
        <div className="md:col-span-6 bg-[var(--panel)] border border-[var(--line)] rounded p-4">
          <div className="aspect-square w-full bg-[var(--raised)] border border-[var(--line)] rounded overflow-hidden flex items-center justify-center relative">
            {token.metadata?.image && !imgError ? (
              <img
                src={ipfsUrl(token.metadata.image)}
                alt={name}
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <GenerativeArt tokenId={tokenId} />
            )}
            <div className="absolute top-3 left-3 px-2.5 py-1 bg-[rgba(13,15,18,0.85)] border border-[var(--line)] text-xs font-mono text-[var(--text)] rounded">
              {lotText}
            </div>
          </div>
        </div>

        {/* =========================================================
            BÊN PHẢI: THÔNG TIN CHI TIẾT & HỘP MUA
            ========================================================= */}
        <div className="md:col-span-6 space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-[var(--muted)]">{lotText}</span>
              <span className={`badge ${token.isListed ? 'badge-accent' : ''}`}>
                {token.isListed ? 'Đang niêm yết' : 'Chưa niêm yết'}
              </span>
            </div>

            <h1 className="font-serif text-3xl text-[var(--text)] mt-2 leading-tight">
              {name}
            </h1>

            {token.metadata?.description ? (
              <p className="text-xs text-[var(--muted)] mt-2 leading-relaxed">
                {token.metadata.description}
              </p>
            ) : null}
          </div>

          {/* Người sở hữu & Người bán */}
          <div className="grid grid-cols-2 gap-4 py-3 border-y border-[var(--line)] text-xs font-mono">
            <div>
              <p className="text-[11px] text-[var(--muted)] mb-1">Chủ sở hữu</p>
              <a
                href={addrLink(token.owner)}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--text)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1"
              >
                {shortAddr(token.owner)} <ExternalLink size={10} />
              </a>
            </div>
            {token.isListed && token.seller && (
              <div>
                <p className="text-[11px] text-[var(--muted)] mb-1">Người niêm yết</p>
                <a
                  href={addrLink(token.seller)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--text)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1"
                >
                  {shortAddr(token.seller)} <ExternalLink size={10} />
                </a>
              </div>
            )}
          </div>

          {/* Hộp Giá & Mua Ngay */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-5 space-y-4">
            {token.isListed ? (
              <>
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="text-xs text-[var(--muted)] mb-0.5">Giá chào bán</p>
                    <p className="tabular font-mono text-2xl font-bold text-[var(--text)]">
                      {token.priceEth} <span className="text-sm font-normal text-[var(--muted)]">ETH</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-[var(--muted)]">Phí sàn ({feePercent})</span>
                    <p className="tabular font-mono text-xs text-[var(--muted)]">
                      {formatEther(feeWei)} ETH
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-[var(--line)] flex justify-between text-xs text-[var(--muted)]">
                  <span>Người bán thực nhận</span>
                  <span className="tabular font-mono text-[var(--text)] font-medium">
                    {formatEther(sellerReceivesWei)} ETH
                  </span>
                </div>

                {canBuy ? (
                  <button
                    onClick={openBuyModal}
                    className="btn-primary w-full text-xs font-sans h-11"
                  >
                    <ShoppingCart size={15} />
                    <span>Mua tác phẩm ngay</span>
                  </button>
                ) : !address ? (
                  <p className="text-xs text-[var(--muted)] text-center py-2">
                    Vui lòng kết nối ví để mua tác phẩm này.
                  </p>
                ) : isSeller || isOwner ? (
                  <Link
                    to="/mine"
                    className="btn-secondary w-full text-xs h-11 flex items-center justify-center"
                  >
                    Bạn đang sở hữu tác phẩm này (Mở trang quản lý)
                  </Link>
                ) : paused ? (
                  <p className="text-xs text-[var(--warn)] text-center py-2 font-medium">
                    Sàn giao dịch đang tạm dừng. Không thể thực hiện mua vào thời điểm này.
                  </p>
                ) : null}
              </>
            ) : (
              <div className="text-xs text-[var(--muted)] text-center py-4">
                Tác phẩm hiện đang nằm trong bộ sưu tập riêng và chưa được chào bán trên thị trường.
              </div>
            )}
          </div>

          {/* HỆ THỐNG TAB NÂNG CAO: LỊCH SỬ GIÁ / HOẠT ĐỘNG / HỢP ĐỒNG */}
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded overflow-hidden">
            <div className="flex items-center border-b border-[var(--line)] bg-[var(--raised)] text-xs select-none">
              <button
                onClick={() => setActiveTab('history')}
                className={`flex items-center gap-1.5 px-4 py-2.5 font-medium transition-colors ${
                  activeTab === 'history'
                    ? 'border-b-2 border-[var(--accent)] text-[var(--text)] bg-[var(--panel)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <TrendingUp size={13} />
                <span>Lịch sử giá</span>
              </button>
              <button
                onClick={() => setActiveTab('activity')}
                className={`flex items-center gap-1.5 px-4 py-2.5 font-medium transition-colors ${
                  activeTab === 'activity'
                    ? 'border-b-2 border-[var(--accent)] text-[var(--text)] bg-[var(--panel)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <History size={13} />
                <span>Hoạt động ({provenance.length})</span>
              </button>
              <button
                onClick={() => setActiveTab('contract')}
                className={`flex items-center gap-1.5 px-4 py-2.5 font-medium transition-colors ${
                  activeTab === 'contract'
                    ? 'border-b-2 border-[var(--accent)] text-[var(--text)] bg-[var(--panel)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <FileText size={13} />
                <span>Hợp đồng</span>
              </button>
            </div>

            <div className="p-4 text-xs">
              {/* TAB 1: BIỂU ĐỒ LỊCH SỬ GIÁ (SVG THUẦN TÚY TỪ ITEMSOLD THẬT) */}
              {activeTab === 'history' && (
                <div>
                  {priceHistory.length < 2 ? (
                    <div className="py-8 text-center text-xs text-[var(--muted)] space-y-2">
                      <TrendingUp size={24} className="mx-auto opacity-40 text-[var(--muted)]" />
                      <p className="font-medium text-[var(--text)]">Chưa đủ dữ liệu lịch sử giá</p>
                      <p className="max-w-xs mx-auto text-[11px] leading-relaxed">
                        Cần tối thiểu 2 lần khớp lệnh on-chain qua Marketplace để vẽ đường xu hướng. Hiện có {priceHistory.length} giao dịch mua được ghi nhận.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center text-[11px] text-[var(--muted)]">
                        <span>Biểu đồ giá khớp lệnh (ETH)</span>
                        <span className="tabular font-mono">
                          Biên độ: {Math.min(...priceHistory.map(p => p.priceEth))} – {Math.max(...priceHistory.map(p => p.priceEth))} ETH
                        </span>
                      </div>

                      {/* Render SVG Line Chart */}
                      <div className="w-full h-36 bg-[var(--raised)] border border-[var(--line)] rounded p-2 flex items-center justify-center">
                        <svg className="w-full h-full" viewBox="0 0 360 120">
                          {/* Grid lines */}
                          <line x1="20" y1="20" x2="340" y2="20" stroke="var(--line)" strokeDasharray="3 3" />
                          <line x1="20" y1="60" x2="340" y2="60" stroke="var(--line)" strokeDasharray="3 3" />
                          <line x1="20" y1="100" x2="340" y2="100" stroke="var(--line)" strokeDasharray="3 3" />

                          {(() => {
                            const minP = Math.min(...priceHistory.map(p => p.priceEth))
                            const maxP = Math.max(...priceHistory.map(p => p.priceEth))
                            const range = maxP - minP || 1

                            const coords = priceHistory.map((p, i) => {
                              const x = 30 + (i / (priceHistory.length - 1)) * 300
                              const y = 95 - ((p.priceEth - minP) / range) * 70
                              return { x, y, ...p }
                            })

                            const pathStr = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')

                            return (
                              <>
                                <path
                                  d={pathStr}
                                  fill="none"
                                  stroke="var(--accent)"
                                  strokeWidth="2.5"
                                  className="transition-all duration-300"
                                />
                                {coords.map((c, i) => (
                                  <g key={i}>
                                    <circle
                                      cx={c.x}
                                      cy={c.y}
                                      r="4"
                                      fill="var(--accent)"
                                      stroke="var(--panel)"
                                      strokeWidth="2"
                                    />
                                    <text
                                      x={c.x}
                                      y={c.y - 8}
                                      fill="var(--text)"
                                      fontSize="9"
                                      textAnchor="middle"
                                      className="font-mono tabular"
                                    >
                                      {c.priceEth}
                                    </text>
                                  </g>
                                ))}
                              </>
                            )
                          })()}
                        </svg>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: BẢNG SỰ KIỆN HOẠT ĐỘNG (PROVENANCE) */}
              {activeTab === 'activity' && (
                <div className="space-y-2">
                  {provenance.length === 0 ? (
                    <p className="text-center py-6 text-[var(--muted)]">
                      Chưa ghi nhận sự kiện giao dịch nào trên hợp đồng.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {provenance.map((ev, idx) => (
                        <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`badge text-[10px] ${
                                ev.name === 'ItemSold'
                                  ? 'badge-up'
                                  : ev.name === 'ItemListed'
                                  ? 'badge-accent'
                                  : 'badge-down'
                              }`}
                            >
                              {ev.name === 'ItemSold' ? 'KHỚP LỆNH' : ev.name === 'ItemListed' ? 'NIÊM YẾT' : 'ĐÚC / CHUYỂN'}
                            </span>
                            <span className="text-[var(--text)]">{ev.summary}</span>
                          </div>
                          <a
                            href={txLink(ev.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-[11px] text-[var(--muted)] hover:text-[var(--text)] shrink-0 flex items-center gap-1"
                          >
                            <span>Khối {ev.blockNumber}</span>
                            <ExternalLink size={10} />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: THÔNG TIN HỢP ĐỒNG (KHÔNG GHI CHỮ VERIFIED) */}
              {activeTab === 'contract' && (
                <div className="space-y-3 font-mono text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-[var(--line)]">
                    <span className="text-[var(--muted)] font-sans">Chuẩn token</span>
                    <span className="text-[var(--text)]">ERC-721</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[var(--line)]">
                    <span className="text-[var(--muted)] font-sans">Mạng thử nghiệm</span>
                    <span className="text-[var(--text)]">Ethereum Sepolia (Chain ID: 11155111)</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[var(--line)]">
                    <span className="text-[var(--muted)] font-sans">Mã Token ID</span>
                    <span className="text-[var(--text)]">#{tokenId}</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[var(--line)]">
                    <span className="text-[var(--muted)] font-sans">Hợp đồng MyNFT</span>
                    <a
                      href={addrLink(MYNFT_ADDRESS)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      {shortAddr(MYNFT_ADDRESS)} <ExternalLink size={10} />
                    </a>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[var(--line)]">
                    <span className="text-[var(--muted)] font-sans">Hợp đồng Marketplace</span>
                    <a
                      href={addrLink(MARKET_ADDRESS)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      {shortAddr(MARKET_ADDRESS)} <ExternalLink size={10} />
                    </a>
                  </div>
                  <div className="flex justify-between items-center py-1.5">
                    <span className="text-[var(--muted)] font-sans">Mã nguồn trên Etherscan</span>
                    <a
                      href={`https://sepolia.etherscan.io/address/${MARKET_ADDRESS}#code`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      Xem mã nguồn Etherscan <ExternalLink size={10} />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================
          MODAL XÁC NHẬN MUA TÁC PHẨM
          ========================================================= */}
      {buyModalOpen && token && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="p-6 max-w-md w-full bg-[var(--panel)] text-left space-y-4 border border-[var(--line)] rounded shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--line)] pb-3">
              <div>
                <span className="font-mono text-xs text-[var(--muted)]">{lotText}</span>
                <h3 className="font-sans font-semibold text-lg text-[var(--text)]">Xác nhận mua tác phẩm</h3>
              </div>
              <button
                onClick={() => setBuyModalOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--text)] p-1 -mr-1"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-[var(--muted)]">Tác phẩm</span>
                <span className="text-[var(--text)] font-medium">{name}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--muted)]">Người bán (Nhận tiền)</span>
                <span className="tabular font-mono text-[var(--text)]">
                  {shortAddr(token.seller || token.owner)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--muted)]">Giá thanh toán</span>
                <span className="tabular font-mono font-semibold text-[var(--text)]">
                  {token.priceEth} ETH
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--muted)]">Phí sàn trích lại ({feePercent})</span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {formatEther(feeWei)} ETH
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[var(--muted)]">Ước tính phí gas mạng</span>
                <span className="tabular font-mono text-[var(--muted)]">
                  {estimatingGas ? 'Đang ước tính...' : estimatedGasEth}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex gap-2">
              <button
                onClick={() => setBuyModalOpen(false)}
                className="btn-secondary flex-1 text-xs"
              >
                Hủy bỏ
              </button>
              <button
                onClick={handleConfirmBuy}
                disabled={isBuying}
                className="btn-primary flex-1 text-xs"
              >
                {isBuying ? 'Đang thực hiện...' : 'Xác nhận thanh toán'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
