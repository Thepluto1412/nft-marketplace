import type { NftListing } from '../services/contracts'
import { shortAddr, ipfsUrl } from '../config'
import GenerativeArt from './GenerativeArt'

interface NftCardProps {
  token:   NftListing
  lotNum:  number
  onClick: () => void
}

export default function NftCard({ token, lotNum, onClick }: NftCardProps) {
  const imgSrc = token.metadata?.image ? ipfsUrl(token.metadata.image) : null
  const name   = token.metadata?.name ?? `Tác phẩm Số #${token.tokenId}`

  return (
    <article
      className="museum-frame group flex flex-col cursor-pointer overflow-hidden text-left"
      onClick={onClick}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      tabIndex={0}
      role="button"
      aria-label={`${name} — ${token.isListed ? token.priceEth + ' ETH' : 'Chưa niêm yết'}`}
    >
      {/* Artwork Canvas Frame */}
      <div className="relative aspect-square w-full overflow-hidden bg-[var(--bg-subtle)] border-b border-[var(--border)]">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={name}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            onError={(e) => {
              // If IPFS or image link fails, fallback gracefully to GenerativeArt
              (e.currentTarget as HTMLElement).style.display = 'none'
            }}
          />
        ) : (
          <GenerativeArt tokenId={token.tokenId} />
        )}

        {/* Listing Status Ribbon */}
        <div className="absolute top-3 right-3 z-10">
          {token.isListed ? (
            <span className="status-badge status-badge-listed bg-black/70 backdrop-blur-md shadow-md text-white border-amber-500/40">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Đang chào bán
            </span>
          ) : (
            <span className="status-badge status-badge-unlisted bg-black/60 backdrop-blur-md text-white/80 border-white/20">
              Bộ sưu tập riêng
            </span>
          )}
        </div>

        {/* Lot index tag overlay */}
        <div className="absolute bottom-3 left-3 z-10">
          <span className="lot-tag bg-black/75 backdrop-blur-md text-white/90 px-2 py-1 border border-white/10 rounded-sm">
            LOT #{String(lotNum).padStart(3, '0')}
          </span>
        </div>
      </div>

      {/* Museum Plaque Information */}
      <div className="p-5 flex flex-col justify-between flex-1 bg-[var(--bg-card)]">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-[var(--fg-muted)] mb-1">
            <span>TOKEN #{token.tokenId}</span>
            <span className="text-[10px] tracking-wider uppercase">ERC-721</span>
          </div>

          <h3 className="font-serif text-lg font-medium text-[var(--fg)] leading-snug group-hover:text-[var(--accent)] transition-colors">
            {name}
          </h3>

          <p className="text-xs text-[var(--fg-muted)] mt-1 line-clamp-2 leading-relaxed">
            {token.metadata?.description || 'Tác phẩm nghệ thuật kỹ thuật số đã được bảo chứng và lưu trữ vĩnh viễn trên blockchain Ethereum Sepolia.'}
          </p>
        </div>

        <div className="mt-4 pt-4 border-t border-[var(--border)] flex items-end justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)] mb-0.5">
              {token.isListed ? 'Giá niêm yết' : 'Trạng thái'}
            </p>
            {token.isListed ? (
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-lg font-bold text-[var(--fg)]">
                  {token.priceEth}
                </span>
                <span className="font-mono text-xs font-medium text-[var(--accent)]">ETH</span>
              </div>
            ) : (
              <span className="text-xs font-mono text-[var(--fg-muted)] italic">
                Chưa chào bán
              </span>
            )}
          </div>

          <div className="text-right">
            <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)] mb-0.5">
              Chủ sở hữu
            </p>
            <span className="font-mono text-xs text-[var(--fg)] hover:text-[var(--accent)] transition-colors inline-block">
              {shortAddr(token.owner)}
            </span>
          </div>
        </div>
      </div>
    </article>
  )
}
