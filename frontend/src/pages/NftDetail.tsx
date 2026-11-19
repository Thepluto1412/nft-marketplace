import { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, ShoppingCart, Info, Award, ShieldCheck } from 'lucide-react'
import { formatEther } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { fetchToken, mktContract, type NftListing } from '../services/contracts'
import { MYNFT_ADDRESS, MARKET_ADDRESS, CHAIN_ID, shortAddr, ipfsUrl, addrLink } from '../config'
import GenerativeArt from '../components/GenerativeArt'

interface NftDetailProps {
  tokenId: number
  onBack:  () => void
}

export default function NftDetail({ tokenId, onBack }: NftDetailProps) {
  const { signer, address, chainId } = useWallet()
  const [token,   setToken]   = useState<NftListing | null>(null)
  const [loading, setLoading] = useState(true)
  const { tx, run, reset, isBusy } = useTx()

  const load = async () => {
    setLoading(true)
    const t = await fetchToken(tokenId)
    setToken(t)
    setLoading(false)
  }

  useEffect(() => { load() }, [tokenId])

  const canBuy = !!(
    address &&
    chainId === CHAIN_ID &&
    token?.isListed &&
    token.seller?.toLowerCase() !== address.toLowerCase()
  )

  const handleBuy = async () => {
    if (!signer || !token) return
    const mkt = mktContract(signer)
    await run(
      () => mkt.buyItem(MYNFT_ADDRESS, BigInt(tokenId), { value: token.price }) as Promise<Awaited<ReturnType<typeof mkt.buyItem>>>,
      () => load(),
    )
  }

  if (loading) return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="h-6 w-24 bg-[var(--bg-subtle)] animate-pulse rounded mb-8" />
      <div className="grid md:grid-cols-12 gap-12">
        <div className="md:col-span-6 aspect-square bg-[var(--bg-subtle)] animate-pulse rounded-sm" />
        <div className="md:col-span-6 space-y-6">
          <div className="h-10 w-3/4 bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-4 w-1/2 bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-32 bg-[var(--bg-subtle)] animate-pulse" />
        </div>
      </div>
    </div>
  )

  if (!token) return (
    <div className="max-w-4xl mx-auto px-4 py-24 text-center border border-[var(--border)] bg-[var(--bg-card)] my-12">
      <Award size={40} className="mx-auto text-[var(--accent)] mb-4" strokeWidth={1} />
      <p className="font-serif text-3xl text-[var(--fg)] mb-2">Không tìm thấy tác phẩm #{tokenId}</p>
      <p className="text-sm text-[var(--fg-muted)] mb-6 font-sans">
        Tác phẩm có thể chưa được đúc trên hợp đồng MyNFT tại địa chỉ này.
      </p>
      <button onClick={onBack} className="btn-secondary text-xs uppercase font-mono">
        ← Quay lại danh mục
      </button>
    </div>
  )

  const imgSrc = token.metadata?.image ? ipfsUrl(token.metadata.image) : null
  const name   = token.metadata?.name ?? `Tác phẩm Số #${token.tokenId}`
  
  // Calculate exact fee
  const feeBps = 250n // 2.5%
  const feeAmount = token.isListed ? (token.price * feeBps) / 10000n : 0n
  const sellerReceives = token.isListed ? formatEther(token.price - feeAmount) : '0'

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      {/* Back button */}
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
        >
          <ArrowLeft size={14} /> Quay lại phòng tranh
        </button>
        <span className="font-mono text-xs text-[var(--fg-muted)]">
          LOT #{String(tokenId).padStart(3, '0')} · SEPOLIA
        </span>
      </div>

      <div className="grid md:grid-cols-12 gap-12 items-start">
        {/* Left Column: Artwork Canvas & Certificate */}
        <div className="md:col-span-6 space-y-6">
          <div className="museum-frame p-3 bg-[var(--bg-card)] border border-[var(--border)] shadow-xl">
            <div className="relative aspect-square w-full overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border)]">
              {imgSrc ? (
                <img
                  src={imgSrc}
                  alt={name}
                  className="w-full h-full object-cover"
                  onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none' }}
                />
              ) : (
                <GenerativeArt tokenId={tokenId} />
              )}
            </div>

            {/* Sub-label under frame */}
            <div className="pt-3 pb-1 px-2 flex items-center justify-between text-[11px] font-mono text-[var(--fg-muted)]">
              <span>Độc bản Kỹ thuật số #00{tokenId}</span>
              <span className="uppercase text-emerald-600 dark:text-emerald-400 font-semibold">
                ✓ Đã xác thực
              </span>
            </div>
          </div>

          {/* Certificate of Authenticity */}
          <div className="border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[var(--accent)]">
              <ShieldCheck size={18} />
              <h4 className="font-serif text-sm font-semibold tracking-wide uppercase">
                Chứng thư Xác thực On-Chain
              </h4>
            </div>
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Quyền sở hữu tác phẩm này được lưu giữ bất biến trên blockchain Ethereum Sepolia 
              thông qua hợp đồng thông minh chuẩn ERC-721.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] font-mono border-t border-[var(--border)]">
              <div>
                <span className="text-[var(--fg-muted)] block text-[10px] uppercase">Tiêu chuẩn</span>
                <span>ERC-721 + URIStorage</span>
              </div>
              <div>
                <span className="text-[var(--fg-muted)] block text-[10px] uppercase">Mạng lưới</span>
                <span>Ethereum Sepolia (#11155111)</span>
              </div>
            </div>
          </div>

          {/* Attributes if available */}
          {token.metadata?.attributes && token.metadata.attributes.length > 0 && (
            <div className="border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-widest text-[var(--fg-muted)]">
                Thuộc Tính & Đặc Trưng
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {token.metadata.attributes.map((a, i) => (
                  <div key={i} className="border border-[var(--border)] p-2.5 bg-[var(--bg-subtle)] text-center">
                    <p className="text-[10px] font-mono uppercase text-[var(--fg-muted)]">{a.trait_type}</p>
                    <p className="text-xs font-semibold mt-0.5">{String(a.value)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Information, Provenance, and Purchase Action */}
        <div className="md:col-span-6 space-y-8 text-left">
          {/* Header */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="lot-tag bg-[var(--fg)] text-[var(--bg)] px-2.5 py-1">
                LOT #{String(tokenId).padStart(3, '0')}
              </span>
              {token.isListed ? (
                <span className="status-badge status-badge-listed">Đang chào bán</span>
              ) : (
                <span className="status-badge status-badge-unlisted">Bộ sưu tập riêng</span>
              )}
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium text-[var(--fg)] tracking-tight">
              {name}
            </h1>

            <p className="text-sm text-[var(--fg-muted)] leading-relaxed font-sans font-light">
              {token.metadata?.description || 
               'Tác phẩm thuộc bộ sưu tập nghệ thuật đương đại, được tạo lập và định danh độc bản. Bảo chứng phi tập trung bởi hợp đồng MyNFT.'}
            </p>
          </div>

          {/* Provenance Box: Owner & Seller */}
          <div className="grid grid-cols-2 gap-4 border-y border-[var(--border)] py-4 text-xs font-mono">
            <div>
              <p className="text-[10px] uppercase text-[var(--fg-muted)] tracking-wider">Chủ sở hữu hiện tại</p>
              <a
                href={addrLink(token.owner)}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-semibold text-[var(--fg)] hover:text-[var(--accent)] transition-colors"
              >
                {shortAddr(token.owner)}
                <ExternalLink size={11} />
              </a>
            </div>
            {token.isListed && token.seller && (
              <div>
                <p className="text-[10px] uppercase text-[var(--fg-muted)] tracking-wider">Người đăng bán</p>
                <a
                  href={addrLink(token.seller)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-semibold text-[var(--fg)] hover:text-[var(--accent)] transition-colors"
                >
                  {shortAddr(token.seller)}
                  <ExternalLink size={11} />
                </a>
              </div>
            )}
          </div>

          {/* Purchase / Commercial Action Box */}
          {token.isListed ? (
            <div className="border-2 border-[var(--border-strong)] bg-[var(--bg-card)] p-6 space-y-5">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">
                    Giá niêm yết hiện hành
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="font-mono text-3xl sm:text-4xl font-bold text-[var(--fg)]">
                      {token.priceEth}
                    </span>
                    <span className="font-mono text-lg font-semibold text-[var(--accent)]">
                      ETH
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-mono uppercase px-2 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                    Sẵn sàng chuyển nhượng
                  </span>
                </div>
              </div>

              {/* Fee Receipt Breakdown */}
              <div className="p-4 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-sm space-y-2 text-xs font-mono">
                <div className="flex justify-between text-[var(--fg-muted)]">
                  <span>Giá người mua thanh toán:</span>
                  <span className="font-semibold text-[var(--fg)]">{token.priceEth} ETH</span>
                </div>
                <div className="flex justify-between text-[var(--fg-muted)]">
                  <span>Phí sàn đấu giá (2.5%):</span>
                  <span className="text-[var(--accent)]">−{formatEther(feeAmount)} ETH</span>
                </div>
                <div className="hairline-t pt-2 flex justify-between font-bold text-[var(--fg)] text-sm">
                  <span>Người bán thực nhận:</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{sellerReceives} ETH</span>
                </div>
              </div>

              {/* Action Button */}
              {canBuy ? (
                <button
                  onClick={handleBuy}
                  disabled={isBusy}
                  className="btn-primary w-full py-4 text-sm uppercase tracking-wider font-mono font-bold"
                >
                  <ShoppingCart size={18} />
                  {isBusy ? 'Đang xác thực giao dịch…' : `Mua Ngay Với Giá ${token.priceEth} ETH`}
                </button>
              ) : !address ? (
                <div className="p-4 border border-dashed border-[var(--border)] text-center text-xs font-mono text-[var(--fg-muted)]">
                  Vui lòng kết nối ví MetaMask góc trên để thực hiện giao dịch mua tác phẩm.
                </div>
              ) : token.seller?.toLowerCase() === address.toLowerCase() ? (
                <div className="p-4 border border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-center font-mono text-[var(--fg-muted)] flex items-center justify-center gap-2">
                  <Info size={14} className="text-amber-500" />
                  Bạn là người đăng bán tác phẩm này. Để hủy niêm yết, vui lòng vào trang "Của tôi".
                </div>
              ) : null}

              <TxBanner tx={tx} onDismiss={reset} />
            </div>
          ) : (
            <div className="border border-[var(--border)] bg-[var(--bg-card)] p-8 text-center space-y-3">
              <p className="font-serif text-xl font-medium">Tác phẩm thuộc bộ sưu tập cá nhân</p>
              <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto font-sans">
                Hiện tại chủ sở hữu chưa niêm yết tác phẩm này lên sàn giao dịch. 
                Bạn có thể theo dõi biến động trên Etherscan.
              </p>
            </div>
          )}

          {/* Smart Contract Deep Links */}
          <div className="border border-[var(--border)] bg-[var(--bg-card)] p-5 space-y-3 text-xs font-mono">
            <p className="font-sans font-semibold uppercase tracking-wider text-[11px] text-[var(--fg)]">
              Thông Số Hợp Đồng On-Chain
            </p>
            <div className="space-y-1.5 text-[var(--fg-muted)]">
              <div className="flex justify-between">
                <span>Hợp đồng NFT:</span>
                <a href={addrLink(MYNFT_ADDRESS)} target="_blank" rel="noreferrer" className="text-[var(--fg)] hover:text-[var(--accent)] underline">
                  {shortAddr(MYNFT_ADDRESS)}
                </a>
              </div>
              <div className="flex justify-between">
                <span>Hợp đồng Sàn:</span>
                <a href={addrLink(MARKET_ADDRESS)} target="_blank" rel="noreferrer" className="text-[var(--fg)] hover:text-[var(--accent)] underline">
                  {shortAddr(MARKET_ADDRESS)}
                </a>
              </div>
              <div className="flex justify-between">
                <span>Token ID:</span>
                <span className="text-[var(--fg)]">#{tokenId}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
