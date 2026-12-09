'use strict';

// Phân loại NFT theo nội dung từ metadata on-chain (dùng chung quy tắc với frontend).

const { COLLECTIONS } = require('../db');

const CATEGORIES = [
  { id: 'nghe-thuat-sinh', label: 'Nghệ thuật sinh tự động' },
  { id: 'nghe-thuat-so', label: 'Nghệ thuật số' },
  { id: 'game', label: 'Vật phẩm game' },
  { id: 'am-nhac', label: 'Âm nhạc' },
  { id: 've-su-kien', label: 'Vé sự kiện, thẻ thành viên' },
  { id: 'suu-tam', label: 'Sưu tầm, ảnh đại diện' },
  { id: 'dat-ao', label: 'Đất ảo' },
  { id: 'khac', label: 'Khác' },
];

const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

// Bảng tra cứu nhanh theo id hoặc nhãn viết thường
const LOOKUP = new Map();
for (const c of CATEGORIES) {
  LOOKUP.set(c.id.toLowerCase(), c.id);
  LOOKUP.set(c.label.toLowerCase(), c.id);
}

/**
 * Suy ra id danh mục từ object metadata JSON (hoặc null).
 */
function categoryFromMetadata(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.attributes)) {
    return 'khac';
  }

  // 1. Có thuộc tính Danh mục: khớp theo nhãn hoặc id (trim, không phân biệt hoa thường)
  const catAttr = json.attributes.find((a) => a && a.trait_type === 'Danh mục');
  if (catAttr !== undefined) {
    const raw = String(catAttr.value ?? '').trim().toLowerCase();
    return LOOKUP.get(raw) ?? 'khac';
  }

  // 2. NFT cũ thuộc bộ sưu tập Địa hình
  const colAttr = json.attributes.find((a) => a && a.trait_type === 'Bộ sưu tập');
  if (colAttr !== undefined && String(colAttr.value ?? '').trim() === 'Địa hình') {
    return 'nghe-thuat-sinh';
  }

  // 3. Mặc định
  return 'khac';
}

/**
 * Điền trường category cho các bản ghi NFT cũ chưa có trường này.
 */
async function backfillCategories(db) {
  const { parseMetadata } = require('./metadata');
  const nfts = db.collection(COLLECTIONS.nfts);
  const cursor = nfts.find(
    { category: { $exists: false } },
    { projection: { _id: 1, tokenUri: 1 } },
  );

  let updated = 0;
  for await (const doc of cursor) {
    const { category } = parseMetadata(doc.tokenUri);
    await nfts.updateOne({ _id: doc._id }, { $set: { category } });
    updated += 1;
  }
  return updated;
}

module.exports = { CATEGORIES, CATEGORY_IDS, categoryFromMetadata, backfillCategories };
