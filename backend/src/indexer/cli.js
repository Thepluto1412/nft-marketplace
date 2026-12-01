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

const { connectDb, COLLECTIONS } = require('../db');
const { createProvider } = require('../chain/provider');
const { createIndexer } = require('./indexer');

async function main() {
  const { client, db } = await connectDb({ url: config.mongoUrl, dbName: config.mongoDb, mode: config.mode });
  const provider = createProvider(config);
  const indexer = createIndexer({ db, provider, config, confirmations: config.confirmations });

  const started = Date.now();
  try {
    const r = await indexer.syncOnce();
    const count = (name, filter = {}) => db.collection(name).countDocuments(filter);

    // Listing cũ: còn hiệu lực trong contract nhưng người bán không còn giữ NFT.
    const [stale] = await db.collection(COLLECTIONS.listings).aggregate([
      { $match: { active: true } },
      { $lookup: { from: COLLECTIONS.nfts, localField: 'tokenId', foreignField: 'tokenId', as: 'n',
        let: { nft: '$nft' }, pipeline: [{ $match: { $expr: { $eq: ['$nft', '$$nft'] } } }] } },
      { $match: { $expr: { $ne: ['$seller', { $arrayElemAt: ['$n.owner', 0] }] } } },
      { $count: 'n' },
    ]).toArray();

    console.log(`Đồng bộ xong block ${r.fromBlock} → ${r.toBlock} (đầu chuỗi ${r.head}) trong ${((Date.now() - started) / 1000).toFixed(1)} giây`);
    console.log(`  MongoDB: database ${config.mongoDb}`);
    console.log(`  Event mới: ${r.newEvents}`);
    console.log(`  Tổng event: ${await count(COLLECTIONS.events)}`);
    console.log(`  NFT: ${await count(COLLECTIONS.nfts)}`);
    console.log(`  Listing đang hiệu lực: ${await count(COLLECTIONS.listings, { active: true })}`);
    console.log(`  Trong đó listing cũ (người bán không còn giữ NFT): ${stale?.n ?? 0}`);
  } finally {
    provider.destroy();
    await client.close();
  }
}

main().catch((err) => {
  console.error(`Đồng bộ thất bại: ${err.shortMessage || err.message}`);
  process.exit(1);
});
