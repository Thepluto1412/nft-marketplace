import { formatLot } from '../lib/format'

export type ArtPattern = 'arcs' | 'grid' | 'blocks' | 'diagonals'

export const PATTERNS: { id: ArtPattern; name: string }[] = [
  { id: 'arcs',      name: 'Vòng cung đối xứng' },
  { id: 'grid',      name: 'Ô lưới cấu trúc' },
  { id: 'blocks',    name: 'Khối chồng hình học' },
  { id: 'diagonals', name: 'Đường chéo nhịp điệu' },
]

// Bảng màu phẳng chuẩn bàn giao dịch: Bone, Graphite, Cobalt, Xám
const C_BONE     = '#E7E3D8'
const C_GRAPHITE = '#14181D'
const C_COBALT   = '#6E8BFF'
const C_GRAY     = '#B8B5AB'

function pseudoRandom(seed: number) {
  const x = Math.sin(seed + 1) * 10000
  return x - Math.floor(x)
}

/**
 * Sinh mã nguồn SVG phẳng xác định theo tokenId (arcs, grid, blocks, diagonals).
 * Hoàn toàn không dùng gradient, không blur, không chữ lồng.
 */
export function generateSvgString(tokenId: number, patternOverride?: ArtPattern): string {
  const patternIndex = patternOverride
    ? PATTERNS.findIndex(p => p.id === patternOverride)
    : Math.abs(tokenId) % 4

  const s1 = pseudoRandom(tokenId * 13)
  const s2 = pseudoRandom(tokenId * 29)
  const s3 = pseudoRandom(tokenId * 47)

  let content = ''

  if (patternIndex === 0) {
    // Vòng cung đối xứng (Arcs)
    const r1 = 70 + Math.floor(s1 * 35)
    const r2 = 35 + Math.floor(s2 * 25)
    const cx = Math.floor(s1 * 60) + 70
    const cy = Math.floor(s2 * 60) + 70
    content = `
      <rect x="24" y="24" width="152" height="152" fill="${C_GRAY}" opacity="0.35" />
      <circle cx="${cx}" cy="${cy}" r="${r1}" fill="${C_GRAPHITE}" />
      <circle cx="${cx}" cy="${cy}" r="${r2}" fill="${C_COBALT}" />
      <path d="M 24 100 A 76 76 0 0 1 176 100 Z" fill="${C_BONE}" />
      <circle cx="100" cy="100" r="16" fill="${C_BONE}" stroke="${C_GRAPHITE}" stroke-width="3" />
      <line x1="24" y1="176" x2="176" y2="24" stroke="${C_GRAPHITE}" stroke-width="2" />
    `
  } else if (patternIndex === 1) {
    // Ô lưới cấu trúc (Grid)
    const splitX = 60 + Math.floor(s1 * 80)
    const splitY = 60 + Math.floor(s2 * 80)
    content = `
      <rect x="24" y="24" width="${splitX - 24}" height="${splitY - 24}" fill="${C_COBALT}" />
      <rect x="${splitX}" y="24" width="${176 - splitX}" height="${splitY - 24}" fill="${C_GRAY}" />
      <rect x="24" y="${splitY}" width="${splitX - 24}" height="${176 - splitY}" fill="${C_GRAY}" opacity="0.5" />
      <rect x="${splitX}" y="${splitY}" width="${176 - splitX}" height="${176 - splitY}" fill="${C_GRAPHITE}" />
      <line x1="24" y1="${splitY}" x2="176" y2="${splitY}" stroke="${C_GRAPHITE}" stroke-width="3" />
      <line x1="${splitX}" y1="24" x2="${splitX}" y2="176" stroke="${C_GRAPHITE}" stroke-width="3" />
    `
  } else if (patternIndex === 2) {
    // Khối chồng hình học (Blocks)
    const bW = 65 + Math.floor(s1 * 45)
    const bH = 65 + Math.floor(s2 * 45)
    content = `
      <rect x="32" y="32" width="136" height="136" fill="${C_GRAY}" opacity="0.3" />
      <rect x="42" y="48" width="${bW}" height="${bH}" fill="${C_GRAPHITE}" />
      <rect x="${48 + Math.floor(s3 * 40)}" y="38" width="56" height="104" fill="${C_COBALT}" />
      <circle cx="138" cy="138" r="26" fill="${C_BONE}" stroke="${C_GRAPHITE}" stroke-width="2.5" />
      <rect x="26" y="156" width="148" height="6" fill="${C_GRAPHITE}" />
    `
  } else {
    // Đường chéo nhịp điệu (Diagonals)
    const shift = Math.floor(s1 * 28)
    content = `
      <rect x="24" y="24" width="152" height="152" fill="${C_GRAY}" opacity="0.25" />
      <polygon points="24,24 176,24 24,176" fill="${C_GRAPHITE}" />
      <polygon points="${40 + shift},24 176,${40 + shift} 176,24" fill="${C_COBALT}" />
      <circle cx="100" cy="100" r="30" fill="${C_BONE}" stroke="${C_GRAPHITE}" stroke-width="3" />
      <line x1="24" y1="24" x2="176" y2="176" stroke="${C_BONE}" stroke-width="2" />
    `
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="100%" height="100%"><rect width="200" height="200" fill="${C_BONE}" />${content.trim()}<rect x="24" y="24" width="152" height="152" fill="none" stroke="${C_GRAPHITE}" stroke-width="1.5" /></svg>`.replace(/\s+/g, ' ')
}

export interface CustomArtAttribute {
  trait_type: string
  value: string
}

/**
 * Tính kích thước byte UTF-8 của chuỗi data URI hoặc văn bản.
 */
export function getByteSize(text: string): number {
  return new TextEncoder().encode(text).length
}

/**
 * Tạo chuỗi Base64 Data URI cho metadata JSON của tác phẩm.
 * Tối ưu kích thước nhỏ gọn dưới 2KB on-chain.
 */
export function createNftMetadataDataUri(
  name: string,
  description: string,
  seed: number,
  pattern?: ArtPattern,
  customAttributes?: CustomArtAttribute[],
): string {
  const safeSeed = Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0
  const svg = generateSvgString(safeSeed, pattern)
  const svgBase64 =
    typeof window !== 'undefined' ? window.btoa(svg) : Buffer.from(svg).toString('base64')
  const imageUri = `data:image/svg+xml;base64,${svgBase64}`

  const patternName =
    (pattern ? PATTERNS.find((p) => p.id === pattern)?.name : undefined) ??
    PATTERNS[safeSeed % PATTERNS.length].name

  const extraAttrs = (customAttributes ?? [])
    .map((a) => ({ trait_type: a.trait_type.trim(), value: a.value.trim() }))
    .filter((a) => a.trait_type.length > 0 && a.value.length > 0)

  const metadata: {
    name: string
    description?: string
    image: string
    attributes: { trait_type: string; value: string | number }[]
  } = {
    name: name.trim() || formatLot(safeSeed),
    image: imageUri,
    attributes: [
      { trait_type: 'Bố cục', value: patternName },
      { trait_type: 'Seed', value: safeSeed },
      ...extraAttrs,
    ],
  }

  if (description.trim()) {
    metadata.description = description.trim()
  } else {
    metadata.description = 'Tác phẩm hình học trên Atelier.'
  }

  const jsonStr = JSON.stringify(metadata)
  const jsonBase64 =
    typeof window !== 'undefined'
      ? window.btoa(unescape(encodeURIComponent(jsonStr)))
      : Buffer.from(jsonStr).toString('base64')
  return `data:application/json;base64,${jsonBase64}`
}

interface GenerativeArtProps {
  tokenId: number
  pattern?: ArtPattern
  className?: string
}

/** Component hiển thị tranh hình học phẳng xác định từ tokenId */
export default function GenerativeArt({ tokenId, pattern, className = '' }: GenerativeArtProps) {
  const svgContent = generateSvgString(tokenId, pattern)

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center bg-[#E7E3D8] select-none ${className}`}
      dangerouslySetInnerHTML={{ __html: svgContent }}
    />
  )
}
