'use strict';

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;

/**
 * Tạo SVG cho thẻ chia sẻ mặc định của Atelier.
 */
function defaultCardSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#101318"/><rect x="314" y="29" width="572" height="572" fill="none" stroke="#272E36" stroke-width="2"/><polygon points="600,204 700,315 600,426 500,315" fill="#6E8BFF"/></svg>';
}

/**
 * Tạo SVG cho thẻ chia sẻ của một NFT bằng cách nhúng SVG gốc dạng base64.
 */
function itemCardSvg(svgText) {
  const b64 = Buffer.from(svgText, 'utf8').toString('base64');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#101318"/><rect x="314" y="29" width="572" height="572" fill="none" stroke="#272E36" stroke-width="2"/><image x="330" y="45" width="540" height="540" preserveAspectRatio="xMidYMid meet" href="data:image/svg+xml;base64,${b64}"/></svg>`;
}

module.exports = {
  CARD_WIDTH,
  CARD_HEIGHT,
  defaultCardSvg,
  itemCardSvg,
};
