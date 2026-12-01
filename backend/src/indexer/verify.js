'use strict';

// Đối chiếu MongoDB với contract trên chuỗi: `npm run verify`.
// Với từng NFT trong CSDL: so owner với ownerOf(), so listing với listings(nft, tokenId).
// Chỉ ĐỌC từ chuỗi. Dùng để chứng minh trong báo cáo rằng dữ liệu API khớp với Sepolia.

let config;
try {
  config = require('../config');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { Contract } = require('ethers');
const { connectDb, COLLECTIONS } = require('../db');
const { createProvider } = require('../chain/provider');
const { MY_NFT_ABI, MARKETPLACE_ABI } = require('../chain/abi');

async function main() {
  const { client, db } = await connectDb({ url: config.mongoUrl, dbName: config.mongoDb, mode: config.mode });
  const provider = createProvider(config);
  const nft = new Contract(config.myNftAddress, MY_NFT_ABI, provider);
  const market = new Contract(config.marketAddress, MARKETPLACE_ABI, provider);

  try {
    const state = await db.collection(COLLECTIONS.syncState).findOne({ _id: 'main' });
    if (state?.lastBlock == null) throw new Error('CSDL chưa đồng bộ lần nào, chạy npm run sync trước');
    // Đọc trạng thái chuỗi TẠI block đã đồng bộ, để giao dịch mới sau đó không bị tính là lệch.
    const blockTag = state.lastBlock;

    const nfts = await db.collection(COLLECTIONS.nfts)
      .find({ nft: config.myNftAddress }).sort({ tokenId: 1 }).toArray();
    const listings = new Map(
      (await db.collection(COLLECTIONS.listings).find({ nft: config.myNftAddress, active: true }).toArray())
        .map((l) => [l.tokenId, l]),
    );

    const mismatches = [];
    for (const n of nfts) {
      const chainOwner = (await nft.ownerOf(n.tokenId, { blockTag })).toLowerCase();
      const [seller, price] = await market.listings(config.myNftAddress, n.tokenId, { blockTag });
      const chainListing = price > 0n ? `${seller.toLowerCase()}@${price}` : 'không niêm yết';
      const l = listings.get(n.tokenId);
      const dbListing = l ? `${l.seller}@${l.priceWei}` : 'không niêm yết';
      if (chainOwner !== n.owner) mismatches.push(`#${n.tokenId} owner: CSDL ${n.owner}, chuỗi ${chainOwner}`);
      if (chainListing !== dbListing) mismatches.push(`#${n.tokenId} listing: CSDL ${dbListing}, chuỗi ${chainListing}`);
    }

    console.log(`Đối chiếu ${nfts.length} NFT tại block ${blockTag}: ${mismatches.length === 0 ? 'khớp hoàn toàn' : `${mismatches.length} chỗ lệch`}`);
    for (const m of mismatches) console.log(`  - ${m}`);
    if (mismatches.length > 0) process.exitCode = 2;
  } finally {
    provider.destroy();
    await client.close();
  }
}

main().catch((err) => {
  console.error(`Đối chiếu thất bại: ${err.shortMessage || err.message}`);
  process.exit(1);
});
