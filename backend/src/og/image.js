'use strict';

const MAX_TOKEN_URI_CHARS = 1048576;
const MAX_IMAGE_BYTES = 262144;
const MAX_IMAGE_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4;

/**
 * Tách chuỗi SVG nhúng từ tokenURI dạng data:application/json -> data:image/svg+xml.
 * Không bao giờ ném lỗi; trả null nếu không hợp lệ hoặc vượt giới hạn kích thước.
 */
function extractEmbeddedSvg(tokenUri) {
  if (typeof tokenUri !== 'string' || tokenUri.length > MAX_TOKEN_URI_CHARS) {
    return null;
  }

  const metaMatch = /^data:application\/json(;[^,]*)?,([\s\S]*)$/i.exec(tokenUri);
  if (!metaMatch) return null;

  try {
    const metaBase64 = /;base64/i.test(metaMatch[1] || '');
    const metaText = metaBase64
      ? Buffer.from(metaMatch[2], 'base64').toString('utf8')
      : decodeURIComponent(metaMatch[2]);
    const json = JSON.parse(metaText);
    if (!json || typeof json !== 'object' || typeof json.image !== 'string') {
      return null;
    }

    const imgMatch = /^data:image\/svg\+xml(;[^,]*)?,([\s\S]*)$/i.exec(json.image);
    if (!imgMatch) return null;

    const imgBase64 = /;base64/i.test(imgMatch[1] || '');
    const payload = imgMatch[2];
    let buf;
    if (imgBase64) {
      if (payload.length > MAX_IMAGE_BASE64_CHARS) {
        return null;
      }
      buf = Buffer.from(payload, 'base64');
    } else {
      buf = Buffer.from(decodeURIComponent(payload), 'utf8');
    }

    if (buf.length > MAX_IMAGE_BYTES) {
      return null;
    }
    return buf.toString('utf8');
  } catch {
    return null;
  }
}

module.exports = {
  extractEmbeddedSvg,
  MAX_TOKEN_URI_CHARS,
  MAX_IMAGE_BYTES,
};
