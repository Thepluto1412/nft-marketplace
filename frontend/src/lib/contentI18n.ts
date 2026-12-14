import { translateFor, type I18nKey, type Lang } from '../i18n'
import { CATEGORIES, categoryLabel } from './categories'
import type { GameItemType, GameRarity, MusicGenre, TicketTier } from './templateArt'

/*
 * Bản dịch tiếng Anh cho nội dung NFT và Cửa hàng VND: mô tả, vùng cảm hứng, thuộc tính, phụ đề.
 * Dữ liệu trên chuỗi và trong cơ sở dữ liệu giữ nguyên tiếng Việt; chỉ phần hiển thị đổi khi chọn English.
 * Tên tác phẩm (name, Mô-típ) và tên do người dùng tự đặt là tên riêng nên không dịch.
 * Khóa là nguyên văn tiếng Việt: câu người dùng tự viết, hoặc câu đã bị sửa sau này, sẽ hiện nguyên văn.
 * Phần khóa tiếng Việt được sinh từ art/dia-hinh/metadata và backend/src/payments/catalog.js, đừng gõ tay.
 */

/** Mô tả 35 tác phẩm bộ sưu tập Địa hình. */
const NFT_DESCRIPTION_EN: Readonly<Record<string, string>> = {
  'Tháp đá vôi vách dựng đứng đứng rời nhau, lớp xa nhạt dần vào sương; mặt nước kẻ bằng những nét cobalt đứt quãng.':
    'Sheer-walled limestone towers stand apart, the farther rows fading into mist; the water is drawn in broken cobalt strokes.',
  'Đường đồng mức lượn sóng xếp tầng như thửa ruộng mùa nước đổ; một thửa giữ lại màu trời.':
    'Wavy contour lines stack in tiers like rice terraces in the flooding season; one terrace holds the color of the sky.',
  'Ba tầng đế bậc thang và thân tháp tám cạnh, đứng trước một vầng mặt trời cobalt.':
    'Three stepped base tiers and an octagonal tower stand before a cobalt sun.',
  'Gian chùa vuông mái cong đặt trên một cột đá duy nhất giữa hồ.':
    'A square pagoda hall with a curved roof, set on a single stone pillar in the middle of a pond.',
  'Lá sen tròn phủ kín mặt đầm; giữa đám lá, một nụ sen vươn lên.':
    'Round lotus leaves cover the pond; among them, a single lotus bud rises.',
  'Lưới ô ruộng muối và những đống muối nhọn; chỉ một ô còn đọng nước.':
    'A grid of salt pans and pointed salt mounds; only one pan still holds water.',
  'Chòi nhỏ bên mép nước, hai cần tre cong kéo tấm lưới vó hạ sát mặt phá.':
    'A small hut at the water\'s edge; two bent bamboo poles lower a lift net close to the lagoon\'s surface.',
  'Mưa xiên đứt nét phủ lên dãy mái phố tối; một ô cửa vẫn sáng.':
    'Slanting, broken lines of rain fall over a row of dark rooftops; one window is still lit.',
  'Thân tràm mảnh đứng dày trên mặt nước, bóng in xuống thành những nét đứt.':
    'Slender cajuput trunks stand close together in the water, their reflections broken into dashes.',
  'Những luống chè chạy vòng ôm trọn một quả đồi tròn dưới mặt trời nhỏ.':
    'Rows of tea bushes wrap all the way around a round hill beneath a small sun.',
  'Các lớp cồn cát nối nhau dưới bầu trời cobalt, mỗi sống cát là một nét mực sắc.':
    'Layers of dunes roll on under a cobalt sky, each ridge a sharp stroke of ink.',
  'Hai thanh ray hội tụ giữa hai dãy nhà sát nhau; ở cuối đường, ngọn đèn tàu.':
    'Two rails converge between rows of tightly packed houses; at the end of the line, a train\'s headlight.',
  'Một dòng sông chia thành chín nhánh cong mềm, toả ra chín cửa biển — Cửu Long, chín con rồng.':
    'A river splits into nine gently curving branches that fan out to nine river mouths — Cửu Long, the nine dragons.',
  'Các dải hoa văn răng cưa dệt chồng lên nhau; một dải nhuộm màu cobalt.':
    'Bands of zigzag patterns are woven one above another; one band is dyed cobalt.',
  'Hai chùm pháo hoa nở trên nền trời đêm, bên dưới là bóng Tháp Rùa.':
    'Two bursts of fireworks bloom in the night sky above the silhouette of Turtle Tower.',
  'Một cánh diều quả trám bay cao trên cánh đồng, đuôi diều lượn theo gió.':
    'A diamond-shaped kite flies high above the fields, its tail swaying in the wind.',
  'Nửa vầng mặt trời nhô khỏi chân trời, sóng biển kẻ thành những vạch ngang.':
    'Half of the sun rises above the horizon; the waves are drawn as horizontal lines.',
  'Miệng hang mở lên trời, một cột sáng rọi xuống nền hang và bóng một cây nhỏ.':
    'The mouth of a cave opens to the sky; a shaft of light falls on the cave floor beside the silhouette of a small tree.',
  'Mặt trống đồng nhìn thẳng: ngôi sao nhiều cánh ở tâm, các vành đồng tâm và đàn chim bay quanh vòng ngoài.':
    'A bronze drum face seen head-on: a many-pointed star at the center, concentric rings, and a flock of birds flying around the outer band.',
  'Đàn cò trắng bay chéo lên trời xanh, phía dưới là dải đất tối của cánh đồng.':
    'A flock of white egrets flies diagonally up into the blue sky above a dark strip of fields.',
  'Miệng giếng nhìn từ trên xuống: hai vòng gạch xếp nan quạt bao quanh lòng nước.':
    'A well seen from above: two rings of bricks laid in a fan pattern encircle the water.',
  'Lưới song cửa gỗ phủ kín khung tranh; qua một ô cửa, ánh sáng bên ngoài lọt vào.':
    'A lattice of wooden window bars fills the frame; through one opening, light from outside slips in.',
  'Những bậc đá leo chéo lên nền trời tối, trên đỉnh là mái chùa nhỏ.':
    'Stone steps climb diagonally against a dark sky, with a small pagoda roof at the top.',
  'Lớp ngói vảy cá so le phủ kín khung tranh; đúng một viên ngói đổi màu.':
    'Staggered fish-scale roof tiles fill the frame; exactly one tile is a different color.',
  'Một cành đào khô uốn chéo khung tranh, hoa điểm xuyết trên các đầu nhánh.':
    'A bare peach branch bends diagonally across the frame, blossoms dotting the tips of its twigs.',
  'Ghe xuồng xếp thành nhiều hàng trên sông, cây bẹo dựng đứng treo hàng để rao bán.':
    'Boats crowd the river in rows, with tall poles hung with goods to show what is for sale.',
  'Mái nhà rông hình lưỡi rìu vươn cao gần chạm mép khung, đặt trên hàng cột sàn.':
    'The axe-blade roof of a rông communal house soars almost to the edge of the frame, raised on a row of stilts.',
  'Chín chiếc bánh chưng buộc lạt xếp thành lưới; một chiếc đã bóc lá để lộ nhân.':
    'Nine bánh chưng tied with bamboo strings are arranged in a grid; one has been unwrapped to show its filling.',
  'Biển đêm, hàng đèn thuyền câu mực sáng trên đường chân trời, bóng đèn đổ dọc xuống mặt nước.':
    'The sea at night: a line of squid-fishing boat lights glows on the horizon, their reflections running down the water.',
  'Bảy chiếc đèn lồng treo ở những độ dài khác nhau trên một sợi dây võng; một chiếc được thắp.':
    'Seven lanterns hang at different lengths from a sagging string; one of them is lit.',
  'Trăng tròn trên nền trời mực, vệt sáng phản chiếu đứt quãng và hẹp dần trên mặt sông.':
    'A full moon against an ink-dark sky; its reflection breaks up and narrows across the river.',
  'Nan nón toả ra từ một đỉnh, các vòng nón cắt ngang và một dải quai màu cobalt.':
    'The ribs of a conical hat radiate from its tip, crossed by the hat\'s rings and a cobalt chin strap.',
  'Dãy mặt tiền nhà ống cao thấp nối nhau; trong cả dãy phố chỉ một ô cửa còn sáng đèn.':
    'A row of tube-house facades of different heights; in the whole street, only one window is still lit.',
  'Những chiếc thúng tròn đan nan nằm rải rác trên mặt nước lặng, nhìn từ trên cao.':
    'Round woven basket boats are scattered across still water, seen from above.',
  'Giàn cọc tre chéo hình chữ X đỡ một mặt cầu võng nhẹ qua con rạch xanh.':
    'X-shaped crossed bamboo posts hold up a gently sagging bridge deck over a green canal.',
}

/** Vùng cảm hứng có phần chữ cần dịch; các địa danh khác giữ nguyên. */
const REGION_EN: Readonly<Record<string, string>> = {
  'Đồng bằng sông Cửu Long': 'Mekong Delta',
  'Đồng bằng Bắc Bộ': 'Red River Delta',
  'Đồng quê Bắc Bộ': 'Northern Vietnam countryside',
  'Sông Hương': 'Perfume River',
  'Phá Tam Giang': 'Tam Giang Lagoon',
  'Hồ Gươm': 'Hoàn Kiếm Lake',
  'Làng Chuông': 'Chuông Village',
  'Cồn Phụng': 'Cồn Phụng Islet',
  'Tết Nguyên đán': 'Lunar New Year (Tết)',
}

const TRAIT_TYPE_EN: Readonly<Record<string, string>> = {
  'Danh mục': 'Category',
  'Bộ sưu tập': 'Collection',
  'Mô-típ': 'Motif',
  'Vùng cảm hứng': 'Inspired by',
  'Hạt giống': 'Seed',
  'Định dạng': 'Format',
  'Trò chơi': 'Game',
  'Loại vật phẩm': 'Item type',
  'Độ hiếm': 'Rarity',
  'Sức mạnh': 'Power',
  'Sự kiện': 'Event',
  'Ngày': 'Date',
  'Địa điểm': 'Venue',
  'Hạng vé': 'Ticket tier',
  'Mã vé': 'Ticket code',
  'Nghệ sĩ': 'Artist',
  'Thể loại': 'Genre',
  'Thời lượng': 'Duration',
}

/** Phụ đề và mô tả món hàng Cửa hàng VND. */
const SHOP_TEXT_EN: Readonly<Record<string, string>> = {
  'Quảng Ninh · Bộ sưu tập Địa hình':
    'Quảng Ninh · Địa hình (Terrain) collection',
  'Ấn bản sưu tầm số vẽ bằng thuật toán (SVG), cảm hứng tháp đá vôi vươn giữa sương sớm và mặt nước kẻ nét lam. Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.':
    'A digital collector\'s edition drawn by algorithm (SVG), inspired by limestone towers rising through the morning mist above water drawn in blue lines. After payment you receive an ownership code and can view the artwork in your Atalier account. This is not an NFT on a blockchain.',
  'Hà Nội · Bộ sưu tập Địa hình':
    'Hà Nội · Địa hình (Terrain) collection',
  'Dãy mặt tiền nhà ống cao thấp nối nhau trong sắc đêm, duy nhất một ô cửa còn sáng đèn. Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.':
    'A row of tube-house facades of different heights in night tones, with only one window still lit. After payment you receive an ownership code and can view the artwork in your Atalier account. This is not an NFT on a blockchain.',
  'Ảnh bìa Lo-fi · Không kèm bản nhạc':
    'Lo-fi cover art · No music included',
  'Ảnh bìa đĩa đơn phong cách Lo-fi tối giản. Chỉ có ảnh bìa: không kèm file nhạc hay quyền phát hành bài hát. Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.':
    'Minimalist lo-fi cover art for a single. Cover image only: no music file and no rights to release the song are included. After payment you receive an ownership code and can view the artwork in your Atalier account. This is not an NFT on a blockchain.',
  'Thẻ minh họa · Trò chơi hư cấu':
    'Illustration card · Fictional game',
  'Thẻ minh họa thanh kiếm độ hiếm Sử thi trong "Biên niên Địa hình", một trò chơi hư cấu. Trò chơi này không có thật, nên mã sở hữu không đổi được thành vật phẩm trong trò chơi nào. Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.':
    'An illustration card of an Epic-rarity sword from "Biên niên Địa hình", a fictional game. The game does not exist, so the ownership code cannot be redeemed for an item in any game. After payment you receive an ownership code and can view the artwork in your Atalier account. This is not an NFT on a blockchain.',
  'Hạng VIP · Hà Nội · 20/12/2026':
    'VIP tier · Hà Nội · 20/12/2026',
  'Vé tham quan sự kiện giới thiệu đồ án và triển lãm tranh sinh thuật toán Địa hình. Kèm mã check-in duy nhất cấp riêng cho từng đơn.':
    'Admission ticket to the project showcase and the Địa hình generative art exhibition. Comes with a unique check-in code issued for each order.',
  'Đông Sơn · Giới hạn 10 bản':
    'Đông Sơn · Limited to 10 copies',
  'Ấn bản giới hạn mô phỏng họa tiết mặt trống đồng Đông Sơn với ngôi sao nhiều cánh và vành chim lạc đồng tâm. Chỉ bán 10 bản. Sau khi thanh toán, bạn nhận một mã sở hữu và xem tác phẩm trong tài khoản Atalier. Đây không phải NFT trên blockchain.':
    'A limited edition recreating the pattern of a Đông Sơn bronze drum face, with a many-pointed star and concentric rings of Lạc birds. Only 10 copies are sold. After payment you receive an ownership code and can view the artwork in your Atalier account. This is not an NFT on a blockchain.',
}

const SHOP_NAME_EN: Readonly<Record<string, string>> = {
  'Vé triển lãm Địa hình 2026': 'Địa hình 2026 exhibition ticket',
}

/** Phần đuôi loại ấn bản trong tên món hàng; phần tên tác phẩm phía trước giữ nguyên. */
const SHOP_NAME_SUFFIX_EN: ReadonlyArray<readonly [string, string]> = [
  [' — Ấn bản số', ' — Digital edition'],
  [' — Bìa đĩa số', ' — Digital cover art'],
  [' — Thẻ minh họa', ' — Illustration card'],
  [' — Ấn bản sưu tầm', ' — Collector\'s edition'],
]

export const GAME_ITEM_TYPE_KEYS: Record<GameItemType, I18nKey> = {
  'Vũ khí': 'nft.gameTypeWeapon',
  'Giáp': 'nft.gameTypeArmor',
  'Thú cưỡi': 'nft.gameTypeMount',
  'Bùa hộ mệnh': 'nft.gameTypeAmulet',
  'Tài nguyên': 'nft.gameTypeResource',
}

export const GAME_RARITY_KEYS: Record<GameRarity, I18nKey> = {
  Thường: 'nft.gameRarityCommon',
  Hiếm: 'nft.gameRarityRare',
  'Sử thi': 'nft.gameRarityEpic',
  'Huyền thoại': 'nft.gameRarityLegendary',
}

export const TICKET_TIER_KEYS: Record<TicketTier, I18nKey> = {
  'Phổ thông': 'nft.ticketTierStandard',
  VIP: 'nft.ticketTierVip',
  'Thành viên': 'nft.ticketTierMember',
}

export const MUSIC_GENRE_KEYS: Record<MusicGenre, I18nKey> = {
  Pop: 'nft.musicGenrePop',
  Rock: 'nft.musicGenreRock',
  'Lo-fi': 'nft.musicGenreLofi',
  'Dân gian': 'nft.musicGenreFolk',
  'Điện tử': 'nft.musicGenreElectronic',
}

/** Nhãn tiếng Anh của một lựa chọn mẫu (so không phân biệt hoa thường), hoặc null nếu không biết. */
function optionLabelEn(keys: Readonly<Record<string, I18nKey>>, value: string): string | null {
  const wanted = value.trim().toLowerCase()
  for (const [vi, key] of Object.entries(keys)) {
    if (vi.toLowerCase() === wanted) return translateFor('en', key)
  }
  return null
}

function withArticle(word: string): string {
  return (/^[aeiou]/i.test(word) ? 'An ' : 'A ') + word
}

// Câu mô tả mặc định do các mẫu đúc NFT tự viết (xem GenerativeArt.tsx và templateArt.ts).
const TERRAIN_DEFAULT_RE = /^Biến thể "(.+)" của bộ sưu tập Địa hình, sinh bằng thuật toán với hạt giống (\d+)\.$/
const GAME_DEFAULT_RE = /^Vật phẩm (.+?) độ hiếm (.+?) trong trò chơi (.+), sức mạnh (\d+)\/100\.$/
const TICKET_DEFAULT_RE = /^Vé (.+?) sự kiện (.+) ngày (.+?) tại (.+)\.$/
const MUSIC_DEFAULT_RE = /^Bìa bài hát (.+) của (.+), thể loại (.+), dài (.+)\.$/

function templateDescriptionEn(text: string): string | null {
  let m = TERRAIN_DEFAULT_RE.exec(text)
  if (m) {
    return `A "${m[1]}" variation from the Địa hình (Terrain) collection, generated by algorithm from seed ${m[2]}.`
  }
  m = GAME_DEFAULT_RE.exec(text)
  if (m) {
    const type = optionLabelEn(GAME_ITEM_TYPE_KEYS, m[1])
    const rarity = optionLabelEn(GAME_RARITY_KEYS, m[2])
    if (!type || !rarity) return null
    return `${withArticle(rarity.toLowerCase())} ${type.toLowerCase()} from the game ${m[3]}, power ${m[4]}/100.`
  }
  m = TICKET_DEFAULT_RE.exec(text)
  if (m) {
    const tier = optionLabelEn(TICKET_TIER_KEYS, m[1])
    if (!tier) return null
    return `${tier} ticket for ${m[2]} on ${m[3]} at ${m[4]}.`
  }
  m = MUSIC_DEFAULT_RE.exec(text)
  if (m) {
    const genre = optionLabelEn(MUSIC_GENRE_KEYS, m[3])
    if (!genre) return null
    return `Cover art for the song ${m[1]} by ${m[2]}; genre: ${genre}; length: ${m[4]}.`
  }
  return null
}

/** Mô tả NFT theo ngôn ngữ đang chọn. Câu không có trong bản dịch được giữ nguyên văn. */
export function localizeNftDescription(text: string, lang: Lang): string {
  if (lang !== 'en') return text
  const key = text.trim()
  return NFT_DESCRIPTION_EN[key] ?? templateDescriptionEn(key) ?? text
}

/** Vùng cảm hứng: dịch phần chữ mô tả (ví dụ Đồng bằng sông Cửu Long), giữ nguyên tên địa danh. */
export function localizeRegion(text: string, lang: Lang): string
export function localizeRegion(text: string | null | undefined, lang: Lang): string | null
export function localizeRegion(text: string | null | undefined, lang: Lang): string | null {
  if (text == null) return null
  if (lang !== 'en') return text
  return REGION_EN[text.trim()] ?? text
}

/** Tên thuộc tính (trait_type). Thuộc tính người dùng tự thêm được giữ nguyên. */
export function localizeTraitType(traitType: string, lang: Lang): string {
  if (lang !== 'en') return traitType
  return TRAIT_TYPE_EN[traitType.trim()] ?? traitType
}

/** Giá trị thuộc tính. Tên tác phẩm (Mô-típ), tên riêng và số giữ nguyên. */
export function localizeTraitValue(traitType: string, value: string | number, lang: Lang): string {
  const text = String(value)
  if (lang !== 'en' || typeof value === 'number') return text
  const v = text.trim()
  switch (traitType.trim()) {
    case 'Danh mục': {
      // Cùng quy tắc với categoryOf: nhận cả mã danh mục lẫn nhãn tiếng Việt, không phân biệt hoa thường.
      const wanted = v.toLowerCase()
      const cat = CATEGORIES.find((c) => c.id.toLowerCase() === wanted || c.label.toLowerCase() === wanted)
      return cat ? categoryLabel(cat.id, 'en') : text
    }
    case 'Bộ sưu tập':
      return v === 'Địa hình' ? 'Địa hình (Terrain)' : text
    case 'Vùng cảm hứng':
      return localizeRegion(text, lang)
    case 'Định dạng':
      return v === 'SVG nhúng on-chain' ? 'On-chain embedded SVG' : text
    case 'Loại vật phẩm':
      return optionLabelEn(GAME_ITEM_TYPE_KEYS, v) ?? text
    case 'Độ hiếm':
      return optionLabelEn(GAME_RARITY_KEYS, v) ?? text
    case 'Hạng vé':
      return optionLabelEn(TICKET_TIER_KEYS, v) ?? text
    case 'Thể loại':
      return optionLabelEn(MUSIC_GENRE_KEYS, v) ?? text
    default:
      return text
  }
}

/** Phụ đề hoặc mô tả món hàng Cửa hàng VND (khớp nguyên văn). */
export function localizeShopText(text: string, lang: Lang): string {
  if (lang !== 'en') return text
  return SHOP_TEXT_EN[text.trim()] ?? text
}

/** Tên món hàng: giữ tên tác phẩm, dịch phần loại ấn bản phía sau. */
export function localizeShopItemName(name: string, lang: Lang): string {
  if (lang !== 'en') return name
  const key = name.trim()
  if (SHOP_NAME_EN[key]) return SHOP_NAME_EN[key]
  for (const [vi, en] of SHOP_NAME_SUFFIX_EN) {
    if (key.endsWith(vi)) return key.slice(0, key.length - vi.length) + en
  }
  return name
}
