'use strict';

const { formatLot } = require('../api/format');
const { FORBIDDEN_TEXT_RE } = require('../api/fields');

const FORBIDDEN_GLOBAL_RE = new RegExp(FORBIDDEN_TEXT_RE.source, 'g');

/**
 * Thoát các ký tự HTML đặc biệt để ngăn stored XSS trong thuộc tính thẻ meta.
 */
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Làm sạch tên hoặc mô tả NFT và cắt theo số điểm mã Unicode.
 */
function cleanDisplayText(value, maxChars) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(FORBIDDEN_GLOBAL_RE, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  const codePoints = Array.from(cleaned);
  if (codePoints.length > maxChars) {
    return `${codePoints.slice(0, maxChars - 1).join('')}…`;
  }
  return cleaned;
}

/**
 * Tạo đoạn HTML các thẻ <meta> OG/Twitter và link canonical cho Nginx SSI.
 */
function buildOgMeta({ origin, nft, hidden }) {
  let title;
  let description;
  let image;
  let alt;

  if (!nft) {
    title = 'Atalier — Phòng tranh NFT';
    description =
      'Phòng tranh NFT chạy trên mạng thử nghiệm Ethereum Sepolia. Đồ án môn học, không dùng tiền thật.';
    image = 'default';
    alt = 'Atalier';
  } else {
    const lot = formatLot(nft.tokenId);
    if (hidden) {
      title = `${lot} — Atalier`;
      description = 'Nội dung NFT này đang bị ẩn trên Atalier.';
      image = 'default';
      alt = 'Atalier';
    } else {
      const name = cleanDisplayText(nft.name, 100);
      const desc = cleanDisplayText(nft.description, 200);
      const fallbackDesc = `${lot} trên Atalier, phòng tranh NFT thử nghiệm trên mạng Ethereum Sepolia.`;
      image = `item/${nft.tokenId}`;
      if (name !== null) {
        title = `${name} · ${lot} — Atalier`;
        description = desc ?? fallbackDesc;
        alt = `${name} (${lot})`;
      } else {
        title = `${lot} — Atalier`;
        description = fallbackDesc;
        alt = lot;
      }
    }
  }

  const safeOrigin = escapeHtml(origin);
  const lines = [
    '<meta property="og:site_name" content="Atalier">',
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:image" content="${safeOrigin}/og/${escapeHtml(image)}.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${escapeHtml(alt)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
  ];

  if (nft) {
    lines.push(`<meta property="og:url" content="${safeOrigin}/item/${nft.tokenId}">`);
    lines.push(`<link rel="canonical" href="${safeOrigin}/item/${nft.tokenId}">`);
  }

  return `${lines.join('\n')}\n`;
}

module.exports = {
  escapeHtml,
  cleanDisplayText,
  buildOgMeta,
};
