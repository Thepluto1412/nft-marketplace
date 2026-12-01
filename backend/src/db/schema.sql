-- Lược đồ CSDL của backend (SQLite, chạy bằng node:sqlite).
-- Chạy lại nhiều lần không sao: mọi lệnh đều dùng IF NOT EXISTS.
--
-- Quy ước:
--   * Địa chỉ ví và hợp đồng lưu chữ thường (lowercase) để so sánh bằng "=".
--   * Giá lưu 2 cột: price_wei (TEXT, chính xác tuyệt đối) và price_gwei
--     (INTEGER, để lọc và sắp xếp; 1 ETH = 1e9 gwei, vừa với số nguyên 64 bit).
--   * Thời gian lưu dạng chuỗi ISO 8601 (UTC).

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Phần 1: dữ liệu đồng bộ từ blockchain (indexer ghi, API chỉ đọc)
-- ---------------------------------------------------------------------------

-- Một dòng duy nhất (id = 1): block cuối cùng đã xử lý xong.
-- last_block_hash dùng để phát hiện chuỗi bị thay đổi (reorg nông, hoặc đổi mạng).
CREATE TABLE IF NOT EXISTS sync_state (
  id               INTEGER PRIMARY KEY CHECK (id = 1),
  chain_id         INTEGER NOT NULL,
  last_block       INTEGER NOT NULL,
  last_block_hash  TEXT,
  updated_at       TEXT NOT NULL
);

-- Nhật ký sự kiện thô. UNIQUE(tx_hash, log_index) giúp chạy lại không bị trùng
-- (INSERT OR IGNORE). Mọi bảng khác có thể dựng lại từ bảng này.
-- event_name lấy đúng tên trong contract:
--   MyNFT:       NFTMinted, Transfer (ERC-721)
--   Marketplace: ItemListed, ListingCancelled, ItemSold,
--                FeeUpdated, ProceedsWithdrawn, FeesWithdrawn, Paused, Unpaused
CREATE TABLE IF NOT EXISTS events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  block_number  INTEGER NOT NULL,
  block_time    TEXT,
  tx_hash       TEXT NOT NULL,
  log_index     INTEGER NOT NULL,
  contract      TEXT NOT NULL,
  event_name    TEXT NOT NULL,
  nft_address   TEXT,
  token_id      INTEGER,
  from_address  TEXT,      -- Transfer.from, ItemListed/ListingCancelled.seller, ItemSold.seller
  to_address    TEXT,      -- Transfer.to, NFTMinted.to, ItemSold.buyer
  price_wei     TEXT,      -- ItemListed.price, ItemSold.price
  price_gwei    INTEGER,
  args_json     TEXT NOT NULL,  -- toàn bộ tham số của event, để đối chiếu
  UNIQUE (tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS idx_events_block  ON events (block_number DESC, log_index DESC);
CREATE INDEX IF NOT EXISTS idx_events_token  ON events (nft_address, token_id);
CREATE INDEX IF NOT EXISTS idx_events_name   ON events (event_name);

-- Trạng thái hiện tại của từng NFT. owner cập nhật theo event Transfer
-- (bao gồm mint, bán qua sàn và chuyển trực tiếp ngoài sàn).
CREATE TABLE IF NOT EXISTS nfts (
  nft_address    TEXT NOT NULL,
  token_id       INTEGER NOT NULL,
  owner          TEXT NOT NULL,
  token_uri      TEXT,
  name           TEXT,      -- tách từ metadata (data URI JSON), dùng cho tìm kiếm
  description    TEXT,
  minted_block   INTEGER,
  minted_tx      TEXT,
  updated_block  INTEGER NOT NULL,
  PRIMARY KEY (nft_address, token_id)
);
CREATE INDEX IF NOT EXISTS idx_nfts_owner ON nfts (owner);
CREATE INDEX IF NOT EXISTS idx_nfts_name  ON nfts (name);

-- Listing đang tồn tại trong contract (mapping listings[nft][tokenId]).
-- ItemListed ghi đè dòng cũ (contract cho phép chủ mới niêm yết đè listing cũ);
-- ListingCancelled và ItemSold xóa dòng.
-- Listing "cũ" (stale) KHÔNG lưu thành cột: API tính lúc truy vấn bằng
-- listings.seller <> nfts.owner, nên luôn khớp với owner mới nhất.
CREATE TABLE IF NOT EXISTS listings (
  nft_address   TEXT NOT NULL,
  token_id      INTEGER NOT NULL,
  seller        TEXT NOT NULL,
  price_wei     TEXT NOT NULL,
  price_gwei    INTEGER NOT NULL,
  listed_block  INTEGER NOT NULL,
  listed_tx     TEXT NOT NULL,
  PRIMARY KEY (nft_address, token_id)
);
CREATE INDEX IF NOT EXISTS idx_listings_price  ON listings (price_gwei);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings (seller);

-- Giá trị đọc trực tiếp từ contract sau mỗi lần đồng bộ (1 lần gọi RPC mỗi
-- vòng, không phải mỗi request): fee_bps, accumulated_fees_wei, paused.
CREATE TABLE IF NOT EXISTS chain_state (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Phần 2: lớp phát hiện và chặn tấn công (middleware ghi)
-- ---------------------------------------------------------------------------

-- Một dòng cho mỗi request. Không lưu body, header Authorization hay khóa.
CREATE TABLE IF NOT EXISTS request_logs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL,
  ip           TEXT NOT NULL,
  method       TEXT NOT NULL,
  path         TEXT NOT NULL,
  query        TEXT,
  status       INTEGER,
  duration_ms  INTEGER,
  user_agent   TEXT,
  rule_sid     INTEGER    -- sid của luật bị kích hoạt, nếu có
);
CREATE INDEX IF NOT EXISTS idx_logs_ip_ts ON request_logs (ip, ts);
CREATE INDEX IF NOT EXISTS idx_logs_ts    ON request_logs (ts);

-- Cảnh báo do luật phát hiện sinh ra.
-- type: sqli | xss | path_scan | rate_limit | brute_force | ...
-- action: 'alert' (chế độ IDS) hoặc 'block' (chế độ IPS).
CREATE TABLE IF NOT EXISTS alerts (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ts        TEXT NOT NULL,
  ip        TEXT NOT NULL,
  type      TEXT NOT NULL,
  sid       INTEGER,
  message   TEXT NOT NULL,
  evidence  TEXT,          -- đoạn request khớp luật, cắt ngắn tối đa 500 ký tự
  mode      TEXT NOT NULL CHECK (mode IN ('IDS', 'IPS')),
  action    TEXT NOT NULL CHECK (action IN ('alert', 'block'))
);
CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts (ts DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_ip ON alerts (ip);

-- IP bị chặn. expires_at NULL = chặn vĩnh viễn cho đến khi quản trị bỏ chặn.
CREATE TABLE IF NOT EXISTS blocked_ips (
  ip          TEXT PRIMARY KEY,
  reason      TEXT NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('auto', 'manual')),
  created_at  TEXT NOT NULL,
  expires_at  TEXT
);

-- Cấu hình thay đổi lúc chạy, ví dụ mode = IDS | IPS.
-- Lần chạy đầu, db/index.js chèn mode lấy từ biến MODE trong .env
-- (INSERT OR IGNORE); sau đó giá trị do trang quản trị đổi sẽ được giữ.
CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
