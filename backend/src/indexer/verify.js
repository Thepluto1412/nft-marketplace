'use strict';

// Đối chiếu CSDL với contract trên chuỗi: `npm run verify`.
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
const { openDb } = require('../db');
const { createProvider } = require('../chain/provider');
const { MY_NFT_ABI, MARKETPLACE_ABI } = require('../chain/abi');

async function main() {
  const db = openDb({ dbPath: config.dbPath, mode: config.mode });
  const provider = createProvider(config);
  const nft = new Contract(config.myNftAddress, MY_NFT_ABI, provider);
  const market = new Contract(config.marketAddress, MARKETPLACE_ABI, provider);

  const state = db.prepare('SELECT last_block FROM sync_state WHERE id = 1').get();
  if (!state) throw new Error('CSDL chưa đồng bộ lần nào, chạy npm run sync trước');
  // Đọc trạng thái chuỗi TẠI block đã đồng bộ, để giao dịch mới sau đó không bị tính là lệch.
  const blockTag = state.last_block;

  const rows = db.prepare(`
    SELECT n.token_id, n.owner, l.seller, l.price_wei
    FROM nfts n LEFT JOIN listings l ON l.nft_address = n.nft_address AND l.token_id = n.token_id
    WHERE n.nft_address = ? ORDER BY n.token_id`).all(config.myNftAddress);

  const mismatches = [];
  for (const r of rows) {
    const chainOwner = (await nft.ownerOf(r.token_id, { blockTag })).toLowerCase();
    const [seller, price] = await market.listings(config.myNftAddress, r.token_id, { blockTag });
    const chainListing = price > 0n ? `${seller.toLowerCase()}@${price}` : 'không niêm yết';
    const dbListing = r.seller ? `${r.seller}@${r.price_wei}` : 'không niêm yết';
    if (chainOwner !== r.owner) mismatches.push(`#${r.token_id} owner: CSDL ${r.owner}, chuỗi ${chainOwner}`);
    if (chainListing !== dbListing) mismatches.push(`#${r.token_id} listing: CSDL ${dbListing}, chuỗi ${chainListing}`);
  }

  console.log(`Đối chiếu ${rows.length} NFT tại block ${blockTag}: ${mismatches.length === 0 ? 'khớp hoàn toàn' : `${mismatches.length} chỗ lệch`}`);
  for (const m of mismatches) console.log(`  - ${m}`);

  db.close();
  provider.destroy();
  if (mismatches.length > 0) process.exit(2);
}

main().catch((err) => {
  console.error(`Đối chiếu thất bại: ${err.shortMessage || err.message}`);
  process.exit(1);
});
