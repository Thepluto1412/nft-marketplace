'use strict';

// Tách name/description từ tokenURI dạng data URI JSON (bộ sưu tập nhúng metadata on-chain).
// URI http(s) hoặc ipfs KHÔNG được tải về: backend không gọi tới địa chỉ do người dùng
// tự đặt (tránh SSRF), nên những NFT đó chỉ có token_uri, không có name.

const { categoryFromMetadata } = require('./categories');

const MAX_NAME = 200;
const MAX_DESC = 2000;

function parseMetadata(uri) {
  if (typeof uri !== 'string') return { name: null, description: null, category: 'khac' };
  const m = /^data:application\/json(;[^,]*)?,([\s\S]*)$/i.exec(uri);
  if (!m) return { name: null, description: null, category: 'khac' };
  try {
    const isBase64 = /;base64/i.test(m[1] || '');
    const text = isBase64 ? Buffer.from(m[2], 'base64').toString('utf8') : decodeURIComponent(m[2]);
    const json = JSON.parse(text);
    return {
      name: typeof json.name === 'string' ? json.name.slice(0, MAX_NAME) : null,
      description: typeof json.description === 'string' ? json.description.slice(0, MAX_DESC) : null,
      category: categoryFromMetadata(json),
    };
  } catch {
    return { name: null, description: null, category: 'khac' };
  }
}

module.exports = { parseMetadata };
