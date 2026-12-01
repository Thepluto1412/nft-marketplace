'use strict';

// Đồng bộ một lần tới block mới nhất rồi thoát: `npm run sync`.
// Dùng khi demo, khi kiểm tra dữ liệu, hoặc khi tắt indexer chạy nền (INDEXER_ENABLED=false).

let config;
try {
  config = require('../config');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { openDb } = require('../db');
const { createProvider } = require('../chain/provider');
const { createIndexer } = require('./indexer');

async function main() {
  const db = openDb({ dbPath: config.dbPath, mode: config.mode });
  const provider = createProvider(config);
  const indexer = createIndexer({ db, provider, config, confirmations: config.confirmations });

  const started = Date.now();
  try {
    const r = await indexer.syncOnce();
    const count = (sql) => db.prepare(sql).get().n;
    console.log(`Đồng bộ xong block ${r.fromBlock} → ${r.toBlock} (đầu chuỗi ${r.head}) trong ${((Date.now() - started) / 1000).toFixed(1)} giây`);
    console.log(`  Event mới: ${r.newEvents}`);
    console.log(`  Tổng event: ${count('SELECT COUNT(*) AS n FROM events')}`);
    console.log(`  NFT: ${count('SELECT COUNT(*) AS n FROM nfts')}`);
    console.log(`  Listing đang tồn tại: ${count('SELECT COUNT(*) AS n FROM listings')}`);
    console.log(`  Trong đó listing cũ (người bán không còn giữ NFT): ${count(`
      SELECT COUNT(*) AS n FROM listings l
      JOIN nfts n ON n.nft_address = l.nft_address AND n.token_id = l.token_id
      WHERE n.owner <> l.seller`)}`);
  } finally {
    db.close();
    provider.destroy();
  }
}

main().catch((err) => {
  console.error(`Đồng bộ thất bại: ${err.shortMessage || err.message}`);
  process.exit(1);
});
