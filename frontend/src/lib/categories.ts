import {
  Sparkles,
  Palette,
  Gamepad2,
  Music,
  Ticket,
  Gem,
  Map as MapIcon,
  Package,
  type LucideIcon,
} from 'lucide-react'
import type { NftMetadata } from '../data/types'

export type CategoryId =
  | 'nghe-thuat-sinh'
  | 'nghe-thuat-so'
  | 'game'
  | 'am-nhac'
  | 've-su-kien'
  | 'suu-tam'
  | 'dat-ao'
  | 'khac'

export interface CategoryInfo {
  id: CategoryId
  label: string
  description: string
  icon: LucideIcon
}

export const CATEGORIES: CategoryInfo[] = [
  {
    id: 'nghe-thuat-sinh',
    label: 'Nghệ thuật sinh tự động',
    description: 'Tranh do thuật toán vẽ từ một hạt giống.',
    icon: Sparkles,
  },
  {
    id: 'nghe-thuat-so',
    label: 'Nghệ thuật số',
    description: 'Tranh vẽ, minh họa và ảnh số.',
    icon: Palette,
  },
  {
    id: 'game',
    label: 'Vật phẩm game',
    description: 'Vũ khí, trang bị, thú cưỡi dùng trong trò chơi.',
    icon: Gamepad2,
  },
  {
    id: 'am-nhac',
    label: 'Âm nhạc',
    description: 'Bài hát, album, bìa đĩa.',
    icon: Music,
  },
  {
    id: 've-su-kien',
    label: 'Vé sự kiện, thẻ thành viên',
    description: 'Vé vào cửa, thẻ hội viên, quyền tham gia.',
    icon: Ticket,
  },
  {
    id: 'suu-tam',
    label: 'Sưu tầm, ảnh đại diện',
    description: 'Thẻ sưu tầm và ảnh đại diện.',
    icon: Gem,
  },
  {
    id: 'dat-ao',
    label: 'Đất ảo',
    description: 'Mảnh đất trong thế giới ảo.',
    icon: MapIcon,
  },
  {
    id: 'khac',
    label: 'Khác',
    description: 'Chưa phân loại hoặc dùng metadata bên ngoài.',
    icon: Package,
  },
]

const CATEGORY_BY_ID = new Map<CategoryId, CategoryInfo>()
const LOOKUP = new Map<string, CategoryId>()

for (const c of CATEGORIES) {
  CATEGORY_BY_ID.set(c.id, c)
  LOOKUP.set(c.id.toLowerCase(), c.id)
  LOOKUP.set(c.label.toLowerCase(), c.id)
}

/**
 * Suy ra danh mục từ metadata theo đúng quy tắc dùng chung với backend.
 */
export function categoryOf(meta: NftMetadata | null | undefined): CategoryId {
  if (!meta || !Array.isArray(meta.attributes)) return 'khac'

  const catAttr = meta.attributes.find((a) => a && a.trait_type === 'Danh mục')
  if (catAttr !== undefined) {
    const raw = String(catAttr.value ?? '').trim().toLowerCase()
    return LOOKUP.get(raw) ?? 'khac'
  }

  const colAttr = meta.attributes.find((a) => a && a.trait_type === 'Bộ sưu tập')
  if (colAttr !== undefined && String(colAttr.value ?? '').trim() === 'Địa hình') {
    return 'nghe-thuat-sinh'
  }

  return 'khac'
}

export function categoryInfo(id: CategoryId): CategoryInfo {
  return CATEGORY_BY_ID.get(id) ?? CATEGORIES[CATEGORIES.length - 1]
}

export function parseCategoryParam(raw: string | null): CategoryId | null {
  if (!raw) return null
  const trimmed = raw.trim() as CategoryId
  return CATEGORY_BY_ID.has(trimmed) ? trimmed : null
}
