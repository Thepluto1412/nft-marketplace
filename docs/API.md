# Hợp đồng REST API của backend

Đây là "điểm nối số 2" trong tài liệu phân công: frontend code theo tài liệu này, backend phải trả đúng như vậy. Muốn đổi thì sửa tài liệu này trước, báo cả nhóm, rồi mới sửa code.

Mọi dữ liệu đọc từ MongoDB do indexer đồng bộ từ Sepolia. API **không** gọi RPC cho từng request, **không** gửi giao dịch, **không** nhận khóa riêng.

## Quy ước chung

- Gốc đường dẫn: `/api`. Chỉ có phương thức `GET` (trừ API quản trị ở bước sau).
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
| 404 | `NOT_FOUND` | Đường dẫn không tồn tại |
| 404 | `NFT_NOT_FOUND` | `tokenId` chưa được mint |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá 10 KB |
| 500 | `INTERNAL` | Lỗi máy chủ (không kèm chi tiết) |
| 503 | `DB_UNAVAILABLE` | Mất kết nối MongoDB |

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
- `listing`: `null` nếu không có listing đang hiệu lực trong contract.
- `listing.status`: `"active"` khi người bán vẫn là chủ NFT; `"stale"` khi NFT đã đổi chủ (listing còn trong contract nhưng không mua được). API **không** trả `"unapproved"` vì không theo dõi quyền approve; frontend tự kiểm khi cần.
- `lastSale`: lần bán gần nhất qua sàn; không có thì bỏ trường này.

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

### `GET /api/nfts`

Danh sách cho trang Phòng tranh: tìm kiếm, lọc, sắp xếp, phân trang.

| Tham số | Kiểu | Mặc định | Ý nghĩa |
| --- | --- | --- | --- |
| `q` | chuỗi ≤ 64 ký tự | | Xem cách hiểu `q` bên dưới |
| `status` | `active` \| `invalid` \| `all` | `active` | `active`: có listing `active`. `invalid`: có listing `stale`. `all`: mọi NFT |
| `minWei`, `maxWei` | số nguyên ≥ 0 (chuỗi) | | Lọc theo giá listing. NFT không có listing bị loại khi có một trong hai tham số này |
| `seller` | địa chỉ | | Chỉ NFT có listing của người bán này |
| `owner` | địa chỉ | | Chỉ NFT của chủ này |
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

- `floorWei`: giá thấp nhất trong các listing `active`; `null` nếu không có.
- `volumeWei`, `salesCount`: tổng giá và số lần của mọi `ItemSold`.
- `feeBps`, `accumulatedFeesWei`, `paused`, `owner`: đọc từ contract sau mỗi vòng đồng bộ có event mới.

### `GET /api/market-events`

Sự kiện quản trị của sàn: mảng `MarketEvent`, mới nhất trước. Tham số `limit` 1–100, mặc định 20.

## Những gì frontend vẫn đọc thẳng từ chuỗi

API không thay các giá trị riêng của từng ví và thay đổi tức thì, vì chúng không có trong event hoặc phải đúng tới từng giây:

- `proceeds(address)`: tiền chờ rút của người bán.
- Quyền approve của NFT cho sàn (`getApproved`, `isApprovedForAll`).
- Mọi giao dịch ghi (mint, niêm yết, mua, hủy, rút tiền): người dùng ký bằng MetaMask, gửi thẳng tới contract.
