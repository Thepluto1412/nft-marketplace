import { MOTIFS, drawMotif, type MotifId, type MotifInfo } from '../art/diaHinh'

/**
 * Tranh "Địa hình" trên giao diện: dùng chung bộ sinh tranh với script seed
 * (frontend/src/art/diaHinh.js), nên tác phẩm mint từ tab Mint cùng ngôn ngữ hình
 * và cùng cấu trúc metadata với 35 tác phẩm của bộ sưu tập.
 */

export type ArtPattern = MotifId

/** Danh mục mô-típ cho bộ chọn ở tab Mint (mỗi tác phẩm của bộ sưu tập là một mô-típ riêng). */
export const PATTERNS: MotifInfo[] = MOTIFS

/** Mô-típ dùng khi một token không có metadata đọc được (ảnh dự phòng xác định theo tokenId). */
function fallbackMotif(tokenId: number): MotifId {
  const n = Math.abs(Math.floor(tokenId))
  return MOTIFS[n % MOTIFS.length].id
}

/**
 * Sinh SVG xác định. Có `pattern` → vẽ mô-típ đó với `seed`;
 * không có → ảnh dự phòng theo tokenId.
 */
export function generateSvgString(seed: number, pattern?: ArtPattern): string {
  return drawMotif(pattern ?? fallbackMotif(seed), seed)
}

export interface CustomArtAttribute {
  trait_type: string
  value: string
}

/** Kích thước byte UTF-8 của chuỗi (data URI, JSON…). */
export function getByteSize(text: string): number {
  return new TextEncoder().encode(text).length
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

/**
 * Tạo data URI metadata JSON cho tác phẩm mint từ tab Mint.
 * Thuộc tính trùng khớp bộ sưu tập: Bộ sưu tập, Mô-típ, Vùng cảm hứng, Hạt giống, Định dạng.
 */
export function createNftMetadataDataUri(
  name: string,
  description: string,
  seed: number,
  pattern: ArtPattern,
  customAttributes?: CustomArtAttribute[],
  categoryLabel = 'Nghệ thuật sinh tự động',
): string {
  const safeSeed = Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0
  const motif = MOTIFS.find((m) => m.id === pattern) ?? MOTIFS[0]
  const svg = drawMotif(motif.id, safeSeed)

  const extraAttrs = (customAttributes ?? [])
    .map((a) => ({ trait_type: a.trait_type.trim(), value: a.value.trim() }))
    .filter((a) => a.trait_type.length > 0 && a.value.length > 0)

  const title = name.trim() || `${motif.name}, hạt giống ${safeSeed}`
  const metadata = {
    name: title,
    description:
      description.trim() ||
      `Biến thể "${motif.name}" của bộ sưu tập Địa hình, sinh bằng thuật toán với hạt giống ${safeSeed}.`,
    image: `data:image/svg+xml;base64,${toBase64Utf8(svg)}`,
    attributes: [
      { trait_type: 'Danh mục', value: categoryLabel },
      { trait_type: 'Bộ sưu tập', value: 'Địa hình' },
      { trait_type: 'Mô-típ', value: motif.name },
      { trait_type: 'Vùng cảm hứng', value: motif.region },
      { trait_type: 'Hạt giống', value: String(safeSeed) },
      { trait_type: 'Định dạng', value: 'SVG nhúng on-chain' },
      ...extraAttrs,
    ],
  }

  return `data:application/json;base64,${toBase64Utf8(JSON.stringify(metadata))}`
}

interface GenerativeArtProps {
  /** tokenId (ảnh dự phòng) hoặc seed (khi có `pattern`) */
  tokenId: number
  pattern?: ArtPattern
  className?: string
  /** Văn bản thay thế; mặc định để trống vì tranh thường đi kèm tên tác phẩm ngay bên cạnh */
  label?: string
}

/** Hiển thị một tranh "Địa hình" xác định. */
export default function GenerativeArt({ tokenId, pattern, className = '', label }: GenerativeArtProps) {
  const svgContent = generateSvgString(tokenId, pattern)

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative w-full h-full flex items-center justify-center bg-[#E7E3D8] select-none [&>svg]:w-full [&>svg]:h-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svgContent }}
    />
  )
}
