import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { NftListing } from '../services/contracts'
import { formatLot, shortAddr, ipfsUrl } from '../config'
import GenerativeArt from './GenerativeArt'

interface NftCardProps {
  token: NftListing
}

export default function NftCard({ token }: NftCardProps) {
  const [imgError, setImgError] = useState(false)
  const lotText = formatLot(token.tokenId)
  const name = token.metadata?.name || `${lotText}`
  const rawImage = token.metadata?.image ? ipfsUrl(token.metadata.image) : null
  const showFallback = !rawImage || imgError

  return (
    <div className="bg-[var(--panel)] border border-[var(--line)] rounded flex flex-col overflow-hidden text-left hover:border-[var(--accent)] transition-colors">
      <Link
        to={`/nft/${token.tokenId}`}
        className="relative aspect-square w-full overflow-hidden bg-[var(--raised)] border-b border-[var(--line)] block focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        aria-label={`${lotText}: ${name}`}
      >
        {showFallback ? (
          <GenerativeArt tokenId={token.tokenId} />
        ) : (
          <img
            src={rawImage}
            alt={name}
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        )}

        <div className="absolute top-2.5 right-2.5">
          {token.isListed ? (
            <span className="badge badge-accent">
              Đang bán
            </span>
          ) : (
            <span className="badge">
              Chưa bán
            </span>
          )}
        </div>
      </Link>

      <div className="p-3.5 flex flex-col justify-between flex-1">
        <div>
          <p className="tabular font-mono text-[11px] text-[var(--muted)] mb-0.5">
            {lotText}
          </p>

          <Link
            to={`/nft/${token.tokenId}`}
            className="block font-medium text-sm text-[var(--text)] hover:text-[var(--accent)] transition-colors leading-snug truncate"
          >
            {name}
          </Link>

          {token.metadata?.description ? (
            <p className="text-xs text-[var(--muted)] mt-1 line-clamp-2 leading-relaxed">
              {token.metadata.description}
            </p>
          ) : null}
        </div>

        <div className="mt-3.5 pt-2.5 border-t border-[var(--line)] flex items-end justify-between text-xs">
          <div>
            <p className="text-[11px] text-[var(--muted)] mb-0.5">Giá</p>
            {token.isListed ? (
              <p className="tabular font-mono text-sm font-semibold text-[var(--text)]">
                {token.priceEth} <span className="text-[11px] font-normal text-[var(--muted)]">ETH</span>
              </p>
            ) : (
              <p className="text-xs text-[var(--muted)] italic">
                Chưa niêm yết
              </p>
            )}
          </div>

          <div className="text-right">
            <p className="text-[11px] text-[var(--muted)] mb-0.5">Người sở hữu</p>
            <p className="tabular font-mono text-xs text-[var(--muted)]">
              {shortAddr(token.owner)}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
