import { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, ImageOff, ShoppingCart, Info } from 'lucide-react'
import { formatEther } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { useTx } from '../hooks/useTx'
import TxBanner from '../components/TxBanner'
import { fetchToken, mktContract, type NftListing } from '../services/contracts'
import { MYNFT_ADDRESS, CHAIN_ID, shortAddr, ipfsUrl, addrLink } from '../config'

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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="h-6 w-20 skeleton mb-8" />
      <div className="grid md:grid-cols-2 gap-12">
        <div className="aspect-square skeleton" />
        <div className="flex flex-col gap-4">
          {[6, 4, 4, 3].map((_, i) => (
            <div key={i} className="h-6 skeleton" style={{ width: `${[80,60,50,40][i]}%` }} />
          ))}
        </div>
      </div>
    </div>
  )

  if (!token) return (
    <div className="max-w-5xl mx-auto px-4 py-24 text-center">
      <p className="font-serif text-2xl text-[var(--fg-muted)] mb-4">
        Không tìm thấy NFT #{tokenId}
      </p>
      <button onClick={onBack} className="btn-secondary">← Quay lại</button>
    </div>
  )

  const imgSrc = token.metadata?.image ? ipfsUrl(token.metadata.image) : null
  const name   = token.metadata?.name ?? `NFT #${token.tokenId}`
  const sellerReceives = token.isListed
    ? formatEther(token.price * 975n / 1000n)
    : '0'

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors mb-8"
      >
        <ArrowLeft size={14} /> Quay lại danh mục
      </button>

      <div className="grid md:grid-cols-2 gap-12">
        {/* Image */}
        <div>
          <div className="aspect-square border border-[var(--border)] overflow-hidden bg-[var(--bg)]">
            {imgSrc ? (
              <img src={imgSrc} alt={name} className="w-full h-full object-cover" />
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-[var(--fg-muted)]">
                <ImageOff size={48} strokeWidth={1} />
                <span className="text-sm mono">Metadata không khả dụng</span>
                <p className="text-xs text-center px-6 leading-relaxed">
                  NFT này đang dùng URI giả. Chủ sở hữu cần cập nhật tokenURI để hiển thị ảnh.
                </p>
              </div>
            )}
          </div>

          {token.metadata?.attributes && token.metadata.attributes.length > 0 && (
            <div className="mt-4">
              <p className="section-label mb-3">Thuộc tính</p>
              <div className="grid grid-cols-2 gap-2">
                {token.metadata.attributes.map((a, i) => (
                  <div key={i} className="border border-[var(--border)] p-3">
                    <p className="section-label">{a.trait_type}</p>
                    <p className="text-sm font-medium mt-0.5">{String(a.value)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex flex-col gap-6">
          <div>
            <p className="lot-number">Lot {String(tokenId).padStart(3, '0')}</p>
            <h1 className="font-serif text-3xl sm:text-4xl mt-1">{name}</h1>
            {token.metadata?.description && (
              <p className="text-sm text-[var(--fg-muted)] mt-3 leading-relaxed">
                {token.metadata.description}
              </p>
            )}
          </div>

          <div className="hairline" />

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="section-label mb-1">Chủ sở hữu</p>
              <a href={addrLink(token.owner)} target="_blank" rel="noreferrer"
                className="mono text-xs flex items-center gap-1 hover:text-[var(--accent)] transition-colors">
                {shortAddr(token.owner)} <ExternalLink size={10} />
              </a>
            </div>
            {token.isListed && token.seller && (
              <div>
                <p className="section-label mb-1">Người bán</p>
                <a href={addrLink(token.seller)} target="_blank" rel="noreferrer"
                  className="mono text-xs flex items-center gap-1 hover:text-[var(--accent)] transition-colors">
                  {shortAddr(token.seller)} <ExternalLink size={10} />
                </a>
              </div>
            )}
          </div>

          {token.isListed ? (
            <div className="border border-[var(--border)] p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="section-label mb-1">Giá niêm yết</p>
                  <p className="mono text-2xl font-medium">{token.priceEth} ETH</p>
                </div>
                <span className="badge badge-listed">Đang bán</span>
              </div>

              <div className="hairline" />

              <div className="flex flex-col gap-1 text-xs text-[var(--fg-muted)]">
                <div className="flex justify-between">
                  <span>Giá niêm yết</span>
                  <span className="mono">{token.priceEth} ETH</span>
                </div>
                <div className="flex justify-between">
                  <span>Phí sàn (2.5%)</span>
                  <span className="mono text-[var(--accent)]">
                    −{formatEther(token.price * 25n / 1000n)} ETH
                  </span>
                </div>
                <div className="flex justify-between font-medium text-[var(--fg)]">
                  <span>Người bán nhận</span>
                  <span className="mono">{sellerReceives} ETH</span>
                </div>
              </div>

              {canBuy ? (
                <button onClick={handleBuy} disabled={isBusy} className="btn-primary w-full">
                  <ShoppingCart size={15} />
                  {isBusy ? 'Đang xử lý…' : `Mua với giá ${token.priceEth} ETH`}
                </button>
              ) : !address ? (
                <p className="text-xs text-[var(--fg-muted)] text-center">Kết nối wallet để mua</p>
              ) : token.seller?.toLowerCase() === address?.toLowerCase() ? (
                <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                  <Info size={12} /> Bạn đang niêm yết NFT này. Hủy từ trang "Của tôi".
                </div>
              ) : null}

              <TxBanner tx={tx} onDismiss={reset} />
            </div>
          ) : (
            <div className="border border-[var(--border)] p-5 text-sm text-[var(--fg-muted)]">
              NFT này chưa được niêm yết bán.
            </div>
          )}

          <div className="text-xs text-[var(--fg-muted)] border-t border-[var(--border)] pt-4 flex flex-col gap-1">
            <p className="section-label mb-1">Thông tin hợp đồng</p>
            <div className="flex justify-between">
              <span>Token ID</span><span className="mono">{tokenId}</span>
            </div>
            <div className="flex justify-between">
              <span>Tiêu chuẩn</span><span className="mono">ERC-721</span>
            </div>
            <div className="flex justify-between">
              <span>Mạng</span><span className="mono">Sepolia</span>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
