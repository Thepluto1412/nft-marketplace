export const GAME_ITEM_TYPES = [
  'Vũ khí',
  'Giáp',
  'Thú cưỡi',
  'Bùa hộ mệnh',
  'Tài nguyên',
] as const
export type GameItemType = (typeof GAME_ITEM_TYPES)[number]

export const GAME_RARITIES = ['Thường', 'Hiếm', 'Sử thi', 'Huyền thoại'] as const
export type GameRarity = (typeof GAME_RARITIES)[number]

export const TICKET_TIERS = ['Phổ thông', 'VIP', 'Thành viên'] as const
export type TicketTier = (typeof TICKET_TIERS)[number]

export const MUSIC_GENRES = ['Pop', 'Rock', 'Lo-fi', 'Dân gian', 'Điện tử'] as const
export type MusicGenre = (typeof MUSIC_GENRES)[number]

export interface TemplateAttribute {
  trait_type: string
  value: string | number
}

export interface TemplateMetadata {
  name: string
  description: string
  image: string
  attributes: TemplateAttribute[]
}

export interface GameItemInput {
  name: string
  game?: string
  type: GameItemType
  rarity: GameRarity
  power: number
  seed: number
  description?: string
}

export interface EventTicketInput {
  eventName: string
  date: string
  venue: string
  tier: TicketTier
  ticketCode: string
  description?: string
}

export interface MusicCoverInput {
  title: string
  artist: string
  genre: MusicGenre
  duration: string
  seed: number
  description?: string
}

/** Thoát các ký tự đặc biệt XML trước khi nhúng chuỗi người dùng vào SVG. */
export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Cắt chuỗi theo số ký tự tối đa, thêm dấu … nếu bị cắt. */
function clipText(raw: string, maxChars: number): string {
  const chars = [...raw.trim()]
  if (chars.length <= maxChars) return chars.join('')
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('')}…`
}

function clampText(raw: string, maxChars: number): string {
  return [...raw.trim()].slice(0, maxChars).join('')
}

function sanitizeSeed(seed: number): number {
  return Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0
}

function createRng(seed: number): () => number {
  let a = sanitizeSeed(seed) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(str: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${toBase64Utf8(svg)}`
}

function metadataToDataUri(meta: TemplateMetadata): string {
  return `data:application/json;base64,${toBase64Utf8(JSON.stringify(meta))}`
}

// ==========================================
// 4.1 VẬT PHẨM GAME
// ==========================================

const RARITY_COLOR: Record<GameRarity, string> = {
  Thường: '#9aa4b2',
  Hiếm: '#3b82f6',
  'Sử thi': '#a855f7',
  'Huyền thoại': '#f59e0b',
}

const GAME_ACCENTS = ['#38bdf8', '#34d399', '#f472b6', '#fb7185', '#facc15', '#818cf8']

function clampPower(power: number): number {
  if (!Number.isFinite(power)) return 50
  return Math.min(100, Math.max(1, Math.round(power)))
}

function buildGameEmblem(type: GameItemType, seed: number, accent: string, border: string): string {
  const rand = createRng(seed + 17)
  const rot = Math.round((rand() - 0.5) * 24)
  const scale = (0.9 + rand() * 0.18).toFixed(2)
  const cx = 300
  const cy = 190

  let shape = ''
  if (type === 'Vũ khí') {
    shape = `<polygon points="0,-78 24,-18 14,56 0,74 -14,56 -24,-18" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="3"/><line x1="0" y1="-64" x2="0" y2="54" stroke="${border}" stroke-width="2.5"/>`
  } else if (type === 'Giáp') {
    shape = `<path d="M0,-74 L60,-48 V12 C60,48 28,72 0,82 C-28,72 -60,48 -60,12 V-48 Z" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="3"/><polygon points="0,-42 30,-26 30,10 0,46 -30,10 -30,-26" fill="none" stroke="${border}" stroke-width="2"/>`
  } else if (type === 'Thú cưỡi') {
    shape = `<polygon points="0,-72 68,-18 44,64 -44,64 -68,-18" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="3"/><polygon points="0,-42 36,12 0,38 -36,12" fill="${border}" fill-opacity="0.28" stroke="${border}" stroke-width="2"/>`
  } else if (type === 'Bùa hộ mệnh') {
    const pts: string[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const r = i % 2 === 0 ? 74 : 42
      pts.push(`${Math.round(Math.cos(a) * r)},${Math.round(Math.sin(a) * r)}`)
    }
    shape = `<polygon points="${pts.join(' ')}" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="3"/><circle r="22" fill="none" stroke="${border}" stroke-width="2.5"/>`
  } else {
    shape = `<polygon points="0,-76 58,-38 58,38 0,76 -58,38 -58,-38" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="3"/><polygon points="0,-44 32,-18 0,44 -32,-18" fill="${border}" fill-opacity="0.3" stroke="${border}" stroke-width="2"/>`
  }

  return `<circle cx="${cx}" cy="${cy}" r="98" fill="${accent}" fill-opacity="0.08" stroke="${accent}" stroke-opacity="0.4" stroke-width="1.5"/><g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${scale})">${shape}</g>`
}

export function drawGameItemSvg(input: GameItemInput): string {
  const seed = sanitizeSeed(input.seed)
  const rand = createRng(seed)
  const border = RARITY_COLOR[input.rarity]
  const accent = GAME_ACCENTS[Math.floor(rand() * GAME_ACCENTS.length)]
  const power = clampPower(input.power)
  const itemName = escapeXml(clipText(clampText(input.name, 40) || 'Vật phẩm', 24))
  const gameName = clampText(input.game || '', 30) || 'Atelier Quest'
  const subtitle = escapeXml(clipText(`${input.type} · ${gameName}`, 40))
  const rarityLabel = escapeXml(input.rarity)
  const emblem = buildGameEmblem(input.type, seed, accent, border)
  const barW = Math.round((440 * power) / 100)

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" font-family="system-ui, sans-serif">` +
    `<rect width="600" height="600" fill="#0d1117"/>` +
    `<rect x="28" y="28" width="544" height="544" rx="24" fill="#151b24" stroke="${border}" stroke-width="4"/>` +
    `<rect x="42" y="42" width="516" height="516" rx="16" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="1.5"/>` +
    emblem +
    `<rect x="230" y="316" width="140" height="28" rx="14" fill="${border}" fill-opacity="0.16" stroke="${border}" stroke-width="1.5"/>` +
    `<text x="300" y="335" text-anchor="middle" font-size="13" font-weight="700" fill="${border}">${rarityLabel}</text>` +
    `<text x="300" y="388" text-anchor="middle" font-size="28" font-weight="700" fill="#f3f4f6">${itemName}</text>` +
    `<text x="300" y="424" text-anchor="middle" font-size="16" fill="#9ca3af">${subtitle}</text>` +
    `<text x="80" y="478" font-size="14" fill="#9ca3af">Sức mạnh</text>` +
    `<text x="520" y="478" text-anchor="end" font-size="14" font-weight="700" fill="#f3f4f6">${power}/100</text>` +
    `<rect x="80" y="492" width="440" height="14" rx="7" fill="#232b38"/>` +
    `<rect x="80" y="492" width="${barW}" height="14" rx="7" fill="${border}"/>` +
    `</svg>`
  )
}

export function buildGameItemMetadata(input: GameItemInput): TemplateMetadata {
  const seed = sanitizeSeed(input.seed)
  const name = clampText(input.name, 40)
  const game = clampText(input.game || '', 30) || 'Atelier Quest'
  const power = clampPower(input.power)
  const svg = drawGameItemSvg({ ...input, name, game, power, seed })
  const description =
    input.description?.trim() ||
    `Vật phẩm ${input.type.toLowerCase()} độ hiếm ${input.rarity.toLowerCase()} trong trò chơi ${game}, sức mạnh ${power}/100.`

  return {
    name,
    description,
    image: svgToDataUri(svg),
    attributes: [
      { trait_type: 'Danh mục', value: 'Vật phẩm game' },
      { trait_type: 'Trò chơi', value: game },
      { trait_type: 'Loại vật phẩm', value: input.type },
      { trait_type: 'Độ hiếm', value: input.rarity },
      { trait_type: 'Sức mạnh', value: power },
      { trait_type: 'Hạt giống', value: String(seed) },
      { trait_type: 'Định dạng', value: 'SVG nhúng on-chain' },
    ],
  }
}

export function createGameItemMetadataUri(input: GameItemInput): string {
  return metadataToDataUri(buildGameItemMetadata(input))
}

// ==========================================
// 4.2 VÉ SỰ KIỆN
// ==========================================

const TIER_COLOR: Record<TicketTier, string> = {
  'Phổ thông': '#10b981',
  VIP: '#f59e0b',
  'Thành viên': '#8b5cf6',
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function ticketCodeFromSeed(seed: number): string {
  const rand = createRng(seed)
  let p1 = ''
  let p2 = ''
  for (let i = 0; i < 4; i++) {
    p1 += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]
    p2 += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]
  }
  return `AT-${p1}-${p2}`
}

export function formatTicketDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!m) return isoDate.trim() || '—'
  return `${m[3]}/${m[2]}/${m[1]}`
}

function buildTicketPatternPath(code: string): string {
  const rand = createRng(hashString(code || 'AT-0000-0000'))
  let d = ''
  const ox = 452
  const oy = 228
  const cell = 16
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const isCorner = (r === 0 || r === 4) && (c === 0 || c === 4)
      if (isCorner || rand() > 0.44) {
        d += `M${ox + c * cell},${oy + r * cell}h13v13h-13z`
      }
    }
  }
  return d
}

export function drawEventTicketSvg(input: EventTicketInput): string {
  const accent = TIER_COLOR[input.tier]
  const eventTitle = escapeXml(clipText(clampText(input.eventName, 40) || 'Sự kiện', 24))
  const dateText = escapeXml(formatTicketDate(input.date))
  const venueText = escapeXml(clipText(clampText(input.venue, 40) || 'Địa điểm', 28))
  const tierText = escapeXml(input.tier)
  const codeText = escapeXml(clipText(clampText(input.ticketCode, 20) || 'AT-0000-0000', 16))
  const patternPath = buildTicketPatternPath(input.ticketCode)

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" font-family="system-ui, sans-serif">` +
    `<rect width="600" height="600" fill="#0d1117"/>` +
    `<path d="M44,140H556A20,20 0 0 1 576,160V276A24,24 0 0 0 576,324V440A20,20 0 0 1 556,460H44A20,20 0 0 1 24,440V324A24,24 0 0 0 24,276V160A20,20 0 0 1 44,140Z" fill="#171d27" stroke="${accent}" stroke-width="3"/>` +
    `<line x1="416" y1="158" x2="416" y2="442" stroke="#374151" stroke-width="2" stroke-dasharray="8 6"/>` +
    `<rect x="56" y="172" width="118" height="28" rx="14" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="1.5"/>` +
    `<text x="115" y="191" text-anchor="middle" font-size="13" font-weight="700" fill="${accent}">${tierText}</text>` +
    `<text x="56" y="248" font-size="24" font-weight="700" fill="#f3f4f6">${eventTitle}</text>` +
    `<text x="56" y="294" font-size="15" fill="#d1d5db">Ngày: ${dateText}</text>` +
    `<text x="56" y="328" font-size="15" fill="#9ca3af">Tại: ${venueText}</text>` +
    `<text x="56" y="394" font-size="12" fill="#9ca3af">MÃ VÉ</text>` +
    `<text x="56" y="422" font-size="19" font-weight="700" fill="${accent}">${codeText}</text>` +
    `<text x="490" y="196" text-anchor="middle" font-size="12" font-weight="700" fill="#9ca3af">VÉ SỰ KIỆN</text>` +
    `<rect x="442" y="218" width="98" height="98" rx="8" fill="#0f141c" stroke="#2d3646"/>` +
    `<path d="${patternPath}" fill="${accent}"/>` +
    `<text x="490" y="352" text-anchor="middle" font-size="12" fill="#9ca3af">${dateText}</text>` +
    `</svg>`
  )
}

export function buildEventTicketMetadata(input: EventTicketInput): TemplateMetadata {
  const eventName = clampText(input.eventName, 40)
  const dateRaw = input.date.trim()
  const venue = clampText(input.venue, 40)
  const ticketCode = clampText(input.ticketCode, 20).toUpperCase()
  const svg = drawEventTicketSvg({
    ...input,
    eventName,
    date: dateRaw,
    venue,
    ticketCode,
  })
  const dateDisplay = formatTicketDate(dateRaw)
  const description =
    input.description?.trim() ||
    `Vé ${input.tier.toLowerCase()} sự kiện ${eventName} ngày ${dateDisplay} tại ${venue}.`

  return {
    name: eventName,
    description,
    image: svgToDataUri(svg),
    attributes: [
      { trait_type: 'Danh mục', value: 'Vé sự kiện, thẻ thành viên' },
      { trait_type: 'Sự kiện', value: eventName },
      { trait_type: 'Ngày', value: dateRaw },
      { trait_type: 'Địa điểm', value: venue },
      { trait_type: 'Hạng vé', value: input.tier },
      { trait_type: 'Mã vé', value: ticketCode },
      { trait_type: 'Định dạng', value: 'SVG nhúng on-chain' },
    ],
  }
}

export function createEventTicketMetadataUri(input: EventTicketInput): string {
  return metadataToDataUri(buildEventTicketMetadata(input))
}

// ==========================================
// 4.3 BÌA NHẠC
// ==========================================

const GENRE_PALETTES: Record<MusicGenre, [string, string, string][]> = {
  Pop: [
    ['#4c1d95', '#be185d', '#f472b6'],
    ['#312e81', '#7c3aed', '#38bdf8'],
  ],
  Rock: [
    ['#450a0a', '#991b1b', '#f59e0b'],
    ['#1f2937', '#7f1d1d', '#ef4444'],
  ],
  'Lo-fi': [
    ['#1e293b', '#3f6212', '#a3e635'],
    ['#27272a', '#78350f', '#fbbf24'],
  ],
  'Dân gian': [
    ['#431407', '#9a3412', '#f59e0b'],
    ['#064e3b', '#854d0e', '#fcd34d'],
  ],
  'Điện tử': [
    ['#0f172a', '#0e7490', '#22d3ee'],
    ['#1e1b4b', '#4338ca', '#818cf8'],
  ],
}

export function isValidDuration(raw: string): boolean {
  return /^\d{1,3}:[0-5]\d$/.test(raw.trim())
}

export function drawMusicCoverSvg(input: MusicCoverInput): string {
  const seed = sanitizeSeed(input.seed)
  const rand = createRng(seed)
  const palettes = GENRE_PALETTES[input.genre]
  const [c1, c2, accent] = palettes[Math.floor(rand() * palettes.length)]

  const title = escapeXml(clipText(clampText(input.title, 40) || 'Bài hát', 24))
  const artist = escapeXml(clipText(clampText(input.artist, 30) || 'Nghệ sĩ', 28))
  const metaTag = escapeXml(`${input.genre} · ${input.duration.trim() || '0:00'}`)

  let wavePath = ''
  for (let i = 0; i < 32; i++) {
    const h = 10 + Math.round(rand() * 44)
    const x = 48 + i * 16
    wavePath += `M${x},${374 - h}v${h * 2}`
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" font-family="system-ui, sans-serif">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>` +
    `<rect width="600" height="600" fill="url(#g)"/>` +
    `<circle cx="436" cy="164" r="176" fill="#0d1117" stroke="#2c3444" stroke-width="2"/>` +
    `<circle cx="436" cy="164" r="142" fill="none" stroke="#242b38" stroke-width="1.5"/>` +
    `<circle cx="436" cy="164" r="110" fill="none" stroke="#242b38" stroke-width="1.5"/>` +
    `<circle cx="436" cy="164" r="78" fill="none" stroke="#242b38" stroke-width="1.5"/>` +
    `<circle cx="436" cy="164" r="50" fill="${accent}"/>` +
    `<circle cx="436" cy="164" r="11" fill="#0d1117"/>` +
    `<rect y="310" width="600" height="290" fill="#0a0d12" fill-opacity="0.55"/>` +
    `<path d="${wavePath}" stroke="#f3f4f6" stroke-width="6" stroke-linecap="round" opacity="0.9"/>` +
    `<rect x="44" y="42" width="150" height="28" rx="14" fill="#0a0d12" fill-opacity="0.55"/>` +
    `<text x="119" y="61" text-anchor="middle" font-size="13" font-weight="600" fill="#f3f4f6">${metaTag}</text>` +
    `<text x="44" y="502" font-size="30" font-weight="700" fill="#ffffff">${title}</text>` +
    `<text x="44" y="542" font-size="18" fill="#d1d5db">${artist}</text>` +
    `</svg>`
  )
}

export function buildMusicCoverMetadata(input: MusicCoverInput): TemplateMetadata {
  const seed = sanitizeSeed(input.seed)
  const title = clampText(input.title, 40)
  const artist = clampText(input.artist, 30)
  const duration = input.duration.trim()
  const svg = drawMusicCoverSvg({ ...input, title, artist, duration, seed })
  const description =
    input.description?.trim() ||
    `Bìa bài hát ${title} của ${artist}, thể loại ${input.genre}, dài ${duration}.`

  return {
    name: title,
    description,
    image: svgToDataUri(svg),
    attributes: [
      { trait_type: 'Danh mục', value: 'Âm nhạc' },
      { trait_type: 'Nghệ sĩ', value: artist },
      { trait_type: 'Thể loại', value: input.genre },
      { trait_type: 'Thời lượng', value: duration },
      { trait_type: 'Hạt giống', value: String(seed) },
      { trait_type: 'Định dạng', value: 'SVG nhúng on-chain' },
    ],
  }
}

export function createMusicCoverMetadataUri(input: MusicCoverInput): string {
  return metadataToDataUri(buildMusicCoverMetadata(input))
}
