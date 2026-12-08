'use strict';

// Thiết kế dữ liệu trên MongoDB.
//
// Quy ước chung:
//   * Địa chỉ ví và hợp đồng lưu chữ thường để so sánh bằng "=".
//   * Giá lưu 2 trường: priceWei (chuỗi, chính xác tuyệt đối) và priceGwei (số, để lọc
//     và sắp xếp; 1 ETH = 1e9 gwei, nằm trong giới hạn số nguyên an toàn của JavaScript).
//   * pos = blockNumber * 1e6 + logIndex: vị trí của event trên chuỗi, tăng dần.
//     Mọi cập nhật nfts/listings chỉ ghi khi pos mới LỚN HƠN pos đang lưu. Nhờ vậy quét
//     lại một đoạn block, hoặc dừng giữa chừng rồi chạy lại, không làm dữ liệu sai, mà
//     KHÔNG cần transaction (MongoDB chạy đơn lẻ không hỗ trợ transaction).
//
// ---------------------------------------------------------------------------
// Phần 1: dữ liệu đồng bộ từ blockchain (indexer ghi, API chỉ đọc)
// ---------------------------------------------------------------------------
//
// sync_state  { _id: 'main', chainId, scope, lastBlock, lastBlockHash, updatedAt }
//   Block cuối đã xử lý xong. scope = chainId:nft:market:startBlock, đổi thì quét lại.
//
// events      { blockNumber, blockTime, txHash, logIndex, pos, contract, event,
//               nft, tokenId, from, to, priceWei, priceGwei, args }
//   Nhật ký sự kiện thô; unique (txHash, logIndex). event lấy đúng tên trong contract:
//   NFTMinted, Transfer, ItemListed, ListingCancelled, ItemSold, FeeUpdated,
//   ProceedsWithdrawn, FeesWithdrawn, Paused, Unpaused.
//
// nfts        { nft, tokenId, owner, ownerPos, tokenUri, name, description,
//               mintedBlock, mintedTx, updatedBlock }
//   Trạng thái hiện tại của từng NFT; owner theo event Transfer (gồm cả chuyển ngoài sàn).
//
// listings    { nft, tokenId, active, seller, priceWei, priceGwei, listedBlock, listedTx, pos }
//   Một document cho mỗi (nft, tokenId). Hủy hoặc bán thì active = false (giữ lại làm
//   "bia mộ" mang pos, để event cũ quét lại không làm listing sống lại).
//   Listing cũ (stale) tính lúc truy vấn: seller khác owner hiện tại.
//
// chain_state { _id: 'market', feeBps, accumulatedFeesWei, paused, owner, updatedAt }
//   Đọc thẳng từ contract sau mỗi vòng có event mới.
//
// ---------------------------------------------------------------------------
// Phần 2: lớp phát hiện và chặn tấn công (middleware ghi, làm ở bước sau)
// ---------------------------------------------------------------------------
//
// request_logs { ts, ip, method, path, query, status, durationMs, userAgent, ruleSid }
//   TTL 30 ngày: MongoDB tự xóa log cũ.
// alerts       { ts, ip, type, sid, message, evidence, mode, action }
// blocked_ips  { _id: ip, reason, source: 'auto'|'manual', createdAt, expiresAt }
//   TTL theo expiresAt: chặn tạm thời tự hết hạn; expiresAt không có = chặn vĩnh viễn.
// settings     { _id: 'mode', value: 'IDS'|'IPS' }

const COLLECTIONS = Object.freeze({
  syncState: 'sync_state',
  events: 'events',
  nfts: 'nfts',
  listings: 'listings',
  chainState: 'chain_state',
  requestLogs: 'request_logs',
  alerts: 'alerts',
  blockedIps: 'blocked_ips',
  settings: 'settings',
});

const LOG_TTL_SECONDS = 30 * 24 * 3600;

async function ensureIndexes(db) {
  const c = (name) => db.collection(name);
  await Promise.all([
    c(COLLECTIONS.events).createIndexes([
      { key: { txHash: 1, logIndex: 1 }, name: 'uniq_tx_log', unique: true },
      { key: { pos: -1 }, name: 'pos_desc' },
      { key: { nft: 1, tokenId: 1, pos: -1 }, name: 'token_pos' },
      { key: { event: 1, pos: -1 }, name: 'event_pos' },
    ]),
    c(COLLECTIONS.nfts).createIndexes([
      { key: { nft: 1, tokenId: 1 }, name: 'uniq_token', unique: true },
      { key: { owner: 1 }, name: 'owner' },
      { key: { name: 1 }, name: 'name' },
    ]),
    c(COLLECTIONS.listings).createIndexes([
      { key: { nft: 1, tokenId: 1 }, name: 'uniq_token', unique: true },
      { key: { active: 1, priceGwei: 1 }, name: 'active_price' },
      { key: { seller: 1 }, name: 'seller' },
    ]),
    c(COLLECTIONS.requestLogs).createIndexes([
      { key: { ts: 1 }, name: 'ttl_ts', expireAfterSeconds: LOG_TTL_SECONDS },
      { key: { ip: 1, ts: -1 }, name: 'ip_ts' },
    ]),
    c(COLLECTIONS.alerts).createIndexes([
      { key: { ts: -1 }, name: 'ts_desc' },
      { key: { ip: 1 }, name: 'ip' },
    ]),
    c(COLLECTIONS.blockedIps).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
  ]);
}

module.exports = { COLLECTIONS, ensureIndexes };
