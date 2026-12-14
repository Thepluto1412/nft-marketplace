import { formatEther } from 'ethers'
import type { NftMetadata } from '../data/types'
import { getCurrentLang, translateFor, type Lang } from '../i18n'

/**
 * Định dạng số wei sang ETH với số chữ số thập phân cố định bằng BigInt (tránh sai số float).
 */
export function formatEth(wei: bigint, digits = 4): string {
  const negative = wei < 0n
  const abs = negative ? -wei : wei
  const d = Math.max(0, Math.min(18, Math.floor(digits)))

  if (d === 0) {
    const whole = abs / 10n ** 18n
    return `${negative ? '-' : ''}${whole.toString()}`
  }

  const divisor = 10n ** BigInt(18 - d)
  const scaled = abs / divisor
  const factor = 10n ** BigInt(d)
  const whole = scaled / factor
  const frac = (scaled % factor).toString().padStart(d, '0')
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`
}

/**
 * Định dạng chính xác toàn bộ chữ số thập phân của wei sang ETH (dùng cho tooltip hoặc tách phí lẻ).
 */
export function formatEthExact(wei: bigint): string {
  return formatEther(wei)
}

/**
 * Thống nhất định dạng Lot: Lot = tokenId + 1, tối thiểu 3 chữ số (ví dụ: Lot 001).
 */
export function formatLot(tokenId: number): string {
  const lotNum = tokenId + 1
  return `Lot ${String(lotNum).padStart(3, '0')}`
}

/**
 * Rút gọn địa chỉ ví dạng 0x1234…abcd.
 */
export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

/**
 * Định dạng thời gian tương đối theo ngôn ngữ đang chọn từ Unix timestamp (giây).
 */
export function timeAgo(timestampSec?: number, lang?: Lang): string {
  if (timestampSec == null || !Number.isFinite(timestampSec)) return '—'
  const activeLang = lang ?? getCurrentLang()
  const nowSec = Math.floor(Date.now() / 1000)
  const diff = Math.max(0, nowSec - Math.floor(timestampSec))

  if (diff < 60) return translateFor(activeLang, 'common.timeJustNow')
  if (diff < 3600) {
    const n = Math.floor(diff / 60)
    return translateFor(
      activeLang,
      n === 1 ? 'common.timeMinutesAgo_one' : 'common.timeMinutesAgo_other',
      { n },
    )
  }
  if (diff < 86400) {
    const n = Math.floor(diff / 3600)
    return translateFor(
      activeLang,
      n === 1 ? 'common.timeHoursAgo_one' : 'common.timeHoursAgo_other',
      { n },
    )
  }
  if (diff < 2592000) {
    const n = Math.floor(diff / 86400)
    return translateFor(
      activeLang,
      n === 1 ? 'common.timeDaysAgo_one' : 'common.timeDaysAgo_other',
      { n },
    )
  }
  return new Date(timestampSec * 1000).toLocaleDateString(activeLang === 'en' ? 'en-US' : 'vi-VN')
}

/**
 * Chỉ trả ảnh nhúng thẳng trong metadata (data:image/...). Ảnh trỏ ra ngoài (ipfs, http)
 * không được tải để trình duyệt người xem không gọi tới máy chủ lạ; CSP cũng chặn chúng.
 */
export function embeddedImageSrc(image: string | null | undefined): string | null {
  if (typeof image !== 'string') return null
  return /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(image) ? image : null
}

/**
 * Lấy giá trị thuộc tính từ metadata theo `trait_type` (ví dụ: 'Vùng cảm hứng').
 */
export function getAttr(
  meta: NftMetadata | null | undefined,
  traitType: string,
): string | null {
  const attr = meta?.attributes?.find((a) => a.trait_type === traitType)
  if (attr == null) return null
  const val = String(attr.value).trim()
  return val.length > 0 ? val : null
}
