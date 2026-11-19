import { ImageOff } from 'lucide-react'
import type { NftListing } from '../services/contracts'
import { shortAddr, ipfsUrl } from '../config'

interface NftCardProps {
  token:   NftListing
  lotNum:  number
  onClick: () => void
}

export default function NftCard({ token, lotNum, onClick }: NftCardProps) {
  const imgSrc = token.metadata?.image ? ipfsUrl(token.metadata.image) : null
  const name   = token.metadata?.name ?? `NFT #${token.tokenId}`

  return (
    <article
      className="nft-card flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      onClick={onClick}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      tabIndex={0}
      role="button"
      aria-label={`${name} — ${token.isListed ? token.priceEth + ' ETH' : 'Chưa niêm yết'}`}
    >
      {/* Image area */}
      <div className="relative aspect-square w-full overflow-hidden bg-[var(--bg)] border-b border-[var(--border)]">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={name}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-250 group-hover:scale-105"
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-[var(--fg-muted)]">
            <ImageOff size={32} strokeWidth={1} />
            <span className="text-xs mono">Không có ảnh</span>
          </div>
        )}

        {token.isListed && (
          <div className="absolute top-2 right-2">
            <span className="badge badge-listed">Đang bán</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-4 flex flex-col gap-3 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="lot-number">Lot {String(lotNum).padStart(3, '0')}</p>
            <h3 className="font-serif text-base font-normal mt-0.5 leading-snug">
              {name}
            </h3>
          </div>
        </div>

        <div className="hairline" />

        <div className="flex items-end justify-between">
          <div>
            {token.isListed ? (
              <>
                <p className="section-label mb-0.5">Giá niêm yết</p>
                <p className="mono text-sm font-medium">{token.priceEth} ETH</p>
              </>
            ) : (
              <p className="text-xs text-[var(--fg-muted)]">Chưa niêm yết</p>
            )}
          </div>
          <span className="address-pill">{shortAddr(token.owner)}</span>
        </div>
      </div>
    </article>
  )
}
