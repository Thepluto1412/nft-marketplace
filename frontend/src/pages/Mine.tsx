import { useEffect, useState, useCallback } from 'react'
import { formatEther, parseEther } from 'ethers'
import { RefreshCw, X, Check, Tag, Loader2, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import { useMarketplaceConfig } from '../hooks/useMarketplaceConfig'
import { dataSource, type NftItem } from '../data'
import {
  getMarketAddress,
  getMyNftAddress,
  getWriteMarketContract,
  getWriteNftContract,
} from '../chain/contracts'
import { ACTIVE_NETWORK } from '../chain/networks'
import { formatEth, formatLot, ipfsUrl } from '../lib/format'
import GenerativeArt, { PATTERNS, type ArtPattern, createNftMetadataDataUri } from '../components/GenerativeArt'
import TxStatusBanner from '../components/TxStatusBanner'

type ActiveSection = 'portfolio' | 'mint' | 'proceeds'

export default function Mine() {
  const { signer, address, isWrongNetwork, connect, switchNetwork } = useWallet()
  const { paused } = useMarketplaceConfig()
  const mintTx = useTx()
  const listTx = useTx()
  const cancelTx = useTx()
  const withdrawTx = useTx()

  const [activeTab, setActiveTab] = useState<ActiveSection>('portfolio')
  const [myTokens, setMyTokens] = useState<NftItem[]>([])
  const [proceeds, setProceeds] = useState<bigint>(0n)
  const [loading, setLoading] = useState(false)

  // Mint Studio form state
  const [mintName, setMintName] = useState('')
  const [mintDesc, setMintDesc] = useState('')
  const [selectedPattern, setSelectedPattern] = useState<ArtPattern>('arcs')
  const [isAdvancedUri, setIsAdvancedUri] = useState(false)
  const [customUri, setCustomUri] = useState('')

  // Drawer Đăng bán 2 bước
  const [listingToken, setListingToken] = useState<NftItem | null>(null)
  const [listPrice, setListPrice] = useState('')
  const [listStep, setListStep] = useState<'idle' | 'approving' | 'approved' | 'listing' | 'done'>('idle')
  const [checkingApproval, setCheckingApproval] = useState(false)
  const [skippedApprove, setSkippedApprove] = useState(false)
  const [listStepError, setListStepError] = useState<string | null>(null)

  // Modal Hủy bán có xác nhận
  const [cancellingToken, setCancellingToken] = useState<NftItem | null>(null)

  const load = useCallback(async () => {
    if (!address) return
    setLoading(true)
    try {
      const [mine, p] = await Promise.all([
        dataSource.getNftsByOwner(address),
        dataSource.getProceeds(address),
      ])
      setMyTokens(mine)
      setProceeds(p)
    } catch {
      // Lỗi tải danh mục sẽ hiển thị qua trạng thái tải lại
    } finally {
      setLoading(false)
    }
  }, [address])

  useEffect(() => {
    if (address) load()
    document.title = 'Danh mục — Atelier'
  }, [address, load])

  // ==========================================
  // Xử lý Mint Studio với Data URI Base64
  // ==========================================
  const handleMint = async () => {
    if (!signer || !address || isWrongNetwork) return

    let finalUri = customUri.trim()
    if (!isAdvancedUri) {
      const tempId = myTokens.length
      finalUri = createNftMetadataDataUri(mintName, mintDesc, tempId, selectedPattern)
    }

    const nft = getWriteNftContract(signer)
    await mintTx.run(
      {
        contract: nft,
        method: 'mint',
        args: [address, finalUri],
      },
      {
        signingTitle: 'Chuẩn bị đúc NFT…',
        pendingTitle: `Đang đúc tác phẩm lên ${ACTIVE_NETWORK.name}…`,
        successTitle: 'Đúc tác phẩm thành công',
        successMessage: 'Tác phẩm mới đã xuất hiện trong danh mục của bạn.',
        onConfirmed: () => {
          setMintName('')
          setMintDesc('')
          setCustomUri('')
          void load()
          setActiveTab('portfolio')
        },
      },
    )
  }

  // ==========================================
  // Quy trình Đăng bán 2 bước (kiểm tra approve trước)
  // ==========================================
  const handleStartListing = async (token: NftItem) => {
    if (paused) return
    listTx.reset()
    setListingToken(token)
    setListPrice('')
    setListStep('idle')
    setListStepError(null)
    setSkippedApprove(false)

    if (!address) return
    setCheckingApproval(true)
    try {
      const alreadyApproved = await dataSource.isApprovedForMarket(token.tokenId, address)
      if (alreadyApproved) {
        setListStep('approved')
        setSkippedApprove(true)
      }
    } catch {
      // Nếu lỗi RPC khi kiểm tra trước, giữ ở bước 1 để người dùng chủ động kiểm tra/cấp quyền
    } finally {
      setCheckingApproval(false)
    }
  }

  const handleStep1Approve = async () => {
    if (!signer || !listingToken || isWrongNetwork || paused) return
    setListStep('approving')
    setListStepError(null)

    const nft = getWriteNftContract(signer)
    const res = await listTx.run(
      {
        contract: nft,
        method: 'approve',
        args: [getMarketAddress(), BigInt(listingToken.tokenId)],
      },
      {
        signingTitle: 'Bước 1/2: Cấp quyền chuyển NFT…',
        pendingTitle: 'Bước 1/2: Đang xác nhận quyền…',
        successTitle: 'Bước 1/2 hoàn tất',
        successMessage: 'Sàn đã được cấp quyền chuyển tác phẩm.',
        skipRefresh: true,
        onConfirmed: () => {
          setListStep('approved')
        },
      },
    )

    if (!res.ok) {
      setListStep('idle')
    }
  }

  const handleStep2ListItem = async () => {
    if (!signer || !listingToken || !listPrice.trim() || isWrongNetwork || paused) return

    let priceWei: bigint
    try {
      priceWei = parseEther(listPrice.trim())
    } catch {
      setListStepError('Giá ETH không hợp lệ.')
      return
    }
    if (priceWei <= 0n) {
      setListStepError('Giá phải lớn hơn 0.')
      return
    }

    setListStep('listing')
    setListStepError(null)

    const mkt = getWriteMarketContract(signer)
    const res = await listTx.run(
      {
        contract: mkt,
        method: 'listItem',
        args: [getMyNftAddress(), BigInt(listingToken.tokenId), priceWei],
      },
      {
        signingTitle: 'Bước 2/2: Niêm yết tác phẩm…',
        pendingTitle: 'Bước 2/2: Đang niêm yết lên sàn…',
        successTitle: 'Niêm yết thành công',
        successMessage: `Tác phẩm ${formatLot(listingToken.tokenId)} đã được mở bán.`,
        invalidateTokenId: listingToken.tokenId,
        onConfirmed: () => {
          setListStep('done')
          setTimeout(() => {
            setListingToken(null)
            void load()
          }, 600)
        },
      },
    )

    if (!res.ok) {
      setListStep('approved')
    }
  }

  // ==========================================
  // Hủy niêm yết từ thẻ có hộp xác nhận
  // ==========================================
  const handleConfirmCancel = async () => {
    if (!signer || !cancellingToken || isWrongNetwork) return
    const lot = formatLot(cancellingToken.tokenId)
    const mkt = getWriteMarketContract(signer)

    await cancelTx.run(
      {
        contract: mkt,
        method: 'cancelListing',
        args: [getMyNftAddress(), BigInt(cancellingToken.tokenId)],
      },
      {
        signingTitle: `Hủy niêm yết ${lot}…`,
        pendingTitle: `Đang xử lý hủy niêm yết ${lot}…`,
        successTitle: 'Đã hủy niêm yết',
        successMessage: `Tác phẩm ${lot} đã được đưa về trạng thái lưu giữ riêng.`,
        invalidateTokenId: cancellingToken.tokenId,
        onConfirmed: () => {
          setCancellingToken(null)
          void load()
        },
      },
    )
  }

  // ==========================================
  // Rút tiền bán tranh (Pull-Payment)
  // ==========================================
  const handleWithdraw = async () => {
    if (!signer || isWrongNetwork || proceeds === 0n) return
    const mkt = getWriteMarketContract(signer)

    await withdrawTx.run(
      {
        contract: mkt,
        method: 'withdrawProceeds',
        args: [],
      },
      {
        signingTitle: 'Rút doanh thu…',
        pendingTitle: 'Đang chuyển ETH về ví…',
        successTitle: 'Rút tiền thành công',
        successMessage: 'Toàn bộ số dư doanh thu đã được chuyển về ví của bạn.',
        onConfirmed: () => {
          void load()
        },
      },
    )
  }

  if (!address) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-8 space-y-4">
          <h2 className="font-sans font-semibold text-2xl text-[var(--text)]">Danh mục đầu tư cá nhân</h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Vui lòng kết nối ví MetaMask ở góc phải phía trên để xem các tác phẩm bạn sở hữu hoặc đúc NFT mới.
          </p>
          <button onClick={connect} className="btn-primary text-xs py-2 px-4">
            Kết nối ví
          </button>
        </div>
      </main>
    )
  }

  if (isWrongNetwork) {
    return (
      <main className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-8 space-y-4">
          <p className="font-sans font-semibold text-2xl text-[var(--warn)]">Mạng không tương thích</p>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Vui lòng chuyển mạng ví sang {ACTIVE_NETWORK.name} để tương tác với bộ sưu tập của bạn.
          </p>
          <button
            onClick={() => switchNetwork()}
            className="btn-primary text-xs py-2 px-4 bg-[var(--warn)] text-black"
          >
            Chuyển mạng ({ACTIVE_NETWORK.name})
          </button>
        </div>
      </main>
    )
  }

  const listedCount = myTokens.filter((t) => Boolean(t.listing)).length
  const unlistedCount = myTokens.length - listedCount

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Tiêu đề trang & Thanh chỉ số tóm tắt danh mục */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="font-sans font-semibold text-2xl text-[var(--text)]">Danh mục đầu tư & xưởng sáng tác</h1>
          <p className="text-xs text-[var(--muted)] font-mono mt-1">
            Ví cá nhân: {address}
          </p>
        </div>

        {/* Thanh chuyển phân mục */}
        <div className="flex bg-[var(--panel)] border border-[var(--line)] rounded p-1 text-xs">
          <button
            onClick={() => setActiveTab('portfolio')}
            className={`px-3 py-1.5 rounded transition-colors ${
              activeTab === 'portfolio'
                ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Tác phẩm ({myTokens.length})
          </button>
          <button
            onClick={() => setActiveTab('mint')}
            className={`px-3 py-1.5 rounded transition-colors ${
              activeTab === 'mint'
                ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Đúc NFT mới
          </button>
          <button
            onClick={() => setActiveTab('proceeds')}
            className={`px-3 py-1.5 rounded transition-colors ${
              activeTab === 'proceeds'
                ? 'bg-[var(--raised)] text-[var(--text)] font-medium border border-[var(--line)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Doanh thu ({formatEther(proceeds)} ETH)
          </button>
        </div>
      </div>

      {/* Thẻ tóm tắt chỉ số nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-4">
          <span className="text-[11px] font-medium text-[var(--muted)] uppercase tracking-wider">Tổng nắm giữ</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="tabular font-mono text-2xl font-bold text-[var(--text)]">{myTokens.length}</span>
            <span className="text-xs text-[var(--muted)]">tác phẩm</span>
          </div>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-4">
          <span className="text-[11px] font-medium text-[var(--muted)] uppercase tracking-wider">Trạng thái bán</span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="tabular font-mono text-xl font-bold text-[var(--accent)]">{listedCount} đang bán</span>
            <span className="text-xs text-[var(--muted)]">/ {unlistedCount} chưa bán</span>
          </div>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--line)] rounded p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-[var(--muted)] uppercase tracking-wider">Doanh thu khả dụng</span>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="tabular font-mono text-xl font-bold text-[var(--up)]">{formatEther(proceeds)}</span>
              <span className="text-xs text-[var(--muted)]">ETH</span>
            </div>
          </div>
          {proceeds > 0n && (
            <button
              onClick={handleWithdraw}
              disabled={withdrawTx.isBusy}
              className="btn-primary text-xs py-1.5 px-3"
            >
              {withdrawTx.isBusy ? 'Đang rút…' : 'Rút tiền'}
            </button>
          )}
        </div>
      </div>

      {/* =========================================================
          TAB 1: BẢNG DANH MỤC ĐẦU TƯ
          ========================================================= */}
      {activeTab === 'portfolio' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--muted)]">
              Danh sách chi tiết các tác phẩm bạn đang sở hữu và quản lý niêm yết.
            </p>
            <button
              onClick={() => {
                dataSource.refresh().then(load)
              }}
              disabled={loading}
              className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Làm mới</span>
            </button>
          </div>

          {paused && (
            <p className="text-xs text-[var(--warn)]">
              Sàn đang tạm dừng — không thể đăng bán mới. Hủy niêm yết và rút tiền vẫn hoạt động.
            </p>
          )}

          <div className="bg-[var(--panel)] border border-[var(--line)] rounded overflow-hidden">
            {loading ? (
              <div className="p-4 space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-12 w-full skeleton-shimmer rounded" />
                ))}
              </div>
            ) : myTokens.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-base font-sans font-semibold text-[var(--muted)]">Bạn chưa sở hữu tác phẩm nào</p>
                <p className="text-xs text-[var(--muted)]">
                  Bạn có thể đúc tác phẩm đầu tiên bằng công cụ bên dưới hoặc mua từ phòng tranh.
                </p>
                <div className="pt-2">
                  <button onClick={() => setActiveTab('mint')} className="btn-primary text-xs py-1.5 px-4">
                    <Plus size={13} />
                    <span>Đúc tác phẩm đầu tiên</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase select-none">
                      <th className="py-2.5 px-4">Tác phẩm</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 px-3 text-right">Giá niêm yết</th>
                      <th className="py-2.5 px-3 text-right hidden sm:table-cell">Bán gần nhất</th>
                      <th className="py-2.5 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] text-xs">
                    {myTokens.map((token) => {
                      const lot = token.lot
                      const name = token.meta?.name || lot
                      const isListed = Boolean(token.listing)
                      const isInvalid =
                        token.listing?.status === 'stale' || token.listing?.status === 'unapproved'

                      return (
                        <tr key={token.tokenId} className="hover:bg-[var(--raised)] transition-colors">
                          {/* Cột 1: Tác phẩm */}
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 shrink-0 bg-[var(--raised)] border border-[var(--line)] rounded overflow-hidden">
                                {token.meta?.image ? (
                                  <img
                                    src={ipfsUrl(token.meta.image)}
                                    alt={name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <GenerativeArt tokenId={token.tokenId} />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="tabular font-mono text-[11px] text-[var(--muted)]">{lot}</div>
                                <div className="font-medium text-[var(--text)] truncate max-w-[200px]">{name}</div>
                              </div>
                            </div>
                          </td>

                          {/* Cột 2: Trạng thái */}
                          <td className="py-2.5 px-3">
                            <span
                              className={`badge ${
                                token.listing?.status === 'active'
                                  ? 'badge-accent'
                                  : isInvalid
                                  ? 'badge-warn'
                                  : ''
                              }`}
                            >
                              {token.listing?.status === 'active'
                                ? 'Đang bán'
                                : isInvalid
                                ? 'Không hợp lệ'
                                : 'Chưa bán'}
                            </span>
                          </td>

                          {/* Cột 3: Giá niêm yết */}
                          <td className="py-2.5 px-3 text-right tabular font-mono">
                            {token.listing ? (
                              <span className="font-semibold text-[var(--text)]">
                                {formatEth(token.listing.priceWei)} ETH
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">—</span>
                            )}
                          </td>

                          {/* Cột 4: Bán gần nhất */}
                          <td className="py-2.5 px-3 text-right tabular font-mono text-[var(--muted)] hidden sm:table-cell">
                            {token.lastSale ? `${formatEth(token.lastSale.priceWei)} ETH` : '—'}
                          </td>

                          {/* Cột 5: Thao tác */}
                          <td className="py-2.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {!isListed ? (
                                <button
                                  onClick={() => handleStartListing(token)}
                                  disabled={Boolean(paused)}
                                  title={paused ? 'Sàn đang tạm dừng — không thể niêm yết' : undefined}
                                  className="btn-primary text-xs py-1 px-3 min-h-[32px]"
                                >
                                  <Tag size={12} />
                                  <span>{paused ? 'Đang tạm dừng' : 'Đăng bán'}</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    cancelTx.reset()
                                    setCancellingToken(token)
                                  }}
                                  className="btn-danger text-xs py-1 px-3 min-h-[32px]"
                                >
                                  Hủy bán
                                </button>
                              )}
                              <Link
                                to={`/nft/${token.tokenId}`}
                                className="btn-secondary text-xs py-1 px-2.5 min-h-[32px]"
                              >
                                Xem
                              </Link>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================
          TAB 2: MINT STUDIO (Vector SVG Base64 On-chain)
          ========================================================= */}
      {activeTab === 'mint' && (
        <div className="max-w-2xl mx-auto bg-[var(--panel)] border border-[var(--line)] rounded p-6 space-y-6">
          <div className="border-b border-[var(--line)] pb-3">
            <h2 className="font-sans font-semibold text-xl text-[var(--text)]">Đúc tác phẩm hình học mới</h2>
            <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
              Tác phẩm được tạo thành mã vector SVG tối ưu (&lt;1.5KB) nhúng trực tiếp vào Base64 data URI, không phụ thuộc máy chủ IPFS ngoài và tiết kiệm gas.
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label htmlFor="mint-name" className="block text-[var(--text)] font-medium mb-1">
                Tên tác phẩm
              </label>
              <input
                id="mint-name"
                type="text"
                value={mintName}
                onChange={(e) => setMintName(e.target.value)}
                placeholder="Ví dụ: Cấu trúc số 09: Vòng cung đối xứng"
                className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label htmlFor="mint-desc" className="block text-[var(--text)] font-medium mb-1">
                Mô tả tác phẩm
              </label>
              <textarea
                id="mint-desc"
                rows={2}
                value={mintDesc}
                onChange={(e) => setMintDesc(e.target.value)}
                placeholder="Bố cục hình học phẳng thử nghiệm trên nền giấy bone kết hợp sắc xanh cobalt..."
                className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text)] font-medium mb-2">Bố cục nghệ thuật</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PATTERNS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPattern(p.id)}
                    className={`p-2.5 text-xs rounded border text-left transition-colors ${
                      selectedPattern === p.id
                        ? 'border-[var(--accent)] bg-[var(--raised)] text-[var(--text)] font-semibold'
                        : 'border-[var(--line)] bg-[var(--raised)] text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <span className="block text-[var(--muted)] mb-2">Xem trước tác phẩm SVG:</span>
              <div className="aspect-square max-w-[200px] mx-auto border border-[var(--line)] rounded overflow-hidden">
                <GenerativeArt tokenId={myTokens.length} pattern={selectedPattern} />
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--line)]">
              <label className="flex items-center gap-2 cursor-pointer text-[var(--muted)] hover:text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={isAdvancedUri}
                  onChange={(e) => setIsAdvancedUri(e.target.checked)}
                  className="rounded border-[var(--line)] bg-[var(--raised)]"
                />
                <span>Tùy chọn nâng cao: Nhập tokenURI tùy biến (IPFS / HTTP)</span>
              </label>

              {isAdvancedUri && (
                <div className="mt-2">
                  <input
                    type="text"
                    value={customUri}
                    onChange={(e) => setCustomUri(e.target.value)}
                    placeholder="ipfs://bafybeih.../metadata.json"
                    className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs font-mono text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}
            </div>

            <div className="pt-3 space-y-3">
              <button
                onClick={handleMint}
                disabled={
                  mintTx.isBusy ||
                  (!isAdvancedUri && !mintName.trim()) ||
                  (isAdvancedUri && !customUri.trim())
                }
                className="btn-primary w-full py-2.5"
              >
                {mintTx.isBusy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Đang đúc tác phẩm lên {ACTIVE_NETWORK.name}...</span>
                  </>
                ) : (
                  <span>Xác nhận đúc NFT</span>
                )}
              </button>
              <TxStatusBanner state={mintTx.state} />
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          TAB 3: RÚT DOANH THU (Pull-Payment)
          ========================================================= */}
      {activeTab === 'proceeds' && (
        <div className="max-w-xl mx-auto bg-[var(--panel)] border border-[var(--line)] rounded p-6 space-y-5">
          <div className="border-b border-[var(--line)] pb-3">
            <h2 className="font-sans font-semibold text-xl text-[var(--text)]">Doanh thu bán tranh</h2>
            <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
              Hợp đồng Marketplace áp dụng cơ chế <strong>Pull-Payment</strong> nhằm bảo đảm an toàn, loại bỏ triệt để rủi ro tấn công từ chối dịch vụ (DoS) hoặc Reentrancy. Tiền bán tranh sẽ được lưu vào số dư của bạn trên hợp đồng để bạn chủ động rút về ví.
            </p>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--line)] rounded p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-[var(--muted)] block">Số dư doanh thu khả dụng</span>
              <span className="tabular font-mono text-2xl font-bold text-[var(--up)]">
                {formatEther(proceeds)} ETH
              </span>
            </div>
            <button
              onClick={handleWithdraw}
              disabled={proceeds === 0n || withdrawTx.isBusy}
              className="btn-primary text-xs py-2 px-4"
            >
              {withdrawTx.isBusy ? 'Đang chuyển tiền...' : 'Rút toàn bộ doanh thu'}
            </button>
          </div>
          <TxStatusBanner state={withdrawTx.state} />
        </div>
      )}

      {/* =========================================================
          DRAWER ĐĂNG BÁN 2 BƯỚC
          ========================================================= */}
      {listingToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md h-full bg-[var(--panel)] border-l border-[var(--line)] p-6 flex flex-col justify-between shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                <span className="font-mono text-xs text-[var(--muted)]">
                  {listingToken.lot}
                </span>
                <button
                  onClick={() => {
                    if (!listTx.isBusy) {
                      listTx.reset()
                      setListingToken(null)
                    }
                  }}
                  disabled={listTx.isBusy}
                  className="p-1 text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-40"
                >
                  <X size={16} />
                </button>
              </div>

              <div>
                <h3 className="font-sans font-semibold text-xl text-[var(--text)]">Đăng bán tác phẩm</h3>
                <p className="text-xs text-[var(--muted)] mt-1">
                  {listingToken.meta?.name || `Tác phẩm #${listingToken.tokenId}`}
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-3 text-xs">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-xs font-semibold ${
                      listStep === 'approved' || listStep === 'done'
                        ? 'bg-[var(--up)] text-black'
                        : listStep === 'approving'
                        ? 'bg-[var(--accent)] text-black animate-pulse'
                        : 'bg-[var(--raised)] text-[var(--muted)] border border-[var(--line)]'
                    }`}
                  >
                    {listStep === 'approved' || listStep === 'done' ? <Check size={13} /> : '1'}
                  </div>
                  <div>
                    <span className="text-[var(--text)] font-medium">Bước 1: Cấp quyền chuyển tác phẩm</span>
                    <p className="text-[11px] text-[var(--muted)]">
                      {checkingApproval
                        ? 'Đang kiểm tra trạng thái approve hiện tại…'
                        : skippedApprove
                        ? 'Đã cấp quyền cho sàn trước đó — bỏ qua bước 1.'
                        : 'Cho phép sàn Marketplace quản lý token khi khớp lệnh'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-xs font-semibold ${
                      listStep === 'done'
                        ? 'bg-[var(--up)] text-black'
                        : listStep === 'listing'
                        ? 'bg-[var(--accent)] text-black animate-pulse'
                        : 'bg-[var(--raised)] text-[var(--muted)] border border-[var(--line)]'
                    }`}
                  >
                    {listStep === 'done' ? <Check size={13} /> : '2'}
                  </div>
                  <div>
                    <span className="text-[var(--text)] font-medium">Bước 2: Xác nhận giá niêm yết</span>
                    <p className="text-[11px] text-[var(--muted)]">Đưa tác phẩm lên bảng giao dịch công khai</p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <label className="block text-xs font-medium text-[var(--text)]">
                  Giá chào bán (ETH)
                </label>
                <input
                  type="text"
                  placeholder="0.005"
                  value={listPrice}
                  onChange={(e) => {
                    setListPrice(e.target.value)
                    if (listStepError) setListStepError(null)
                  }}
                  className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--line)] rounded text-xs font-mono text-[var(--text)] placeholder-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {paused && (
                <div className="p-3 bg-[rgba(245,194,107,0.12)] border border-[rgba(245,194,107,0.3)] rounded text-xs text-[var(--warn)]">
                  Sàn đang tạm dừng — không thể niêm yết mới.
                </div>
              )}

              {listStepError && (
                <div className="p-3 bg-[rgba(255,123,123,0.12)] border border-[rgba(255,123,123,0.3)] rounded text-xs text-[var(--down)]">
                  {listStepError}
                </div>
              )}

              <TxStatusBanner state={listTx.state} />
            </div>

            <div className="pt-4 border-t border-[var(--line)] flex gap-2">
              <button
                onClick={() => {
                  if (!listTx.isBusy) {
                    listTx.reset()
                    setListingToken(null)
                  }
                }}
                disabled={listTx.isBusy}
                className="btn-secondary flex-1 text-xs"
              >
                Hủy
              </button>

              {checkingApproval ? (
                <button disabled className="btn-primary flex-1 text-xs opacity-60">
                  <Loader2 size={14} className="animate-spin" /> Đang kiểm tra…
                </button>
              ) : listStep === 'idle' ? (
                <button
                  onClick={handleStep1Approve}
                  disabled={Boolean(paused) || listTx.isBusy}
                  className="btn-primary flex-1 text-xs"
                >
                  Bắt đầu: Bước 1 Cấp quyền
                </button>
              ) : listStep === 'approving' ? (
                <button disabled className="btn-primary flex-1 text-xs opacity-60">
                  <Loader2 size={14} className="animate-spin" /> Đang cấp quyền...
                </button>
              ) : listStep === 'approved' ? (
                <button
                  onClick={handleStep2ListItem}
                  disabled={Boolean(paused) || listTx.isBusy || !listPrice.trim()}
                  className="btn-primary flex-1 text-xs"
                >
                  Tiếp tục: Bước 2 Niêm yết
                </button>
              ) : listStep === 'listing' ? (
                <button disabled className="btn-primary flex-1 text-xs opacity-60">
                  <Loader2 size={14} className="animate-spin" /> Đang niêm yết...
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL HỦY NIÊM YẾT CÓ XÁC NHẬN
          ========================================================= */}
      {cancellingToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="p-6 max-w-sm w-full bg-[var(--panel)] border border-[var(--line)] rounded shadow-2xl space-y-4">
            <h3 className="font-sans font-semibold text-lg text-[var(--text)]">Xác nhận hủy niêm yết</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Bạn có chắc chắn muốn hủy bán tác phẩm <strong>{cancellingToken.lot}</strong>? Tác phẩm sẽ được rút khỏi bảng giao dịch công khai.
            </p>
            <TxStatusBanner state={cancelTx.state} />
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  if (!cancelTx.isBusy) {
                    cancelTx.reset()
                    setCancellingToken(null)
                  }
                }}
                disabled={cancelTx.isBusy}
                className="btn-secondary flex-1 text-xs"
              >
                Giữ lại
              </button>
              <button
                onClick={handleConfirmCancel}
                disabled={cancelTx.isBusy}
                className="btn-danger flex-1 text-xs"
              >
                {cancelTx.isBusy ? 'Đang hủy...' : 'Đồng ý hủy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
