# Hợp đồng REST API của backend

Đây là "điểm nối số 2" trong tài liệu phân công: frontend code theo tài liệu này, backend phải trả đúng như vậy. Muốn đổi thì sửa tài liệu này trước, báo cả nhóm, rồi mới sửa code.

Mọi dữ liệu đọc từ MongoDB do indexer đồng bộ từ Sepolia. API **không** gọi RPC cho từng request, **không** gửi giao dịch, **không** nhận khóa riêng.

## Quy ước chung

- Gốc đường dẫn: `/api`. Đọc dữ liệu bằng `GET`. Các thao tác ghi (đăng nhập, hỗ trợ, báo cáo, kiểm duyệt) dùng `POST` hoặc `DELETE` và phải qua kiểm tra `Origin` (xem "Chống CSRF"). Riêng `POST /api/csp-report` do trình duyệt tự gửi nên không qua kiểm tra này (xem "Báo cáo vi phạm CSP").
- Ngoài `/api`, backend còn phục vụ vài đường dẫn công khai cho máy tìm kiếm và mạng xã hội: `/robots.txt`, `/sitemap.xml`, `/og/...` (xem "Đường dẫn công khai ngoài `/api`").
- Phản hồi là JSON, mã hóa UTF-8.
- **Số lớn** (giá, phí, khối lượng, đơn vị wei) luôn là **chuỗi số nguyên thập phân**, ví dụ `"500000000000000"`. Frontend chuyển bằng `BigInt(...)`. Không dùng số thực cho tiền.
- Địa chỉ ví và hợp đồng trả về dạng **chữ thường**. Địa chỉ gửi lên chấp nhận chữ hoa hoặc thường.
- `tokenId`, số block, `logIndex` là số nguyên JSON.
- `timestamp` là giây Unix (số nguyên), có thể `null` nếu chưa biết.
- `lot` = `"Lot " + (tokenId + 1)` đệm 3 chữ số. Ví dụ token 3 → `"Lot 004"`.
- Bộ sưu tập: API chỉ trả NFT của hợp đồng MyNFT trong cấu hình (`MYNFT_ADDRESS`).

### Lỗi

Mọi lỗi có cùng dạng:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Tham số không hợp lệ", "details": [ { "field": "limit", "message": "phải là số nguyên từ 1 đến 100" } ] } }
```

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Tham số sai kiểu, ngoài khoảng, không được phép, hoặc bị lặp |
| 400 | `BAD_REQUEST` | Body JSON hỏng |
| 400 | `CONSENT_REQUIRED` | Chưa đồng ý Điều khoản và Chính sách dữ liệu |
| 400 | `CAPTCHA_REQUIRED` | Cần lời giải bài toán chống máy |
| 400 | `CAPTCHA_INVALID` | Lời giải sai, hết hạn hoặc đã dùng |
| 400 | `TWOFA_NO_PENDING` | Chưa gọi `POST /api/me/2fa/setup`, hoặc khóa vừa tạo đã quá 10 phút |
| 400 | `TWOFA_NOT_ENABLED` | Tài khoản chưa bật 2FA |
| 400 | `WALLET_ACCOUNT_REQUIRED` | Gọi `POST /api/me/2fa/disable/challenge` bằng tài khoản mật khẩu |
| 400 | `CANNOT_MODIFY_ADMIN` | Không thể khóa hoặc xóa tài khoản quản trị viên |
| 400 | `KYC_WALLET_ONLY` | Gọi `/api/me/kyc*` bằng tài khoản mật khẩu (chỉ hỗ trợ tài khoản ví) |
| 400 | `KYC_IMAGE_INVALID` | Ảnh KYC không phải JPEG hợp lệ hoặc nhỏ hơn 1 KB |
| 400 | `KYC_UNDERAGE` | Người gửi hồ sơ KYC chưa đủ 18 tuổi (tính theo UTC+7) |
| 400 | `KYC_DOCUMENT_REQUIRED` | Chưa tải ảnh nháp KYC hoặc ảnh nháp đã hết hạn 30 phút |
| 401 | `UNAUTHENTICATED` | Chưa đăng nhập hoặc phiên hết hạn |
| 401 | `INVALID_CREDENTIALS` | Sai tên đăng nhập hoặc mật khẩu |
| 401 | `SIWE_INVALID` | Chữ ký ví hoặc nonce không hợp lệ |
| 401 | `SIGNATURE_INVALID` | Chữ ký xác nhận tắt 2FA sai ví, sai tin nhắn, đã dùng hoặc quá 5 phút |
| 401 | `TWOFA_TICKET_EXPIRED` | Vé đăng nhập bước 2 không tồn tại, đã dùng hoặc quá 5 phút |
| 401 | `TWOFA_INVALID` | Mã 6 số hoặc mã khôi phục sai |
| 403 | `CSRF_REJECTED` | Header `Origin` thiếu hoặc khác `PUBLIC_ORIGIN` |
| 403 | `FORBIDDEN` | Đã đăng nhập nhưng không có quyền |
| 403 | `ACCOUNT_LOCKED` | Tài khoản đã bị quản trị viên khóa |
| 403 | `WAF_BLOCKED` | Chế độ IPS: yêu cầu chứa mẫu tấn công (xem "Tường lửa ứng dụng") |
| 403 | `IP_BLOCKED` | IP đang bị chặn; chặn có thời hạn thì kèm `Retry-After` (giây) |
| 404 | `NOT_FOUND` | Đường dẫn không tồn tại |
| 404 | `IP_NOT_BLOCKED` | Bỏ chặn một IP không có trong danh sách chặn |
| 404 | `NFT_NOT_FOUND` | `tokenId` chưa được mint |
| 404 | `FEATURE_DISABLED` | Tính năng bị tắt bằng biến `DISABLED_FEATURES` |
| 404 | `TICKET_NOT_FOUND` | Yêu cầu hỗ trợ không tồn tại hoặc không thuộc tài khoản này |
| 404 | `REPORT_NOT_FOUND` | Báo cáo không tồn tại |
| 404 | `NFT_NOT_HIDDEN` | NFT không bị ẩn |
| 404 | `USER_NOT_FOUND` | Không tìm thấy tài khoản |
| 404 | `KYC_DOCUMENT_NOT_FOUND` | Không có ảnh giấy tờ cho hồ sơ KYC này (hoặc không ở trạng thái `pending`) |
| 409 | `USERNAME_TAKEN` | Tên đăng nhập đã có người dùng |
| 409 | `TOO_MANY_OPEN_TICKETS` | Tài khoản đã có 5 yêu cầu hỗ trợ chưa đóng |
| 409 | `TICKET_CLOSED` | Yêu cầu hỗ trợ đã đóng |
| 409 | `TICKET_FULL` | Yêu cầu hỗ trợ đã đủ 50 tin nhắn |
| 409 | `ALREADY_REPORTED` | Tài khoản này đã có báo cáo đang chờ xử lý cho NFT đó |
| 409 | `ALREADY_HIDDEN` | NFT đã bị ẩn |
| 409 | `REPORT_CLOSED` | Báo cáo đã được xử lý |
| 409 | `TWOFA_ALREADY_ENABLED` | Tài khoản đã bật 2FA |
| 409 | `ALREADY_LOCKED` | Tài khoản này đang bị khóa |
| 409 | `NOT_LOCKED` | Tài khoản này không bị khóa |
| 409 | `KYC_PENDING` | Hồ sơ KYC đang chờ duyệt; cần rút hồ sơ trước nếu muốn gửi lại |
| 409 | `KYC_ALREADY_VERIFIED` | Ví này đã được xác minh KYC |
| 409 | `KYC_NOT_PENDING` | Hồ sơ KYC không ở trạng thái chờ duyệt (`pending`) |
| 409 | `KYC_NOT_REVIEWABLE` | Hồ sơ KYC không ở trạng thái `pending` hoặc `approved` để từ chối/thu hồi |
| 409 | `KYC_UNDERAGE` | Hồ sơ KYC không chứng minh được người gửi đủ 18 tuổi khi duyệt |
| 413 | `PAYLOAD_TOO_LARGE` | Body JSON quá 10 KB, hoặc ảnh KYC quá 900 KB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Ảnh KYC gửi lên không có `Content-Type: image/jpeg` |
| 429 | `RATE_LIMITED` | Vượt hạn mức của một nhóm endpoint (xem "Giới hạn tốc độ") |
| 429 | `TOO_MANY_STREAMS` | Mở quá nhiều luồng `GET /api/stream` cùng lúc |
| 429 | `LOGIN_LOCKED` | Tên đăng nhập đang bị khóa tạm vì sai mật khẩu nhiều lần |
| 429 | `TWOFA_LOCKED` | Sai mã 2FA 5 lần trong 15 phút; kèm `Retry-After` |
| 500 | `INTERNAL` | Lỗi máy chủ (không kèm chi tiết) |
| 503 | `DB_UNAVAILABLE` | Mất kết nối MongoDB |
| 503 | `BUSY` | Máy chủ đang quá tải phần băm mật khẩu |

### Header chung

Mọi phản hồi của `/api` (kể cả lỗi) do backend gắn, Nginx không thêm header nào cho `/api`:

- `X-Robots-Tag: noindex, nofollow` và `Cache-Control: no-cache` (trình duyệt được lưu nhưng phải hỏi lại máy chủ trước khi dùng).
- Header bảo mật của thư viện `helmet`, trong đó CSP là `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` vì API chỉ trả JSON. `Strict-Transport-Security` chỉ bật khi biến `HSTS=true` (khi web đã chạy HTTPS).

### Giới hạn tốc độ

Mỗi IP có hạn mức riêng cho từng nhóm endpoint. Phản hồi của endpoint có giới hạn kèm header theo bản nháp IETF `draft-ietf-httpapi-ratelimit-headers-08`, giá trị do thư viện `express-rate-limit` tạo, ví dụ:

- `RateLimit-Policy: "general"; q=120; w=60; pk=:…:`: nhóm `general` cho 120 yêu cầu trong 60 giây.
- `RateLimit: "general"; r=117; t=42`: còn 117 yêu cầu, hạn mức đặt lại sau 42 giây.

Một request thuộc nhiều nhóm (ví dụ `general` và `search`) thì có một giá trị cho mỗi nhóm. Vượt hạn mức: `429`, header `Retry-After` (giây) và:

```json
{ "error": { "code": "RATE_LIMITED", "message": "Bạn gửi quá nhiều yêu cầu. Thử lại sau 42 giây.", "details": [ { "field": "policy", "message": "general" } ] } }
```

Lần đầu một IP vượt hạn mức trong một cửa sổ, backend ghi một bản ghi vào collection `alerts` (`type: "RATE_LIMIT"`, `sid: "RL-<nhóm>"`).

| Nhóm | Hạn mức | Áp dụng cho |
| --- | --- | --- |
| `general` | 120 / 60 giây | Mọi endpoint `/api`, trừ `POST /api/csp-report` |
| `search` | 30 / 60 giây | `GET /api/nfts` có tham số `q` khác rỗng |
| `auth` | 10 / 15 phút | `POST /api/auth/login`, `POST /api/auth/login/2fa`, `POST /api/auth/register`, `POST /api/auth/siwe/verify`. Bốn endpoint `POST /api/me/2fa/*` (`POST /api/me/2fa/setup`, `POST /api/me/2fa/enable`, `POST /api/me/2fa/disable/challenge`, `POST /api/me/2fa/disable`) dùng một bộ đếm `auth` riêng, cũng 10 / 15 phút |
| `write` | 10 / 60 phút | `POST /api/support/tickets`, `POST /api/support/tickets/:id/messages`, `POST /api/reports` |
| `stream` | 10 / 60 giây | Mở kết nối `GET /api/stream` |
| `report` | 30 / 60 giây | `POST /api/csp-report` (báo cáo vi phạm CSP do trình duyệt tự gửi) |
| `seo` | 60 / 60 giây | `/robots.txt`, `/sitemap.xml`, `/og/*`, `/internal/og-meta` (đường dẫn ngoài `/api`) |

### Quy tắc kiểm tra tham số (áp dụng cho mọi endpoint)

1. Chỉ nhận các tham số được liệt kê cho endpoint đó. Tham số lạ → 400, `details` nêu tên tham số.
2. Tên tham số chứa `$`, `.`, `[` hoặc `]` → 400. Đây là dấu hiệu chèn toán tử MongoDB (ví dụ `?owner[$ne]=x`).
3. Mỗi tham số chỉ xuất hiện một lần. Giá trị phải là chuỗi, không phải mảng hay object → 400.
4. Chuỗi rỗng được coi như không truyền tham số.
5. Mỗi lỗi ghi vào `details`; trả **tất cả** lỗi trong một lần.

## Kiểu dữ liệu

### `NftItem`

```json
{
  "tokenId": 3,
  "lot": "Lot 004",
  "owner": "0x07a4475c4d3c7c591fbc9b2decc755f14601d224",
  "tokenURI": "data:application/json;base64,...",
  "name": "Vịnh đá vôi",
  "description": "Tháp đá vôi vách dựng đứng...",
  "category": "nghe-thuat-sinh",
  "listing": {
    "seller": "0x07a4475c4d3c7c591fbc9b2decc755f14601d224",
    "priceWei": "500000000000000",
    "status": "active",
    "listedAtBlock": 12246405,
    "txHash": "0xe55c..."
  },
  "lastSale": { "priceWei": "1000000000000000", "block": 12250000 }
}
```

- `name`, `description`: lấy từ metadata nhúng on-chain; `null` nếu metadata hỏng hoặc không phải data URI. Frontend vẫn tự đọc ảnh từ `tokenURI`.
- `category`: danh mục nội dung, suy ra từ thuộc tính `Danh mục` trong metadata on-chain lúc mint. Một trong `nghe-thuat-sinh` (Nghệ thuật sinh tự động), `nghe-thuat-so` (Nghệ thuật số), `game` (Vật phẩm game), `am-nhac` (Âm nhạc), `ve-su-kien` (Vé sự kiện, thẻ thành viên), `suu-tam` (Sưu tầm, ảnh đại diện), `dat-ao` (Đất ảo), `khac` (Khác).
  - Không có thuộc tính `Danh mục` nhưng có `Bộ sưu tập` = `Địa hình` thì là `nghe-thuat-sinh`.
  - Giá trị lạ, metadata hỏng hoặc `tokenURI` ngoài (ipfs://, https://) là `khac`: máy chủ không tải metadata từ địa chỉ bên ngoài (chống SSRF).
  - NFT bị ẩn trả `null`.
- `listing`: `null` nếu không có listing đang hiệu lực trong contract.
- `listing.status`: theo thứ tự ưu tiên `stale` > `suspended` > `unverified` > `active`. `"stale"` khi NFT đã đổi chủ (listing còn trong contract nhưng không mua được); `"suspended"` khi người bán vẫn là chủ NFT nhưng ví đó đang bị quản trị viên khóa (không mua được qua website); `"unverified"` khi KYC đang bật và người bán chưa được duyệt KYC (không mua được qua website); `"active"` khi hợp lệ và bán được. Khi `DISABLED_FEATURES` chứa `kyc` thì bỏ qua trạng thái `"unverified"`. API **không** trả `"unapproved"` vì không theo dõi quyền approve; frontend tự kiểm khi cần.
- `lastSale`: lần bán gần nhất qua sàn; không có thì bỏ trường này.
- `hidden`: chỉ có khi quản trị viên đã ẩn NFT, dạng `{ "reason": "Ảnh xâm phạm quyền tác giả", "hiddenAt": "2026-12-09T08:00:00.000Z" }`. Khi đó `tokenURI`, `name`, `description` là `null`; chủ sở hữu, `listing` và `lastSale` vẫn trả bình thường. Xem "NFT bị ẩn trong API đọc".

### `ActivityEvent`

```json
{ "type": "sale", "tokenId": 3, "from": "0x…", "to": "0x…", "priceWei": "1000000000000000", "txHash": "0x…", "block": 12250000, "logIndex": 12, "timestamp": 1764600000 }
```

| `type` | Từ event | `from` | `to` | `priceWei` |
| --- | --- | --- | --- | --- |
| `mint` | `Transfer` với `from` = 0x0 | không có | người nhận | không có |
| `list` | `ItemListed` | người bán | không có | giá niêm yết |
| `cancel` | `ListingCancelled` | người bán | không có | không có |
| `sale` | `ItemSold` | người bán | người mua | giá bán |
| `transfer` | `Transfer` ngoài sàn (`from` ≠ 0x0 và giao dịch đó **không** có `ItemSold`) | chủ cũ | chủ mới | không có |

Trường "không có" thì bỏ khỏi JSON. Sắp xếp mới nhất trước (theo block rồi `logIndex` giảm dần).

### `MarketEvent` (sự kiện quản trị của sàn)

```json
{ "name": "FeeUpdated", "blockNumber": 12200000, "txHash": "0x…", "logIndex": 3, "timestamp": 1764000000, "newFeeBps": 1000 }
```

`name` ∈ `FeeUpdated` (kèm `newFeeBps`), `FeesWithdrawn` (kèm `to`, `amountWei`), `Paused` và `Unpaused` (kèm `account`).

## Endpoint

### `GET /api/health`

Đã có. Trạng thái dịch vụ, block đã đồng bộ, chế độ IDS/IPS, trạng thái indexer.

### `GET /api/config`

Cấu hình lúc chạy cho frontend. Đổi biến môi trường của backend rồi khởi động lại backend là có hiệu lực, không phải build lại frontend. Không có tham số.

```json
{
  "chainId": 11155111,
  "network": "sepolia",
  "contracts": {
    "myNft": "0x2062f74f44642ff8c363cccf502472b9b6a64eb2",
    "marketplace": "0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e"
  },
  "startBlock": 12162692,
  "contractsVerified": false,
  "market": { "paused": false, "feeBps": 1000 },
  "protection": { "mode": "IDS" },
  "faucets": [
    { "name": "Google Cloud", "url": "https://cloud.google.com/application/web3/faucet/ethereum/sepolia" },
    { "name": "Alchemy", "url": "https://www.alchemy.com/faucets/ethereum-sepolia" }
  ],
  "features": { "liveEvents": true, "walletLogin": true, "passwordLogin": true, "support": true, "reports": true, "kyc": true },
  "publicOrigin": "http://192.0.2.10:8080",
  "syncedToBlock": 12253671
}
```

- `network`: `"sepolia"` khi `chainId` là 11155111, ngược lại `"unknown"`.
- `contractsVerified`: lấy từ biến `CONTRACTS_VERIFIED`. Chỉ đặt `true` khi hai hợp đồng đã được xác minh thật trên Etherscan.
- `market`: đọc từ `chain_state`; chưa đồng bộ lần nào thì `{ "paused": null, "feeBps": null }`.
- `protection.mode`: chế độ IDS/IPS đang lưu trong `settings`.
- `features`: tính năng đã có trong code **và** không nằm trong biến `DISABLED_FEATURES` (danh sách cách nhau bằng dấu phẩy). Tính năng chưa làm luôn là `false`. Đặt `DISABLED_FEATURES=kyc` để tắt toàn bộ xác minh KYC (`features.kyc: false`, các endpoint KYC trả 404 `FEATURE_DISABLED`, không chặn giao dịch và không có trạng thái `unverified`).
- `syncedToBlock`: `sync_state.lastBlock`, chưa có thì `null`.
- **Không bao giờ** trả `RPC_URL`, `MONGO_URL`, `ADMIN_KEY` hay giá trị bí mật nào.

Frontend vẫn giữ địa chỉ hợp đồng và Chain ID nhúng lúc build. Nếu `/api/config` báo khác thì frontend khóa mọi giao dịch và hiện cảnh báo, để một API bị sửa không thể dẫn người dùng ký giao dịch tới hợp đồng lạ.

### `GET /api/nfts`

Danh sách cho trang Phòng tranh: tìm kiếm, lọc, sắp xếp, phân trang.

| Tham số | Kiểu | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `q` | chuỗi ≤ 64 ký tự | | Xem cách hiểu `q` bên dưới |
| `status` | `active` \| `invalid` \| `all` | `active` | `active`: có listing `active` (không gồm `suspended` và `unverified`). `invalid`: chỉ gồm listing `stale`. `all`: mọi NFT (gồm cả `suspended` và `unverified`) |
| `minWei`, `maxWei` | số nguyên ≥ 0 (chuỗi) | | Lọc theo giá listing. NFT không có listing bị loại khi có một trong hai tham số này |
| `seller` | địa chỉ | | Chỉ NFT có listing của người bán này |
| `owner` | địa chỉ | | Chỉ NFT của chủ này |
| `category` | một id danh mục (xem `NftItem.category`) | | Chỉ NFT thuộc danh mục này. `khac` gồm cả NFT cũ chưa được gán danh mục. Id sai → 400 `VALIDATION_ERROR` |
| `sort` | `lot` \| `price_asc` \| `price_desc` \| `recent` | `lot` | `lot`: tokenId tăng dần. `price_*`: theo giá, NFT không có listing xếp cuối. `recent`: block niêm yết giảm dần, không có listing xếp cuối. Hòa thì tokenId tăng dần |
| `page` | số nguyên ≥ 1 | 1 | |
| `limit` | 1–100 | 50 | |

Cách hiểu `q` (đã bỏ khoảng trắng hai đầu), lấy luật đầu tiên khớp:

1. `lot 4`, `Lot 004` (chữ `lot`, số): NFT có `tokenId` = số − 1.
2. Chỉ gồm chữ số, ví dụ `4` hoặc `004`: NFT có `tokenId` = số, **hoặc** `tokenId` = số − 1 (người dùng gõ số lot).
3. Chuỗi hex 4–40 ký tự, có hoặc không có `0x`: chủ sở hữu hoặc người bán có địa chỉ chứa đoạn đó.
4. Còn lại: tên chứa chuỗi, không phân biệt hoa thường. Ký tự đặc biệt của regex được hiểu theo nghĩa đen (`(.*` tìm đúng chuỗi `(.*`).

Lọc giá có độ phân giải 1 gwei (10⁻⁹ ETH): giá được so sánh sau khi làm tròn xuống tới gwei. Mức này nhỏ hơn nhiều so với bước giá trên giao diện.

Phản hồi:

```json
{ "items": [NftItem], "total": 26, "page": 1, "limit": 50, "syncedToBlock": 12253671 }
```

### `GET /api/nfts/:tokenId`

Một NFT. `tokenId` là số nguyên ≥ 0. Phản hồi `NftItem`; chưa mint → 404 `NFT_NOT_FOUND`.

### `GET /api/nfts/:tokenId/history`

Lịch sử của một NFT: mảng `ActivityEvent`, mới nhất trước. Tham số `limit` 1–100, mặc định 50. Không có NFT → 404 `NFT_NOT_FOUND`.

### `GET /api/owners/:address/nfts`

Mọi NFT của một ví: mảng `NftItem`, theo tokenId tăng dần, tối đa 500. Địa chỉ sai định dạng → 400. Ví không có NFT → `[]`.

### `GET /api/owners/:address/status`

Trạng thái khóa và xác minh KYC của một địa chỉ ví. Địa chỉ sai định dạng → 400. Không nhận tham số query.

```json
{ "address": "0x…", "locked": false, "kycVerified": false, "kycRequired": true }
```

- `locked: true` khi ví có tài khoản đang bị quản trị viên khóa; ví chưa có tài khoản trả `false`.
- `kycVerified: true` khi ví có tài khoản đã được duyệt KYC (`kyc.status === "approved"`); luôn trả giá trị thật trong CSDL kể cả khi KYC đang tắt.
- `kycRequired: true` khi KYC đang bật (không có `kyc` trong `DISABLED_FEATURES`), `false` khi KYC đang tắt.
- Không trả lý do, thời điểm hay người khóa/duyệt; lý do khóa chỉ hiện khi chủ ví đăng nhập bằng ví (403 `ACCOUNT_LOCKED` ở `POST /api/auth/siwe/verify`).

### `GET /api/activity`

Hoạt động gần đây của sàn: mảng `ActivityEvent`.

| Tham số | Kiểu | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `type` | `mint` \| `list` \| `cancel` \| `sale` \| `transfer` | | Chỉ một loại |
| `address` | địa chỉ | | Sự kiện có ví này ở `from` hoặc `to` |
| `beforeBlock` | số nguyên ≥ 0 | | Chỉ sự kiện ở block nhỏ hơn giá trị này (để tải thêm trang cũ hơn) |
| `limit` | 1–100 | 50 | |

### `GET /api/stats`

```json
{
  "activeListings": 26,
  "staleListings": 0,
  "floorWei": "500000000000000",
  "volumeWei": "1000000000000000",
  "salesCount": 1,
  "totalMinted": 38,
  "feeBps": 1000,
  "accumulatedFeesWei": "0",
  "paused": false,
  "owner": "0x07a4…",
  "syncedToBlock": 12253671
}
```

- `activeListings` và `floorWei`: chỉ tính các listing `active`, không tính niêm yết `suspended`, `unverified` (khi KYC đang bật) hoặc NFT bị ẩn; `floorWei` là `null` nếu không có.
- `volumeWei`, `salesCount`: tổng giá và số lần của mọi `ItemSold`.
- `feeBps`, `accumulatedFeesWei`, `paused`, `owner`: đọc từ contract sau mỗi vòng đồng bộ có event mới.

### `GET /api/market-events`

Sự kiện quản trị của sàn: mảng `MarketEvent`, mới nhất trước. Tham số `limit` 1–100, mặc định 20.

### `GET /api/stream`

Luồng sự kiện trực tiếp theo chuẩn Server-Sent Events. Trình duyệt mở bằng `new EventSource('/api/stream')`. Không có tham số.

Header phản hồi: `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` (báo nginx không gom bộ đệm).

| `event` | `id` | `data` | Khi nào |
| --- | --- | --- | --- |
| `ready` | không có | `{ "syncedToBlock": 12253671 }` | Ngay khi mở luồng, sau phần phát lại |
| `activity` | `pos` của event (số block × 1 000 000 + `logIndex`) | một `ActivityEvent` | Indexer vừa ghi một event mới |
| `market` | không có | `{ "feeBps": 1000, "paused": false }` | Phí hoặc trạng thái tạm dừng của sàn vừa đổi |

- Dòng chú thích `: ping` mỗi 25 giây, để proxy không cắt kết nối đang im lặng.
- Dòng đầu `retry: 10000`: mất kết nối thì trình duyệt chờ 10 giây rồi tự mở lại.
- Khi mở lại, trình duyệt tự gửi header `Last-Event-ID`. Máy chủ phát lại tối đa 100 sự kiện `activity` có `pos` lớn hơn giá trị đó, rồi mới gửi `ready`.
- Sự kiện chỉ đến sau khi indexer ghi, nên chậm hơn chuỗi đúng bằng độ trễ của indexer (số khối xác nhận `CONFIRMATIONS` cộng chu kỳ quét `INDEXER_INTERVAL_MS`).
- Giới hạn: nhóm `stream` khi mở luồng; mỗi IP tối đa 3 luồng mở cùng lúc, toàn máy chủ tối đa 200. Client đọc quá chậm (bộ đệm gửi vượt 256 KB) bị ngắt.
- Khi một IP đã đủ 3 luồng, máy chủ gửi ngay `: ping` tới các luồng cũ của IP đó và chờ tối đa 1 giây rồi mới quyết định trả 429. Khi trình duyệt dùng HTTP/3 tới Cloudflare (Chrome mặc định), luồng của tab đã đóng vẫn được tính tới lần máy chủ gửi dữ liệu kế tiếp; ping sớm làm luồng đó đóng ngay và trả chỗ cho yêu cầu mới.
- Lỗi xảy ra trước khi luồng mở được trả bằng JSON như mọi endpoint: 429 `RATE_LIMITED`, 429 `TOO_MANY_STREAMS`, 404 `FEATURE_DISABLED` (khi `DISABLED_FEATURES` có `liveEvents`).
- Giao diện Atalier: luồng bị từ chối, hoặc lỗi 3 lần liên tiếp, thì chuyển sang hỏi API 15 giây một lần và cứ 60 giây thử mở lại luồng; mở lại được thì thôi hỏi và tải lại dữ liệu một lần.

## Tài khoản và đăng nhập

Mua bán NFT **không** cần đăng nhập: chỉ cần kết nối ví. Tài khoản dùng cho trung tâm hỗ trợ, báo cáo NFT vi phạm và trang kiểm duyệt của quản trị viên. Có hai loại:

- `wallet`: đăng nhập bằng chữ ký ví theo chuẩn EIP-4361 (Sign-In with Ethereum, gọi tắt SIWE).
- `password`: tên đăng nhập và mật khẩu.

### Cookie phiên

- Tên `atelier_sid`, giá trị là 32 byte ngẫu nhiên mã hóa base64url (43 ký tự).
- Thuộc tính: `HttpOnly; SameSite=Strict; Path=/api; Max-Age=604800` (7 ngày), thêm `Secure` khi biến `COOKIE_SECURE=true` (chỉ bật khi trang chạy HTTPS).
- Máy chủ chỉ lưu SHA-256 của giá trị cookie, nên người đọc được CSDL cũng không dùng lại được phiên đang mở.
- Phiên hết hạn 7 ngày sau lúc đăng nhập, không tự gia hạn. Mỗi lần đăng nhập tạo phiên mới.

### Chống CSRF

Mọi request `POST`, `PUT`, `PATCH`, `DELETE` tới `/api` phải có header `Origin` đúng bằng `PUBLIC_ORIGIN`. Thiếu hoặc khác thì trả 403 `CSRF_REJECTED`, trước khi đọc body, và ghi cảnh báo `CSRF` (`sid: "CSRF-origin"`, bằng chứng gồm phương thức, đường dẫn và `Origin` đã gửi). Trình duyệt luôn tự gửi `Origin` cho các request này; công cụ dòng lệnh phải tự thêm (ví dụ `curl -H "Origin: http://192.0.2.10:8080"`). Cookie `SameSite=Strict` là lớp bảo vệ thứ hai.

### Kiểu `User`

```json
{
  "id": "6756a1c2e4b0f1a2b3c4d5e6",
  "kind": "password",
  "username": "minh_02",
  "address": null,
  "createdAt": "2026-12-09T08:00:00.000Z",
  "isAdmin": false,
  "twoFactorEnabled": false,
  "consent": { "terms": 1, "privacy": 1, "at": "2026-12-09T08:00:00.000Z" }
}
```

- `username`: chỉ có với `kind = "password"`; `address` (chữ thường): chỉ có với `kind = "wallet"`. Trường còn lại là `null`.
- `isAdmin`: `true` khi `kind = "wallet"` và `address` trùng `owner` của hợp đồng Marketplace (đọc từ `chain_state`). Tài khoản mật khẩu không bao giờ là quản trị viên.
- `twoFactorEnabled`: `true` khi tài khoản (mật khẩu hoặc ví) đã bật xác thực hai lớp.
- `consent`: phiên bản Điều khoản (`terms`) và Chính sách dữ liệu (`privacy`) người dùng đã đồng ý, và thời điểm đồng ý.

### Bài toán chống máy (proof-of-work)

Thay cho captcha hình ảnh: trình duyệt phải tìm một số sao cho kết quả băm SHA-256 bắt đầu bằng đủ số bit 0. Người dùng thật chỉ chờ trong lúc máy tính giải; công cụ dò mật khẩu phải tốn chừng ấy phép tính cho **mỗi** lần thử.

`GET /api/auth/captcha?purpose=login|register`:

```json
{ "challenge": "eyJpZCI6Ik…In0.Qm9n…", "difficulty": 18, "expiresAt": "2026-12-09T08:02:00.000Z" }
```

- Lời giải: chuỗi số thập phân `nonce` (1–12 chữ số) sao cho SHA-256 của chuỗi UTF-8 `challenge + ":" + nonce` có ít nhất `difficulty` bit 0 ở đầu. Trung bình cần khoảng 2^`difficulty` lần băm (`difficulty` lấy từ biến `CAPTCHA_DIFFICULTY`, mặc định 18).
- Gửi kèm request cần xác minh dưới dạng `"captcha": { "challenge": "…", "nonce": "48213" }`.
- Mỗi bài dùng được **một lần**, trong 2 phút, cho đúng `purpose`. Máy chủ không lưu bài đã phát: `challenge` là `base64url(JSON) + "." + base64url(HMAC-SHA256)` ký bằng `CAPTCHA_SECRET`; máy chủ chỉ ghi lại mã bài đã dùng để chặn dùng lại.
- Sai hoặc hết hạn: 400 `CAPTCHA_INVALID`. Thiếu khi bắt buộc: 400 `CAPTCHA_REQUIRED`.

### `POST /api/auth/register`

```json
{ "username": "minh_02", "password": "…", "consentTerms": true, "consentPrivacy": true, "captcha": { "challenge": "…", "nonce": "48213" } }
```

- `username`: 3–24 ký tự `a-z`, `0-9`, `_`, `.`, `-`, bắt đầu bằng chữ hoặc số. Máy chủ đổi sang chữ thường trước khi kiểm, nên `Minh_02` và `minh_02` là một. Các tên `admin`, `administrator`, `root`, `atelier`, `support`, `system`, `moderator`, `owner` bị từ chối.
- `password`: 10–128 ký tự; có ít nhất 3 trong 4 loại (chữ thường, chữ hoa, chữ số, ký hiệu); không chứa tên đăng nhập (không phân biệt hoa thường); không nằm trong danh sách mật khẩu phổ biến của máy chủ.
- `consentTerms`, `consentPrivacy`: đều phải là `true`.
- `captcha`: luôn bắt buộc, `purpose = register`.
- Thành công: 201 `{ "user": User }` và đặt cookie phiên (đăng nhập luôn).
- Lỗi: 400 `VALIDATION_ERROR` (mỗi lý do một phần tử `details`, ví dụ `{ "field": "password", "message": "cần ít nhất 3 trong 4 loại ký tự" }`), 400 `CONSENT_REQUIRED`, 400 `CAPTCHA_REQUIRED` / `CAPTCHA_INVALID`, 409 `USERNAME_TAKEN`.

### `POST /api/auth/login`

```json
{ "username": "minh_02", "password": "…", "captcha": { "challenge": "…", "nonce": "48213" } }
```

- Sai tên hoặc sai mật khẩu đều trả 401 `INVALID_CREDENTIALS` với cùng một thông báo. Với tên không tồn tại, máy chủ vẫn băm mật khẩu một lần, để thời gian phản hồi không để lộ tên nào có thật.
- `captcha` (`purpose = login`) bắt buộc khi tên đăng nhập này **hoặc** IP này đã sai từ 3 lần trở lên. Bộ đếm sai tự xóa 15 phút sau lần sai gần nhất.
- Sai lần thứ 5 với cùng một tên đăng nhập: khóa đăng nhập tên đó 15 phút và ghi cảnh báo `BRUTE_FORCE`. Trong thời gian khóa trả 429 `LOGIN_LOCKED` kèm header `Retry-After`, không kiểm mật khẩu. Tên không tồn tại cũng bị khóa như vậy.
- Đúng: 200 `{ "user": User }`, đặt cookie phiên, xóa bộ đếm sai của tên đó. Bộ đếm theo IP **không** bị xóa (tránh việc kẻ tấn công đăng nhập tài khoản của chính mình để xóa dấu).
- Mỗi lần sai ghi cảnh báo `LOGIN_FAILED` (`sid: "AUTH-password"`, bằng chứng là tên đăng nhập và số lần sai của IP, không bao giờ có mật khẩu).
- Tài khoản đã bật 2FA: mật khẩu đúng thì **không** đặt cookie mà trả 200 `{ "twoFactorRequired": true, "ticket": "…", "expiresInSec": 300 }`. Bộ đếm sai của tên đó vẫn được xóa. Gửi tiếp `ticket` cùng mã ở `POST /api/auth/login/2fa`.
- Tài khoản bị quản trị viên khóa: chỉ trả 403 `ACCOUNT_LOCKED` (kèm lý do nếu có) **khi mật khẩu đúng**; sai mật khẩu vẫn trả 401 `INVALID_CREDENTIALS` để không lộ trạng thái khóa. Khi bị khóa, mọi phiên của tài khoản bị xóa, phiên còn sót cũng bị bỏ qua.

### `POST /api/auth/login/2fa`

```json
{ "ticket": "…", "code": "123456" }
```

- Dùng cho vé của cả đăng nhập mật khẩu và đăng nhập ví. Route chạy khi bật ít nhất một trong hai cách đăng nhập (`passwordLogin` hoặc `walletLogin`); nếu cách đăng nhập sinh ra vé đó đang tắt trong `DISABLED_FEATURES`, máy chủ xóa vé và trả 404 `FEATURE_DISABLED`.
- `ticket`: 32 byte ngẫu nhiên (base64url) từ bước 1. Máy chủ chỉ lưu SHA-256 của nó trong `login_tickets`, hết hạn sau 5 phút, dùng một lần.
- `code`: 6 chữ số của ứng dụng xác thực, hoặc một mã khôi phục dạng `xxxx-xxxx` (mỗi mã khôi phục chỉ dùng được một lần).
- Mã 6 số theo chuẩn TOTP (RFC 6238, HMAC-SHA1, bước 30 giây), chấp nhận lệch một bước trước hoặc sau. Mỗi bước thời gian chỉ dùng được một lần, nên mã vừa dùng không dùng lại được.
- Đúng: 200 `{ "user": User }` và đặt cookie phiên.
- Sai: 401 `TWOFA_INVALID` và ghi cảnh báo `TWOFA_FAILED` (`sid: "AUTH-2fa"`). Một vé sai 5 lần thì bị hủy. Một tài khoản sai 5 lần trong 15 phút (tính cả các vé): 429 `TWOFA_LOCKED` kèm `Retry-After`, ghi cảnh báo `BRUTE_FORCE` (`sid: "BF-2fa"`).
- Vé không tồn tại, đã dùng hoặc hết hạn: 401 `TWOFA_TICKET_EXPIRED` (`Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.`).
- Tài khoản bị quản trị viên khóa: xóa vé đó và trả 403 `ACCOUNT_LOCKED` (khi khóa tài khoản, mọi phiên và vé đang chờ cũng bị xóa, phiên còn sót bị bỏ qua).

### `POST /api/auth/siwe/nonce`

Body `{ "address": "0x…" }`. Phản hồi:

```json
{
  "nonce": "Xr4M2kQe9TzL0bWc",
  "message": "192.0.2.10:8080 wants you to sign in with your Ethereum account:\n0x07a4475C4d3C7c591Fbc9b2DECC755F14601D224\n\nSign in to Atelier. I accept the Atelier Terms v1 and Data Policy v1.\n\nURI: http://192.0.2.10:8080\nVersion: 1\nChain ID: 11155111\nNonce: Xr4M2kQe9TzL0bWc\nIssued At: 2026-12-09T08:00:00.000Z\nExpiration Time: 2026-12-09T08:05:00.000Z",
  "expiresAt": "2026-12-09T08:05:00.000Z"
}
```

- `message` đúng định dạng EIP-4361; ví hiển thị nguyên văn trước khi ký. Dòng đầu là phần host của `PUBLIC_ORIGIN`: MetaMask cảnh báo nếu nó khác trang đang mở, nên `PUBLIC_ORIGIN` phải đúng địa chỉ người dùng truy cập.
- `nonce`: 16 ký tự chữ và số ngẫu nhiên, dùng một lần, hết hạn sau 5 phút.
- Ký tin nhắn không tốn gas và không gửi giao dịch nào.

### `POST /api/auth/siwe/verify`

```json
{ "nonce": "Xr4M2kQe9TzL0bWc", "signature": "0x…", "consentTerms": true, "consentPrivacy": true }
```

- Máy chủ lấy **và xóa ngay** bản ghi nonce, rồi khôi phục địa chỉ từ chữ ký trên đúng `message` đã phát. Nonce không có, hết hạn, hoặc địa chỉ khôi phục khác địa chỉ đã xin nonce: 401 `SIWE_INVALID`. Nonce do `POST /api/me/2fa/disable/challenge` cấp không đăng nhập được.
- Ví đăng nhập lần đầu cần `consentTerms` và `consentPrivacy` đều `true`; thiếu thì 400 `CONSENT_REQUIRED` (nonce đã bị xóa, phải xin nonce mới). Ví đã có tài khoản thì không cần hai trường này.
- Tài khoản ví bị quản trị viên khóa: sau khi xác minh chữ ký hợp lệ, trả 403 `ACCOUNT_LOCKED` (không tạo phiên và không cấp vé 2FA; khi bị khóa mọi phiên của tài khoản bị xóa, phiên còn sót cũng bị bỏ qua).
- Tài khoản ví đã bật 2FA: chữ ký đúng thì **không** đặt cookie mà trả 200 `{ "twoFactorRequired": true, "ticket": "…", "expiresInSec": 300 }` như `POST /api/auth/login`; nhập mã ở `POST /api/auth/login/2fa`.
- Thành công (chưa bật 2FA): 200 `{ "user": User }` và đặt cookie phiên.

### `GET /api/me`

Phiên hợp lệ: 200 `{ "user": User }`. Không có phiên hoặc phiên hết hạn: 401 `UNAUTHENTICATED`.

### `POST /api/auth/logout`

Xóa phiên hiện tại (nếu có) và xóa cookie. Luôn trả 204.

### `DELETE /api/me`

Body `{ "confirm": "<tên đăng nhập hoặc địa chỉ ví của tài khoản>" }`, so khớp không phân biệt hoa thường; sai thì 400 `VALIDATION_ERROR`. Xóa tài khoản, mọi phiên của tài khoản, bộ đếm đăng nhập sai của tên đăng nhập đó, mọi yêu cầu hỗ trợ và báo cáo NFT của tài khoản, rồi xóa cookie. Trả 204. Đây là cách thực hiện quyền xóa dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.

### Xác thực hai lớp: `/api/me/2fa/*`

Dùng được cho cả tài khoản mật khẩu và tài khoản ví. Cần phiên đăng nhập. Khóa bí mật lưu trong `users.twoFactor`, mã hóa AES-256-GCM bằng khóa `TWOFA_ENC_KEY`, gắn với mã tài khoản nên không chép sang tài khoản khác được. Mã khôi phục chỉ lưu dạng băm.

| Phương thức | Đường dẫn | Body | Phản hồi |
| --- | --- | --- | --- |
| `POST` | `/api/me/2fa/setup` | không đọc body | `{ "secret": "<base32>", "otpauthUrl": "otpauth://totp/Atelier:<nhãn>?…", "qr": { "size", "modules": ["0101…"] } }` |
| `POST` | `/api/me/2fa/enable` | `{ "code" }` | `{ "user": User, "recoveryCodes": ["abcd-efgh", …] }` (8 mã, chỉ trả **một lần**) |
| `POST` | `/api/me/2fa/disable/challenge` | không đọc body | `{ "nonce", "message", "expiresAt" }` |
| `POST` | `/api/me/2fa/disable` | `{ "password", "code" }` (tài khoản mật khẩu) hoặc `{ "nonce", "signature", "code" }` (tài khoản ví) | `{ "user": User }` |

- `setup` dùng được cho cả hai loại tài khoản (nhãn `otpauth` là tên đăng nhập với tài khoản mật khẩu hoặc địa chỉ ví rút gọn `0x1234...abcd` với tài khoản ví), tạo khóa mới, giữ ở trạng thái chờ 10 phút; gọi lại thì thay khóa chờ cũ. `qr` là ma trận điểm của mã QR (mỗi chuỗi một hàng, `1` là ô đen) để giao diện tự vẽ, không cần thư viện hay ảnh từ máy chủ ngoài.
- `enable` dùng được cho cả hai loại tài khoản, kiểm mã 6 số với khóa đang chờ. Hết 10 phút hoặc chưa gọi `setup`: 400 `TWOFA_NO_PENDING`. Sai mã: 401 `TWOFA_INVALID`. Đã bật: 409 `TWOFA_ALREADY_ENABLED`.
- `disable/challenge`: chỉ tài khoản ví đã bật 2FA (tài khoản mật khẩu: 400 `WALLET_ACCOUNT_REQUIRED`; chưa bật 2FA: 400 `TWOFA_NOT_ENABLED`). Phát `nonce` dùng một lần, hết hạn sau 5 phút, cùng tin nhắn xác nhận tắt 2FA để ví ký.
- `disable`:
  - Tài khoản mật khẩu: gửi `{ "password", "code" }` (mật khẩu hiện tại và mã 6 số hoặc mã khôi phục). Sai mật khẩu: 401 `INVALID_CREDENTIALS`.
  - Tài khoản ví: gửi `{ "nonce", "signature", "code" }`, trong đó `signature` là chữ ký `personal_sign` của `message` từ `disable/challenge` bằng đúng ví của tài khoản. Sai ví, sai tin nhắn, nonce đã dùng hoặc quá 5 phút: 401 `SIGNATURE_INVALID`.
  - Sai mã (cả hai loại): 401 `TWOFA_INVALID`. Cả sai mật khẩu/chữ ký lẫn sai mã đều tính vào giới hạn 5 lần sai trong 15 phút, quá thì 429 `TWOFA_LOCKED`. Chưa bật: 400 `TWOFA_NOT_ENABLED`. Tắt xong thì xóa khóa bí mật và mọi mã khôi phục.

### Giới hạn riêng của phần đăng nhập

- Nhóm `auth` (xem "Giới hạn tốc độ") áp dụng cho `POST /api/auth/login`, `POST /api/auth/login/2fa`, `POST /api/auth/register`, `POST /api/auth/siwe/verify`. Hai endpoint phát bài toán và nonce chỉ chịu nhóm `general`.
- Máy chủ băm tối đa 2 mật khẩu cùng lúc (scrypt tốn nhiều bộ nhớ); quá 20 request đang chờ thì trả 503 `BUSY`.
- Tắt từng cách đăng nhập bằng `DISABLED_FEATURES` (`walletLogin`, `passwordLogin`): endpoint tương ứng trả 404 `FEATURE_DISABLED`.

## Trung tâm hỗ trợ, báo cáo NFT vi phạm và kiểm duyệt

Mọi endpoint trong mục này cần đăng nhập (xem "Tài khoản và đăng nhập"). Không có phiên: 401 `UNAUTHENTICATED`.

### Quy tắc cho chữ người dùng gửi lên

Áp dụng cho mọi trường chữ: `subject`, `body`, `details`, `note`, `reason`.

1. Phải là chuỗi. Máy chủ chuẩn hóa Unicode NFC, đổi `\r\n` và `\r` thành `\n`, rồi bỏ khoảng trắng hai đầu.
2. Từ chối ký tự điều khiển (U+0000–U+001F trừ tab và xuống dòng, U+007F–U+009F) và ký tự đổi chiều chữ (U+061C, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069). Ký tự đổi chiều làm đoạn chữ hiển thị khác nội dung thật, ví dụ đảo ngược phần đuôi của tên file.
3. Trường một dòng (`subject`, `note`, `reason`) không được có ký tự xuống dòng.
4. Độ dài tính sau bước 1, theo số đơn vị UTF-16, giống thuộc tính `maxlength` của trình duyệt.
5. Máy chủ lưu và trả về **nguyên văn** chữ đã chuẩn hóa, không mã hóa HTML. Frontend luôn hiển thị dạng chữ thuần: React tự mã hóa ký tự đặc biệt, không chèn như HTML, không tự biến chuỗi giống đường dẫn thành liên kết. Vì vậy chuỗi `<img src=x onerror=alert(1)>` hiện ra đúng như chữ và không chạy (chặn stored XSS).

### Kiểu `Ticket`

```json
{
  "id": "6756a1c2e4b0f1a2b3c4d5e7",
  "category": "transaction",
  "subject": "Đã mua nhưng NFT chưa về ví",
  "status": "answered",
  "createdAt": "2026-12-09T08:00:00.000Z",
  "updatedAt": "2026-12-09T09:15:00.000Z",
  "messages": [
    { "from": "user", "body": "Tôi mua Lot 005 lúc 8 giờ, mã giao dịch 0x…", "at": "2026-12-09T08:00:00.000Z" },
    { "from": "staff", "body": "Giao dịch đã xác nhận ở khối …", "at": "2026-12-09T09:15:00.000Z" }
  ]
}
```

- `category`: `transaction` (mua, bán, rút tiền), `account` (tài khoản và đăng nhập), `bug` (lỗi giao diện hoặc dữ liệu), `other`.
- `status`: `open` (chờ hỗ trợ trả lời), `answered` (hỗ trợ đã trả lời), `closed` (đã đóng, không nhận tin mới, không mở lại được). Người dùng gửi tin mới thì về `open`; quản trị viên trả lời thì sang `answered`.
- `messages`: theo thời gian tăng dần, tối đa 50. `from = "staff"` là tin của quản trị viên; API phía người dùng không cho biết quản trị viên nào đã trả lời.
- `TicketSummary` (dùng trong danh sách): như `Ticket` nhưng không có `messages`, thay bằng `messageCount` (số tin) và `lastFrom` (`"user"` hoặc `"staff"`, người gửi tin cuối).

### Kiểu `Report`

```json
{
  "id": "6756a1c2e4b0f1a2b3c4d5e8",
  "tokenId": 4,
  "lot": "Lot 005",
  "reason": "copyright",
  "details": "Ảnh lấy nguyên từ tác phẩm của người khác: …",
  "status": "open",
  "createdAt": "2026-12-09T08:00:00.000Z",
  "resolvedAt": null,
  "note": null
}
```

- `reason`: `illegal` (vi phạm pháp luật Việt Nam), `copyright` (xâm phạm quyền tác giả), `offensive` (xúc phạm, thô tục hoặc gây thù ghét), `scam` (lừa đảo hoặc giả mạo), `other`.
- `details`: mô tả thêm, `null` nếu không có. Bắt buộc, ít nhất 10 ký tự, khi `reason = "other"`.
- `status`: `open` (chờ xử lý), `resolved` (đã xử lý bằng cách ẩn NFT), `dismissed` (đã xem xét, không ẩn).
- `resolvedAt`, `note`: thời điểm xử lý và ghi chú của quản trị viên; `null` khi còn `open`.

### Endpoint cho người dùng

| Phương thức | Đường dẫn | Body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/support/tickets` | | `{ "items": [TicketSummary] }`, cập nhật gần nhất trước, tối đa 50 |
| `POST` | `/api/support/tickets` | `{ "category", "subject", "body" }` | 201 `{ "ticket": Ticket }` |
| `GET` | `/api/support/tickets/:id` | | `{ "ticket": Ticket }` |
| `POST` | `/api/support/tickets/:id/messages` | `{ "body" }` | 201 `{ "ticket": Ticket }` |
| `POST` | `/api/support/tickets/:id/close` | không đọc body | `{ "ticket": Ticket }` |
| `GET` | `/api/reports` | | `{ "items": [Report] }`, mới nhất trước, tối đa 50 |
| `POST` | `/api/reports` | `{ "tokenId", "reason", "details"? }` | 201 `{ "report": Report }` |

- `subject`: 5–120 ký tự, một dòng. `body`: 10–2000 ký tự. `details`: tối đa 1000 ký tự. Trường lạ trong body → 400 `VALIDATION_ERROR` (chặn gán thẳng `status`, `userId`…).
- Mỗi tài khoản có tối đa 5 yêu cầu chưa đóng (`open` hoặc `answered`); tạo thêm → 409 `TOO_MANY_OPEN_TICKETS`.
- `:id` là chuỗi 24 ký tự hex, sai dạng → 400 `VALIDATION_ERROR`. Yêu cầu không tồn tại **hoặc thuộc tài khoản khác** đều trả cùng 404 `TICKET_NOT_FOUND`, để không ai dò được yêu cầu của người khác (chặn IDOR).
- Gửi tin vào yêu cầu đã đóng: 409 `TICKET_CLOSED`. Đã đủ 50 tin: 409 `TICKET_FULL`. Đóng một yêu cầu đã đóng vẫn trả 200.
- Báo cáo: `tokenId` là số nguyên JSON ≥ 0. NFT chưa mint → 404 `NFT_NOT_FOUND`; NFT đã bị ẩn → 409 `ALREADY_HIDDEN`; tài khoản này đã có báo cáo `open` cho NFT đó → 409 `ALREADY_REPORTED`.
- Nhóm giới hạn `write` áp dụng cho ba endpoint `POST` tạo nội dung ở trên (không áp dụng cho `close`). Trung tâm hỗ trợ và báo cáo NFT đếm riêng: mỗi bên tối đa 10 lần trong 60 phút cho một IP.

### Endpoint cho quản trị viên

Quản trị viên là tài khoản có `isAdmin = true`: đăng nhập bằng ví đang là `owner` của hợp đồng Marketplace. Quyền được tính lại ở **mỗi** request từ `chain_state`, nên khi quyền sở hữu hợp đồng đổi trên chuỗi thì quyền quản trị đổi theo, không cần sửa CSDL. Đã đăng nhập nhưng không phải quản trị viên: 403 `FORBIDDEN`.

| Phương thức | Đường dẫn | Tham số hoặc body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/admin/tickets` | `status`, `page`, `limit` | `{ "items": [AdminTicketSummary], "total", "page", "limit" }` |
| `GET` | `/api/admin/tickets/:id` | | `{ "ticket": AdminTicket }` |
| `POST` | `/api/admin/tickets/:id/messages` | `{ "body" }` | 201 `{ "ticket": AdminTicket }` |
| `POST` | `/api/admin/tickets/:id/close` | không đọc body | `{ "ticket": AdminTicket }` |
| `GET` | `/api/admin/reports` | `status`, `page`, `limit` | `{ "items": [AdminReport], "total", "page", "limit" }` |
| `POST` | `/api/admin/reports/:id/resolve` | `{ "action": "hide" \| "dismiss", "note" }` | `{ "report": AdminReport }` |
| `GET` | `/api/admin/hidden` | | `{ "items": [HiddenNft] }`, ẩn gần nhất trước, tối đa 500 |
| `POST` | `/api/admin/hidden` | `{ "tokenId", "reason" }` | 201 `{ "hidden": HiddenNft }` |
| `DELETE` | `/api/admin/hidden/:tokenId` | | 204 |

- Tham số danh sách: `status` là một giá trị của `Ticket.status` hoặc `Report.status` (bỏ trống = mọi trạng thái); `page` ≥ 1, mặc định 1; `limit` 1–50, mặc định 20. Sắp xếp: yêu cầu theo `updatedAt` giảm dần, báo cáo theo `createdAt` giảm dần.
- `AdminTicket`, `AdminTicketSummary`: như `Ticket`, `TicketSummary`, thêm `user: { "kind", "username", "address" }` của người gửi (trường không dùng là `null`; tài khoản không còn thì `user` là `null`).
- `AdminReport`: như `Report`, thêm `reporter: { "kind", "username", "address" }` (cùng quy tắc) và `nftHidden` (`true` nếu NFT đang bị ẩn).
- `HiddenNft`: `{ "tokenId", "lot", "reason", "hiddenAt" }`.
- `note` và `reason`: 5–200 ký tự, một dòng. Khi ẩn, chuỗi này là **lý do công khai** hiện trên trang NFT cho mọi người; khi bỏ qua báo cáo, nó là ghi chú người báo cáo đọc được. Không ghi thông tin cá nhân vào đây.
- `resolve` với `action = "hide"`: ẩn NFT nếu chưa ẩn (đã ẩn thì giữ lý do cũ), rồi chuyển **mọi** báo cáo `open` của NFT đó sang `resolved` cùng `note`. `action = "dismiss"`: chỉ báo cáo này sang `dismissed`. Báo cáo không tồn tại: 404 `REPORT_NOT_FOUND`; không còn `open`: 409 `REPORT_CLOSED`.
- `POST /api/admin/hidden`: NFT chưa mint → 404 `NFT_NOT_FOUND`; đã ẩn → 409 `ALREADY_HIDDEN`. Ẩn trực tiếp cũng chuyển mọi báo cáo `open` của NFT đó sang `resolved`, `note` = `reason`.
- `DELETE /api/admin/hidden/:tokenId`: NFT không bị ẩn → 404 `NFT_NOT_HIDDEN`. Báo cáo cũ giữ nguyên kết quả.
- Endpoint quản trị chỉ chịu nhóm giới hạn `general`.

### Quản lý người dùng (quản trị viên)

Chỉ quản trị viên được gọi (chưa đăng nhập: 401 `UNAUTHENTICATED`; không phải quản trị viên: 403 `FORBIDDEN`). Chỉ chịu nhóm giới hạn `general`.

| Phương thức | Đường dẫn | Tham số hoặc body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/admin/users` | `q`, `status`, `kind`, `page`, `limit` | `{ "items": [AdminUser], "total", "page", "limit", "counts": { "all", "active", "locked" } }` |
| `POST` | `/api/admin/users/:id/lock` | `{ "reason" }` | 200 `{ "user": AdminUser }` |
| `POST` | `/api/admin/users/:id/unlock` | không đọc body | 200 `{ "user": AdminUser }` |
| `DELETE` | `/api/admin/users/:id` | `{ "confirm" }` | 204 |

Dạng `AdminUser`:

```json
{
  "id": "665f...",
  "kind": "password",
  "username": "lan_anh",
  "address": null,
  "createdAt": "2026-12-08T10:00:00.000Z",
  "lastLoginAt": "2026-12-09T08:00:00.000Z",
  "twoFactorEnabled": true,
  "isAdmin": false,
  "locked": { "at": "2026-12-09T09:00:00.000Z", "reason": "Spam báo cáo" }
}
```

- `username` chỉ có với `kind = "password"`, `address` chỉ có với `kind = "wallet"`; trường còn lại là `null`. `lastLoginAt`: chưa có thì `null`. `locked`: không bị khóa thì `null`. Không bao giờ trả `passwordHash`, dữ liệu bí mật 2FA hay địa chỉ quản trị viên đã khóa (`adminLock.by`).
- Tham số `GET /api/admin/users`: `q` (chuỗi ≤ 64 ký tự, tìm theo tên đăng nhập hoặc địa chỉ ví, thoát ký tự đặc biệt trước khi đưa vào regex), `status` (`all` | `active` | `locked`, mặc định `all`), `kind` (`password` | `wallet`), `page` (1–10000, mặc định 1), `limit` (1–50, mặc định 20). Sắp xếp theo `createdAt` giảm dần. `counts` đếm trên mọi tài khoản, bỏ qua bộ lọc.
- `POST /api/admin/users/:id/lock`: `reason` từ 3 đến 200 ký tự, một dòng. Xóa toàn bộ phiên và vé 2FA đang có của tài khoản để đăng xuất ngay trên mọi thiết bị, ghi nhật ký `user.lock`. Với tài khoản ví, khóa tài khoản làm niêm yết hợp lệ của ví đó chuyển sang `suspended` và website chặn đúc, niêm yết, mua (vẫn cho hủy niêm yết và rút tiền bán); hợp đồng trên blockchain không đổi nên giao dịch gọi thẳng vào hợp đồng không bị chặn.
- `POST /api/admin/users/:id/unlock`: gỡ trạng thái khóa và ghi nhật ký `user.unlock`.
- `DELETE /api/admin/users/:id`: `confirm` phải khớp tên đăng nhập (tài khoản mật khẩu) hoặc địa chỉ ví (tài khoản ví), so sánh chữ thường. Xóa tài khoản cùng phiên, vé 2FA, yêu cầu hỗ trợ, báo cáo và bộ đếm đăng nhập sai; ghi nhật ký `user.delete`.
- Mã lỗi riêng: 404 `USER_NOT_FOUND` (không tìm thấy tài khoản), 400 `CANNOT_MODIFY_ADMIN` (không thể khóa hoặc xóa tài khoản quản trị viên), 409 `ALREADY_LOCKED` (tài khoản đang bị khóa), 409 `NOT_LOCKED` (tài khoản không bị khóa).

## Xác minh KYC

Đây là KYC **mô phỏng** phục vụ đồ án để xác minh người dùng đủ 18 tuổi trước khi giao dịch trên website Atelier (không dùng dịch vụ eKYC, không thu giấy tờ thật; giao diện yêu cầu dùng ảnh giấy tờ giả). Hợp đồng trên blockchain không đổi nên việc chặn đúc, niêm yết và mua chỉ áp dụng trên website, không chặn được giao dịch gọi thẳng vào hợp đồng (ví dụ qua Etherscan). Khi `DISABLED_FEATURES` chứa `kyc`, mọi endpoint dưới đây trả 404 `FEATURE_DISABLED`.

### Endpoint KYC của người dùng: `/api/me/kyc*`

Cần phiên đăng nhập và chỉ dành cho tài khoản ví (tài khoản mật khẩu trả 400 `KYC_WALLET_ONLY`). Các thao tác ghi (`PUT`, `POST`, `DELETE`) chịu giới hạn nhóm `auth` (10 yêu cầu / 15 phút) và kiểm tra `Origin`.

| Phương thức | Đường dẫn | Body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/me/kyc` | | `200 { "kyc": { "status", "submittedAt", "reviewedAt", "rejectReason", "draftUploaded" } }` |
| `PUT` | `/api/me/kyc/document` | Dữ liệu nhị phân `image/jpeg` (tối đa 900 KB, tối thiểu 1 KB) | `200 { "uploaded": true, "size": <số byte> }` |
| `POST` | `/api/me/kyc` | `{ "fullName", "birthDate", "confirmAdult": true, "consent": true }` | `200 { "kyc": { "status": "pending", "submittedAt", "reviewedAt": null, "rejectReason": null, "draftUploaded": false } }` |
| `DELETE` | `/api/me/kyc` | không đọc body | `204` |

- `status` là một trong `"none"`, `"pending"`, `"approved"`, `"rejected"`. `draftUploaded` là `true` khi có ảnh nháp trong `kyc_documents` chưa gửi hồ sơ và còn hạn. `GET /api/me/kyc` không trả ảnh.
- `PUT /api/me/kyc/document`: chỉ nhận `Content-Type: image/jpeg` (sai kiểu → 415 `UNSUPPORTED_MEDIA_TYPE`), kiểm tra đầu/cuối JPEG (`FF D8 FF` … `FF D9`, tối thiểu 1 KB; sai → 400 `KYC_IMAGE_INVALID`), tối đa 900 KB (vượt → 413 `PAYLOAD_TOO_LARGE`). Ảnh nháp lưu trong `kyc_documents` và tự xóa sau 30 phút (TTL trên `expiresAt`). Nếu trạng thái đang `pending` → 409 `KYC_PENDING`; đã `approved` → 409 `KYC_ALREADY_VERIFIED`.
- `POST /api/me/kyc`: `fullName` chuẩn hóa NFC, 2–80 ký tự chữ cái, khoảng trắng và dấu `. ' -`; `birthDate` dạng `YYYY-MM-DD`, là ngày có thật, không sau hôm nay, không quá 120 tuổi; `confirmAdult` và `consent` phải đúng bằng `true`. Máy chủ tự tính tuổi theo ngày hiện tại ở Việt Nam (UTC+7): dưới 18 tuổi thì xóa ngay bản ghi `kyc_documents` và trả 400 `KYC_UNDERAGE`. Thiếu ảnh nháp còn hạn → 400 `KYC_DOCUMENT_REQUIRED`. Thành công thì chuyển `users.kyc.status` sang `"pending"` và gỡ `expiresAt` khỏi `kyc_documents`.
- `DELETE /api/me/kyc`: rút hồ sơ đang chờ duyệt (đưa trạng thái về `"none"`) và xóa bản ghi `kyc_documents`. Đã duyệt (`approved`) → 409 `KYC_ALREADY_VERIFIED`.
- Xóa tài khoản (`DELETE /api/me` hoặc `DELETE /api/admin/users/:id`) cũng xóa ngay bản ghi `kyc_documents`.

### Endpoint duyệt KYC của quản trị viên: `/api/admin/kyc*`

Chỉ quản trị viên được gọi (chưa đăng nhập: 401 `UNAUTHENTICATED`; không phải quản trị viên: 403 `FORBIDDEN`). Chịu nhóm giới hạn `general`.

| Phương thức | Đường dẫn | Tham số hoặc body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/admin/kyc` | `status` (`pending` \| `approved` \| `rejected`, mặc định `pending`) | `200 { "items": [AdminKycItem] }` (tối đa 200) |
| `GET` | `/api/admin/kyc/:userId/document` | | `200` ảnh `image/jpeg`, `Cache-Control: no-store`, `Content-Disposition: inline; filename="kyc.jpg"` |
| `POST` | `/api/admin/kyc/:userId/approve` | không đọc body | `200 { "item": AdminKycItem }` |
| `POST` | `/api/admin/kyc/:userId/reject` | `{ "reason" }` (3–200 ký tự, một dòng) | `200 { "item": AdminKycItem }` |

- `AdminKycItem`: `{ "userId", "address", "status", "submittedAt", "reviewedAt", "reviewedBy", "rejectReason", "fullName", "birthDate", "age", "hasDocument" }`. Các trường `fullName`, `birthDate`, `age` chỉ có với `pending`; các trạng thái khác là `null`. Danh sách `pending` sắp theo `submittedAt` tăng dần; `approved` và `rejected` sắp theo `reviewedAt` giảm dần.
- `GET /api/admin/kyc/:userId/document`: chỉ trả ảnh khi tài khoản là ví, trạng thái `pending` và còn bản ghi ảnh (thiếu → 404 `KYC_DOCUMENT_NOT_FOUND`). Mỗi lần xem ghi nhật ký `ADM-kyc.view`.
- `POST /api/admin/kyc/:userId/approve`: kiểm lại tuổi từ `birthDate` (không đủ 18 → 409 `KYC_UNDERAGE`), chuyển trạng thái sang `"approved"`, **xóa ngay** bản ghi `kyc_documents` (ảnh, họ tên, ngày sinh), và ghi nhật ký `ADM-kyc.approve` (quản trị viên tự duyệt ví của mình thì ghi rõ `(tự duyệt)`).
- `POST /api/admin/kyc/:userId/reject`: dùng cho cả từ chối hồ sơ `pending` lẫn thu hồi xác minh `approved` (trạng thái khác → 409 `KYC_NOT_REVIEWABLE`). Chuyển trạng thái sang `"rejected"`, lưu `rejectReason`, **xóa ngay** bản ghi `kyc_documents`, và ghi nhật ký `ADM-kyc.reject` (từ chối) hoặc `ADM-kyc.revoke` (thu hồi).

### Tắt tính năng

`DISABLED_FEATURES` có `support`: mọi endpoint `/api/support/*` và `/api/admin/tickets*` trả 404 `FEATURE_DISABLED`. Có `reports`: `/api/reports` và `/api/admin/reports*` trả 404 `FEATURE_DISABLED`. Endpoint `/api/admin/hidden*` và việc ẩn NFT trong API đọc luôn hoạt động, để tắt báo cáo không làm NFT đã ẩn hiện lại.

### NFT bị ẩn trong API đọc

Ẩn là quyết định **hiển thị** của Atelier. Dữ liệu trên blockchain không đổi, và ai cũng đọc được thẳng từ hợp đồng.

- `GET /api/nfts` (Phòng tranh, tìm kiếm, mọi bộ lọc) không trả NFT bị ẩn; `total` cũng không tính chúng.
- `GET /api/nfts/:tokenId` và `GET /api/owners/:address/nfts` vẫn trả NFT bị ẩn, có trường `hidden` và nội dung `null`, để đường dẫn cũ không gãy và chủ NFT vẫn thấy tài sản của mình.
- `GET /api/stats`: `activeListings`, `staleListings`, `floorWei` không tính NFT bị ẩn. `volumeWei`, `salesCount`, `totalMinted` vẫn tính mọi NFT vì là số liệu lịch sử trên chuỗi.
- `/api/activity`, lịch sử NFT và `/api/stream` giữ nguyên, vì sự kiện không chứa nội dung NFT.
- Frontend thay tranh bằng ô "Nội dung đã bị ẩn", hiện lý do, tắt nút mua và niêm yết. Hợp đồng vẫn nhận giao dịch gửi thẳng, ngoài giao diện Atelier.
- Chế độ `chain` của frontend (dự phòng khi backend hỏng) không có danh sách ẩn nên vẫn hiện nội dung.

### Dữ liệu lưu

- `tickets`: người gửi, chủ đề, tiêu đề, trạng thái, các tin nhắn và thời điểm. Tin của quản trị viên lưu kèm mã tài khoản quản trị (chỉ dùng nội bộ).
- `reports`: người báo cáo, NFT, lý do, mô tả, kết quả xử lý.
- `hidden_nfts`: NFT bị ẩn, lý do công khai, thời điểm, tài khoản quản trị đã ẩn.
- `DELETE /api/me` xóa thêm mọi `tickets` và `reports` của tài khoản. NFT đã bị ẩn vẫn ẩn.

## Tường lửa ứng dụng, chặn IP và giám sát an ninh

Backend kiểm tra mọi request trước khi tới các route, theo thứ tự:

1. Header của `/api`.
2. **Chặn IP**: mọi đường dẫn do backend phục vụ.
3. `POST /api/csp-report`.
4. Giới hạn `general`.
5. Chống CSRF.
6. Đọc body JSON, tối đa 10 KB.
7. **Tường lửa ứng dụng (WAF)**: mọi đường dẫn.
8. Các route.

Nginx không trả file ẩn. Lượt dò file ẩn (`/.env`, `/.git/…`) và trang quản trị phổ biến (`/wp-admin`, `/wp-login.php`, `/xmlrpc.php`, `/phpmyadmin`, `/pma`, `/adminer.php`, `/server-status`, `/actuator`) được Nginx chuyển cho backend để WAF ghi cảnh báo. Backend lỗi hoặc không chạy thì Nginx tự trả 404. Riêng `/.well-known/` là file tĩnh công khai (`security.txt`).

### Chế độ IDS và IPS

- Chế độ lưu ở `settings` (`_id: "mode"`). Giá trị ban đầu lấy từ biến `MODE`, mặc định `IDS`. Quản trị viên đổi chế độ bằng `POST /api/admin/security/mode`. Mỗi tiến trình đọc lại trong vòng 5 giây.
- `IDS` (chỉ phát hiện): WAF ghi cảnh báo `action: "logged"` rồi cho request đi tiếp. Riêng lượt dò file nhận 404 `NOT_FOUND`. Ứng dụng vẫn an toàn nhờ kiểm tra tham số chặt (xem "Quy tắc kiểm tra tham số") và dữ liệu luôn được truyền tới MongoDB như chuỗi.
- `IPS` (phát hiện và chặn): WAF ghi cảnh báo `action: "blocked"` và trả 403:

  ```json
  { "error": { "code": "WAF_BLOCKED", "message": "Yêu cầu bị tường lửa ứng dụng (WAF) chặn vì chứa mẫu tấn công: SQL Injection." } }
  ```

- Tự chặn IP (chỉ ở IPS): một IP bị WAF chặn 5 lần trong 10 phút thì được thêm vào `blocked_ips` trong 10 phút (`source: "auto"`) và ghi cảnh báo `IP_BLOCKED` (`sid: "IPS-autoblock"`). Bộ đếm nằm trong bộ nhớ của tiến trình.

### WAF kiểm tra gì

Theo thứ tự dưới đây, dừng ở luật khớp đầu tiên:

1. `User-Agent` (300 ký tự đầu).
2. Đường dẫn, xét cả dạng gốc và dạng đã giải mã URL.
3. Query: tên tham số và giá trị (2000 ký tự đầu mỗi giá trị).
4. Body JSON: tên trường và giá trị chuỗi, tối đa 6 tầng lồng nhau và 300 nút.

WAF **không** xét giá trị của trường có tên chứa `pass`, `captcha`, `signature`, `secret`, `token`, `ticket`, `nonce`, `otp`, `recovery`, hay tên đúng bằng `code`, và toàn bộ body của `POST /api/auth/siwe/verify`. Nhờ vậy mật khẩu và mã bí mật không bao giờ bị chép vào cảnh báo.

| Nhóm luật | Mã luật | Ví dụ bị bắt | `type` của cảnh báo |
| --- | --- | --- | --- |
| SQL Injection | `SQLI-1` … `SQLI-5` | `' OR 1=1 --`, `UNION SELECT`, `; DROP TABLE`, `SLEEP(5)`, `information_schema` | `WAF_SQLI` |
| XSS | `XSS-1` … `XSS-5` | `<script>`, `javascript:`, `onerror=`, `<iframe`, `document.cookie` | `WAF_XSS` |
| Duyệt thư mục | `TRAV-1`, `TRAV-2` | `../`, `%2e%2e%2f`, `/etc/passwd`, `win.ini` | `WAF_TRAVERSAL` |
| NoSQL Injection | `NOSQL-1`, `NOSQL-2` | giá trị `{"$ne": …}`, tham số `owner[$ne]`, trường tên `$where` | `WAF_NOSQL` |
| Dò file nhạy cảm | `PROBE-1`, `PROBE-2` | `/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/` | `WAF_PROBE` |
| Công cụ quét | `SCAN-1` | `User-Agent` chứa `sqlmap`, `nikto`, `nmap`, `nuclei`… | `WAF_SCANNER` |

`sid` của cảnh báo là `WAF-` cộng mã luật, ví dụ `WAF-SQLI-1`.

### Chặn IP

- IP có trong `blocked_ips` (chưa hết hạn) nhận 403 ở mọi đường dẫn do backend phục vụ:

  ```json
  { "error": { "code": "IP_BLOCKED", "message": "Địa chỉ IP của bạn đang bị chặn tạm thời do có dấu hiệu tấn công. Thử lại sau 10 phút." } }
  ```

  Chặn có thời hạn thì kèm `Retry-After` (giây). Chặn vĩnh viễn: thông báo "Địa chỉ IP của bạn đã bị quản trị viên chặn.", không có `Retry-After`.
- Ngoại lệ: request có phiên của quản trị viên vẫn đi qua, để chủ sàn lỡ bị chặn vẫn mở được trang giám sát và bỏ chặn.
- Bản ghi hết hạn tự xóa nhờ chỉ mục TTL trên `expiresAt`. Kết quả kiểm tra được lưu đệm 5 giây trong mỗi tiến trình.
- Frontend gặp `IP_BLOCKED` hoặc `WAF_BLOCKED` thì hiện băng báo ở đầu trang. Với `IP_BLOCKED`, băng báo kèm đồng hồ đếm ngược theo `Retry-After`.

### Bảng `alerts`

- Mỗi cảnh báo có dạng `{ ts, ip, type, sid, message, evidence, action, mode }` và được giữ 90 ngày (chỉ mục TTL).
- `evidence` của WAF chỉ gồm phương thức, đường dẫn, vị trí (`header`, `path`, `query`, `body`), tên trường và tối đa 120 ký tự của mẫu bị bắt.
- Cảnh báo của WAF, chống CSRF, tự chặn IP và thao tác quản trị bị giới hạn 30 bản ghi mỗi phút cho mỗi IP và 300 mỗi phút cho toàn máy chủ, để kẻ tấn công không làm đầy cơ sở dữ liệu.

| `type` | `sid` | Ghi khi |
| --- | --- | --- |
| `WAF_SQLI`, `WAF_XSS`, `WAF_TRAVERSAL`, `WAF_NOSQL`, `WAF_PROBE`, `WAF_SCANNER` | `WAF-<mã luật>` | WAF phát hiện mẫu tấn công |
| `IP_BLOCKED` | `IPS-autoblock` | IPS tự chặn một IP |
| `CSRF` | `CSRF-origin` | Request ghi dữ liệu có `Origin` lạ hoặc thiếu |
| `RATE_LIMIT` | `RL-<nhóm>` | Lần đầu một IP vượt hạn mức trong một cửa sổ |
| `LOGIN_FAILED` | `AUTH-password` | Đăng nhập sai mật khẩu |
| `TWOFA_FAILED` | `AUTH-2fa` | Nhập sai mã 2FA (`evidence` là `{ username, failures }` với tài khoản mật khẩu, `{ address, failures }` với tài khoản ví) |
| `BRUTE_FORCE` | `BF-login`, `BF-2fa` | Khóa tên đăng nhập sau 5 lần sai mật khẩu, hoặc khóa nhập mã 2FA sau 5 lần sai |
| `CSP_VIOLATION` | xem "Báo cáo vi phạm CSP" | Trình duyệt báo vi phạm CSP |
| `ADMIN_ACTION` | `ADM-<thao tác>` (`ADM-kyc.view`, `ADM-kyc.approve`, `ADM-kyc.reject`, `ADM-kyc.revoke`, …) | Quản trị viên thao tác (xem "Nhật ký thao tác quản trị") |
| `BACKUP` | `OPS-backup` | Script sao lưu hằng ngày chạy xong |
| `RESTORE_TEST` | `OPS-restore-test` | Script kiểm tra phục hồi chạy xong |

`action` là một trong: `logged` (chỉ ghi lại), `blocked` (đã chặn), `throttled` (đã giới hạn), `locked` (đã khóa), `captcha` (bắt đầu đòi captcha), `browser-blocked` (trình duyệt đã chặn).

### API giám sát: `/api/admin/security/*`

Chỉ quản trị viên được gọi (như "Endpoint cho quản trị viên"); chỉ chịu nhóm giới hạn `general`.

| Phương thức | Đường dẫn | Tham số hoặc body | Phản hồi |
| --- | --- | --- | --- |
| `GET` | `/api/admin/security/alerts` | `since` (ngày giờ ISO, lấy từ thời điểm này trở đi), `limit` 1–200, mặc định 50 | `{ "alerts": [Alert], "serverTime" }`, mới nhất trước |
| `GET` | `/api/admin/security/summary` | | `{ "mode", "since", "total", "blocked", "byType": { "<type>": số }, "topIps": [{ "ip", "count" }], "blockedIps" }`, tính trong 24 giờ qua |
| `GET` | `/api/admin/security/blocked-ips` | | `{ "items": [BlockedIp] }`, chặn gần nhất trước |
| `POST` | `/api/admin/security/blocked-ips` | `{ "ip", "minutes", "reason" }` | 201 `{ "item": BlockedIp }` |
| `DELETE` | `/api/admin/security/blocked-ips/:ip` | | `{ "ok": true }`; IP không bị chặn: 404 `IP_NOT_BLOCKED` |
| `POST` | `/api/admin/security/mode` | `{ "mode": "IDS" \| "IPS" }` | `{ "mode" }` |

- `Alert`: `{ "id", "ts", "ip", "type", "sid", "message", "action", "mode", "evidence" }`.
- `BlockedIp`: `{ "ip", "reason", "source": "auto" | "manual", "createdAt", "expiresAt", "createdBy" }`. `expiresAt = null` nghĩa là chặn vĩnh viễn; `createdBy` là địa chỉ ví quản trị viên (chặn tự động thì `null`).
- `ip`: địa chỉ IPv4 hoặc IPv6 hợp lệ. `minutes`: 0 (vĩnh viễn) hoặc 1–10080 (tối đa 7 ngày). `reason`: 1–200 ký tự, bỏ trống thì là "Quản trị viên chặn thủ công".
- `summary.blocked`: số cảnh báo có `action` là `blocked`, `locked`, `throttled` hoặc `browser-blocked`.

### Nhật ký thao tác quản trị

Mỗi thao tác của quản trị viên ghi một cảnh báo `ADMIN_ACTION` (`action: "logged"`). `evidence` gồm `actor` (địa chỉ ví quản trị viên), `op` và mã của đối tượng bị tác động.

| `op` | Thao tác |
| --- | --- |
| `ticket.reply`, `ticket.close` | Trả lời, đóng yêu cầu hỗ trợ |
| `report.resolve` | Xử lý báo cáo NFT vi phạm |
| `nft.hide`, `nft.unhide` | Ẩn, bỏ ẩn NFT |
| `security.mode` | Đổi chế độ IDS/IPS |
| `security.block`, `security.unblock` | Chặn, bỏ chặn IP |
| `user.lock`, `user.unlock`, `user.delete` | Khóa, mở khóa, xóa tài khoản người dùng |
| `kyc.view`, `kyc.approve`, `kyc.reject`, `kyc.revoke` | Xem ảnh giấy tờ KYC (`ADM-kyc.view`), duyệt (`ADM-kyc.approve`), từ chối (`ADM-kyc.reject`), thu hồi (`ADM-kyc.revoke`) |

## Báo cáo vi phạm CSP

Nginx gửi header `Content-Security-Policy` cho giao diện, kèm chỉ thị `report-uri /api/csp-report`. Khi chính sách chặn một thứ gì đó (script lạ, ảnh từ máy chủ ngoài, kết nối tới địa chỉ không được phép), trình duyệt tự gửi báo cáo về đây. Backend ghi thành cảnh báo để nhóm thấy dấu hiệu tấn công XSS hoặc lỗi cấu hình.

### `POST /api/csp-report`

- Body JSON tối đa 8 KB, `Content-Type` là một trong:
  - `application/csp-report`: `{ "csp-report": { "document-uri", "violated-directive", "effective-directive", "blocked-uri", ... } }` (dạng của chỉ thị `report-uri`, mọi trình duyệt đều gửi).
  - `application/reports+json`: mảng `[{ "type": "csp-violation", "body": { "documentURL", "effectiveDirective", "blockedURL", ... } }]` (Reporting API). Chỉ đọc tối đa 10 phần tử có `type` là `csp-violation`.
  - `application/json`: chấp nhận cả hai dạng trên.
- Không qua kiểm tra `Origin` và không tính vào nhóm `general`; chỉ tính nhóm `report`.
- Ghi nhận được ít nhất một báo cáo: `204`, không có body. Body không thuộc hai dạng trên hoặc sai `Content-Type`: `400 BAD_REQUEST`, `message` là `Báo cáo CSP không hợp lệ`. Quá 8 KB: `413 PAYLOAD_TOO_LARGE`.
- Mỗi báo cáo ghi vào `alerts`:

```json
{ "ts": "<Date>", "ip": "203.0.113.5", "type": "CSP_VIOLATION", "sid": "CSP-script-src-elem",
  "message": "Trình duyệt chặn inline theo script-src-elem",
  "evidence": { "directive": "script-src-elem", "blocked": "inline", "page": "/item/5", "count": 1 },
  "mode": "IDS", "action": "browser-blocked" }
```

- `directive`: `effective-directive` (hoặc `effectiveDirective`); thiếu thì lấy từ đầu tiên của `violated-directive`. Không khớp `^[a-z-]{1,40}$` thì là `unknown`.
- `blocked`: từ `blocked-uri` (hoặc `blockedURL`). URL `http`/`https` → chỉ giữ origin, ví dụ `https://evil.example`. Một trong `inline`, `eval`, `wasm-eval`, `data`, `blob`, `self`, `trusted-types-policy`, `trusted-types-sink` → giữ nguyên. Còn lại → `other`.
- `page`: từ `document-uri` (hoặc `documentURL`), chỉ giữ đường dẫn (bỏ query và phần `#`), tối đa 200 ký tự; không đọc được URL thì là `/`.
- Không lưu `script-sample`, `original-policy`, `referrer`, `source-file` (tối thiểu hóa dữ liệu).
- Cùng `ip`, `sid`, `blocked`, `page` trong 10 phút: tăng `evidence.count` của bản ghi cũ, không tạo bản ghi mới.

## Đường dẫn công khai ngoài `/api`

Giao diện dùng URL thật (`/item/5`, không còn `/#/item/5`). Máy tìm kiếm và trình đọc link của mạng xã hội không chạy JavaScript, nên backend phục vụ thêm các đường dẫn dưới đây; Nginx chuyển chúng sang backend, riêng `/internal/` chỉ Nginx gọi nội bộ. `{ORIGIN}` là `PUBLIC_ORIGIN`.

Header chung của nhóm này: helmet như `/api` (CSP `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, `Cross-Origin-Opener-Policy` và `Cross-Origin-Resource-Policy` là `same-origin`, `Referrer-Policy: no-referrer`), riêng ảnh `/og/...` có `Cross-Origin-Resource-Policy: cross-origin`. **Không** có `X-Robots-Tag` (trừ `/internal/og-meta`). Lỗi trả JSON như `/api`. Mọi đường dẫn tính nhóm giới hạn `seo`.

### `GET /robots.txt`

`Content-Type: text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`. Nội dung đúng như sau:

```text
# Atelier: website đồ án trên mạng thử Sepolia.
User-agent: *
Disallow: /api/
Disallow: /account
Disallow: /admin
Disallow: /login
Disallow: /register
Disallow: /portfolio
Disallow: /mine
Disallow: /support/

Sitemap: {ORIGIN}/sitemap.xml
```

`Disallow: /support/` (có `/` cuối) chặn trang từng yêu cầu hỗ trợ nhưng vẫn cho đọc trang `/support`.

### `GET /sitemap.xml`

`Content-Type: application/xml; charset=utf-8`, `Cache-Control: public, max-age=600`. Liệt kê các trang công khai rồi mọi NFT **không bị ẩn** theo `tokenId` tăng dần, tổng tối đa 50 000 URL. Không có `lastmod`, `changefreq`, `priority`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>{ORIGIN}/</loc></url>
  <url><loc>{ORIGIN}/activity</loc></url>
  <url><loc>{ORIGIN}/guide</loc></url>
  <url><loc>{ORIGIN}/support</loc></url>
  <url><loc>{ORIGIN}/about</loc></url>
  <url><loc>{ORIGIN}/terms</loc></url>
  <url><loc>{ORIGIN}/privacy</loc></url>
  <url><loc>{ORIGIN}/item/0</loc></url>
  <url><loc>{ORIGIN}/item/1</loc></url>
</urlset>
```

### `GET /og/default.png` và `GET /og/item/{tokenId}.png`

Ảnh PNG 1200×630 cho thẻ xem trước khi chia sẻ link. `Content-Type: image/png`.

- `/og/default.png`: thẻ chung của Atelier (nền tối, hình thoi xanh như favicon, không có chữ). `Cache-Control: public, max-age=86400`.
- `/og/item/{tokenId}.png`: `{tokenId}` gồm 1–20 chữ số và là số nguyên an toàn, sai dạng → 404 `NOT_FOUND`. NFT chưa có trong CSDL → 404 `NFT_NOT_FOUND`. Còn lại luôn trả 200:
  - Ảnh của NFT đặt giữa thẻ, **chỉ khi** ảnh nhúng thẳng trong metadata: `tokenURI` dạng `data:application/json`, trường `image` dạng `data:image/svg+xml` (base64 hoặc mã hóa URL), giải mã ra không quá 256 KB, và SVG qua được bước kiểm tra: chỉ dùng thẻ trong danh sách cho phép (khung `svg`, nhóm, hình cơ bản, `clipPath`, dải màu; không có ảnh lồng, `use`, `pattern`, `filter`, `mask`, chữ, `script`, `style`, DTD), tối đa 1000 thẻ, lồng sâu tối đa 24 cấp. `Cache-Control: public, max-age=600`.
  - NFT bị ẩn, ảnh trỏ ra ngoài (http, ipfs), ảnh không phải SVG, SVG không qua bước kiểm tra, không có ảnh, metadata hỏng, hoặc vẽ thất bại: trả đúng thẻ chung (cùng nội dung `/og/default.png`), `Cache-Control: public, max-age=60`.
- Ảnh NFT là đầu vào không tin cậy: hàm `mint` của MyNFT không giới hạn người gọi, ai cũng mint được NFT với metadata tùy ý. Vì vậy backend **không bao giờ** tải gì từ mạng để vẽ thẻ (chặn SSRF), chỉ nhận SVG theo danh sách cho phép (chặn ảnh "bom" giải nén và `use` lồng nhau làm cạn bộ nhớ), và vẽ trong một luồng riêng (worker): mỗi ảnh tối đa 2 giây, mỗi lúc một ảnh, hàng chờ tối đa 4; quá thời gian hoặc hàng chờ đầy thì trả thẻ chung. SVG vẽ thất bại được nhớ 10 phút để không vẽ lại liên tục (chặn SVG làm treo máy chủ).

### `GET /internal/og-meta?item={tokenId}`

Chỉ Nginx gọi, qua lệnh SSI `include` trong `index.html`, để chèn thẻ `<meta>` vào `<head>` của mọi trang HTML; Nginx không mở `/internal/` ra ngoài. Luôn trả `200`, `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`. `item` không có, sai dạng (như trên) hoặc NFT không tồn tại → thẻ chung. Mọi giá trị được thoát HTML (`&` `<` `>` `"` `'`) vì tên và mô tả NFT do người mint tự đặt (chặn stored XSS).

Các dòng theo đúng thứ tự:

```html
<meta property="og:site_name" content="Atelier">
<meta property="og:type" content="website">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:image" content="{ORIGIN}/og/{image}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{alt}">
<meta name="twitter:card" content="summary_large_image">
<meta property="og:url" content="{ORIGIN}/item/{tokenId}">
<link rel="canonical" href="{ORIGIN}/item/{tokenId}">
```

Hai dòng cuối chỉ có khi `item` trỏ tới NFT tồn tại.

| Trường hợp | `title` | `description` | `image` | `alt` |
| --- | --- | --- | --- | --- |
| Thẻ chung | `Atelier — Phòng tranh NFT` | `Phòng tranh NFT chạy trên mạng thử nghiệm Ethereum Sepolia. Đồ án môn học, không dùng tiền thật.` | `default` | `Atelier` |
| NFT có tên | `{name} · {lot} — Atelier` | Mô tả của NFT; không có thì như dòng dưới | `item/{tokenId}` | `{name} ({lot})` |
| NFT không có tên | `{lot} — Atelier` | `{lot} trên Atelier, phòng tranh NFT thử nghiệm trên mạng Ethereum Sepolia.` | `item/{tokenId}` | `{lot}` |
| NFT bị ẩn | `{lot} — Atelier` | `Nội dung NFT này đang bị ẩn trên Atelier.` | `default` | `Atelier` |

Làm sạch `name` và mô tả trước khi dùng: bỏ ký tự điều khiển và ký tự đổi chiều chữ (cùng tập ký tự bị cấm ở "Quy tắc cho chữ người dùng gửi lên"), gộp mọi khoảng trắng liên tiếp (kể cả xuống dòng) thành một dấu cách, cắt khoảng trắng hai đầu. `name` dài hơn 100 ký tự thì lấy 99 ký tự đầu thêm `…`; mô tả dài hơn 200 ký tự thì lấy 199 ký tự đầu thêm `…`. Làm sạch xong mà rỗng thì coi như không có.

## Những gì frontend vẫn đọc thẳng từ chuỗi

API không thay các giá trị riêng của từng ví và thay đổi tức thì, vì chúng không có trong event hoặc phải đúng tới từng giây:

- `proceeds(address)`: tiền chờ rút của người bán.
- Quyền approve của NFT cho sàn (`getApproved`, `isApprovedForAll`).
- Mọi giao dịch ghi (mint, niêm yết, mua, hủy, rút tiền): người dùng ký bằng MetaMask, gửi thẳng tới contract.
- Ngay sau giao dịch của chính người dùng: chủ sở hữu, `tokenURI` và listing của NFT vừa đổi (và phí, trạng thái tạm dừng của sàn sau thao tác quản trị) được đọc từ chuỗi, cho tới khi indexer đồng bộ tới khối của giao dịch đó (`syncedToBlock`, `lastSyncedBlock` hoặc `block` của sự kiện trực tiếp), tối đa 2 phút. Nhờ vậy người dùng thấy ngay kết quả của mình dù indexer còn chậm vài chục giây.

### Metadata

Frontend (cả chế độ API lẫn chế độ chuỗi) chỉ giải mã metadata nằm trong `tokenURI` dạng `data:application/json`. Metadata trỏ ra ngoài (http, ipfs) không được tải, để trình duyệt người xem không gọi tới máy chủ lạ; NFT đó hiện là "không có metadata". Tương tự, ảnh NFT chỉ hiện khi trường `image` nhúng thẳng dạng `data:image/...`; ảnh trỏ ra ngoài được thay bằng tranh dự phòng, và CSP của Nginx cũng chặn ảnh từ máy chủ ngoài.
