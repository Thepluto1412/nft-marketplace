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
//
// ---------------------------------------------------------------------------
// Phần 3: tài khoản
// ---------------------------------------------------------------------------
//
// users          { kind: 'password'|'wallet', username?, address?, passwordHash?,
//                  twoFactor?, adminLock?, createdAt, lastLoginAt, consent: { terms: 1, privacy: 1, at } }
//   Trường không dùng bỏ hẳn (không ghi null) để chỉ số partial hoạt động.
//   adminLock { at, reason, by }: quản trị viên khóa tài khoản; có trường này thì không đăng nhập được và mọi phiên bị bỏ qua.
// sessions       { _id: <sha256 hex của token>, userId, createdAt, expiresAt }
//   Không lưu IP hay user agent (tối thiểu hóa dữ liệu).
// siwe_nonces    { _id: nonce, address (chữ thường), message, expiresAt }
// login_attempts { _id: 'u:<tên>' | 'ip:<ip>', fails, firstAt, expiresAt, lockedUntil? }
// login_tickets  { _id: <sha256 hex của ticket>, userId, createdAt, expiresAt, attempts }
// captcha_used   { _id: <id của bài>, expiresAt }
//
// ---------------------------------------------------------------------------
// Phần 4: hỗ trợ và kiểm duyệt
// ---------------------------------------------------------------------------
//
// tickets     { userId, category, subject, status, createdAt, updatedAt,
//               messages: [{ from: 'user'|'staff', body, at, staffUserId? }] }
//   staffUserId chỉ có ở tin của quản trị viên.
// reports     { userId, nft, tokenId, reason, details?, status, createdAt,
//               resolvedAt?, resolvedBy?, note? }
//   Trường không dùng thì bỏ hẳn, không ghi null.
// hidden_nfts { nft, tokenId, reason, hiddenAt, hiddenBy }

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
  users: 'users',
  sessions: 'sessions',
  siweNonces: 'siwe_nonces',
  loginAttempts: 'login_attempts',
  loginTickets: 'login_tickets',
  captchaUsed: 'captcha_used',
  tickets: 'tickets',
  reports: 'reports',
  hiddenNfts: 'hidden_nfts',
  kycDocuments: 'kyc_documents',
  emailTokens: 'email_tokens',
  oauthStates: 'oauth_states',
  oauthPending: 'oauth_pending',
  fiatOrders: 'fiat_orders',
  paymentWebhooks: 'payment_webhooks',
  vndItems: 'vnd_items',
  vndOrders: 'vnd_orders',
});

const LOG_TTL_SECONDS = 30 * 24 * 3600;
const ALERT_TTL_SECONDS = 90 * 24 * 3600;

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
      { key: { ts: 1 }, name: 'ttl_ts', expireAfterSeconds: ALERT_TTL_SECONDS },
    ]),
    c(COLLECTIONS.blockedIps).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.users).createIndexes([
      {
        key: { username: 1 },
        name: 'uniq_username',
        unique: true,
        partialFilterExpression: { username: { $type: 'string' } },
      },
      {
        key: { address: 1 },
        name: 'uniq_address',
        unique: true,
        partialFilterExpression: { address: { $type: 'string' } },
      },
      {
        key: { email: 1 },
        name: 'uniq_verified_email',
        unique: true,
        partialFilterExpression: { emailVerified: true },
      },
      {
        key: { 'oauth.google.sub': 1 },
        name: 'uniq_oauth_google',
        unique: true,
        partialFilterExpression: { 'oauth.google.sub': { $type: 'string' } },
      },
      {
        key: { 'oauth.github.sub': 1 },
        name: 'uniq_oauth_github',
        unique: true,
        partialFilterExpression: { 'oauth.github.sub': { $type: 'string' } },
      },
    ]),
    c(COLLECTIONS.sessions).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
      { key: { userId: 1 }, name: 'user' },
    ]),
    c(COLLECTIONS.siweNonces).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.loginAttempts).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.loginTickets).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.captchaUsed).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.tickets).createIndexes([
      { key: { userId: 1, updatedAt: -1 }, name: 'user_updated' },
      { key: { status: 1, updatedAt: -1 }, name: 'status_updated' },
      { key: { updatedAt: -1 }, name: 'updated_desc' },
    ]),
    c(COLLECTIONS.reports).createIndexes([
      { key: { userId: 1, createdAt: -1 }, name: 'user_created' },
      { key: { status: 1, createdAt: -1 }, name: 'status_created' },
      { key: { createdAt: -1 }, name: 'created_desc' },
      { key: { nft: 1, tokenId: 1, status: 1 }, name: 'token_status' },
      {
        key: { userId: 1, nft: 1, tokenId: 1 },
        name: 'uniq_open_report',
        unique: true,
        partialFilterExpression: { status: 'open' },
      },
    ]),
    c(COLLECTIONS.hiddenNfts).createIndexes([
      { key: { nft: 1, tokenId: 1 }, name: 'uniq_token', unique: true },
      { key: { hiddenAt: -1 }, name: 'hidden_desc' },
    ]),
    c(COLLECTIONS.kycDocuments).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.emailTokens).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
      { key: { userId: 1, purpose: 1 }, name: 'user_purpose' },
    ]),
    c(COLLECTIONS.oauthStates).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
      { key: { userId: 1 }, name: 'user' },
    ]),
    c(COLLECTIONS.oauthPending).createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl_expires', expireAfterSeconds: 0 },
    ]),
    c(COLLECTIONS.fiatOrders).createIndexes([
      { key: { userId: 1, createdAt: -1 }, name: 'user_created' },
      { key: { status: 1, createdAt: -1 }, name: 'status_created' },
      { key: { nft: 1, tokenId: 1, status: 1 }, name: 'token_status' },
      {
        key: { nft: 1, tokenId: 1 },
        name: 'uniq_active_fiat_lock',
        unique: true,
        partialFilterExpression: { settlementLock: true },
      },
    ]),
    c(COLLECTIONS.paymentWebhooks).createIndexes([
      { key: { receivedAt: 1 }, name: 'ttl_received', expireAfterSeconds: ALERT_TTL_SECONDS },
    ]),
    c(COLLECTIONS.vndItems).createIndexes([
      { key: { sortOrder: 1 }, name: 'sort_order' },
    ]),
    c(COLLECTIONS.vndOrders).createIndexes([
      { key: { userId: 1, createdAt: -1 }, name: 'user_created' },
      { key: { itemId: 1, status: 1 }, name: 'item_status' },
      {
        key: { provider: 1, paypalOrderId: 1 },
        name: 'provider_paypal_order',
        partialFilterExpression: { paypalOrderId: { $type: 'string' } },
      },
    ]),
  ]);
}

module.exports = { COLLECTIONS, ensureIndexes };
