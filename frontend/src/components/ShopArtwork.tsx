import { useMemo } from 'react'
import GenerativeArt from './GenerativeArt'
import {
  drawEventTicketSvg,
  drawGameItemSvg,
  drawMusicCoverSvg,
  svgToDataUri,
} from '../lib/templateArt'
import type { VndItemArt } from '../lib/shopApi'

export default function ShopArtwork({
  art,
  alt,
  className = 'w-full h-full aspect-square',
}: {
  art: VndItemArt | null | undefined
  alt: string
  className?: string
}) {
  const dataUri = useMemo(() => {
    if (!art || art.kind === 'motif') return null
    if (art.kind === 'game') return svgToDataUri(drawGameItemSvg(art))
    if (art.kind === 'ticket') return svgToDataUri(drawEventTicketSvg(art))
    return svgToDataUri(drawMusicCoverSvg(art))
  }, [art])

  if (!art) {
    return <div className={`${className} bg-[#14181D]`} aria-hidden="true" />
  }

  if (art.kind === 'motif') {
    return (
      <GenerativeArt
        pattern={art.motifId}
        tokenId={art.seed}
        className={className}
      />
    )
  }

  return (
    <img
      src={dataUri ?? ''}
      alt={alt}
      className={`${className} object-cover block bg-[#14181D]`}
    />
  )
}
