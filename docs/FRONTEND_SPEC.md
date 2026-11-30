# Đặc tả thiết kế Frontend — NFT Marketplace (bản chốt v1)

> Tài liệu này là **nguồn sự thật** cho frontend. Token màu/typography chi tiết nằm ở
> `design-system/nft-marketplace/MASTER.md`; khi hai file mâu thuẫn, **file này thắng**.
> Người viết: Claude (vai trò thiết kế). Người thực thi code: Antigravity.

---

## 0. Bối cảnh ngắn

- Contract đã xong, không sửa: `MyNFT` (ERC721URIStorage, `mint(to, uri)` công khai) và `Marketplace`
  (Ownable + ReentrancyGuard + Pausable, không escrow, pull-payment, phí `feeBps` tối đa 1000).
- Frontend phục vụ **hai môn**: Lập trình Blockchain (đọc/ghi contract trực tiếp) và Ngôn ngữ kịch bản
  (sau này đọc dữ liệu qua backend Node.js/REST). Vì vậy **lớp dữ liệu phải thay được nguồn** mà không sửa UI.
- Hướng giao diện đã chốt: **B — bàn giao dịch kiểu Blur**, bảng màu **Graphite & Cobalt**, **chỉ chế độ tối**.
- Ngôn ngữ giao diện: **tiếng Việt**, giữ thuật ngữ kỹ thuật tiếng Anh khi cần (NFT, ETH, Gas, Token ID, Tx).

## 1. Nguyên tắc bắt buộc (vi phạm = không nghiệm thu)

1. **Không số liệu giả.** Mọi con số hiển thị phải đọc từ chuỗi (hoặc từ backend đọc chuỗi). Không có dữ liệu → hiện `—` và lý do, không bịa.
2. **Không ghi "Verified"/"Đã xác minh"** trừ khi `VITE_CONTRACTS_VERIFIED=true` được người dùng tự bật sau khi verify Etherscan thành công.
3. **owner() và feeBps() đọc từ contract**, không hardcode. Không hardcode phần trăm phí ở bất kỳ chuỗi văn bản nào.
4. **Lot = tokenId + 1**, hiển thị dạng `Lot 001` (3 chữ số, mono). Token ID vẫn hiện riêng ở trang chi tiết. Một hàm duy nhất `formatLot(tokenId)` dùng ở mọi nơi.
5. **Một màu nhấn duy nhất** (cobalt `--accent`). `--up/--down/--warn` chỉ cho ngữ nghĩa trạng thái, luôn kèm ký hiệu (▲ ▼ + − hoặc icon), không dùng trang trí.
6. **Mono chỉ cho số và định danh** (giá, Lot, token ID, địa chỉ, hash, block). Chữ thường dùng sans.
7. **Tiêu đề viết hoa chữ đầu câu** ("Bàn giao dịch", không "BÀN GIAO DỊCH", không "Bàn Giao Dịch"). Ngoại lệ duy nhất: nhãn cột bảng 11px uppercase.
8. **Chỉ dark mode.** Không có toggle, không có `prefers-color-scheme: light`.
9. **Ghi (write) luôn qua MetaMask của người dùng.** Frontend không bao giờ giữ khóa riêng; không đọc `.env` gốc của Hardhat.
10. Tôn trọng `prefers-reduced-motion`.

## 2. Người dùng và việc họ cần làm

| Vai trò | Nhận biết | Việc chính |
|---|---|---|
| Khách (chưa nối ví) | không có `account` | Xem bàn giao dịch, chi tiết, lịch sử, thống kê (chế độ chỉ đọc qua RPC công khai) |
| Người mua | ví ≠ seller | Lọc/sắp xếp, xem phí, **Mua ngay** |
| Người bán / chủ NFT | `ownerOf == account` | Mint, Approve → Niêm yết, Hủy niêm yết, Đổi giá (= hủy + niêm yết lại), **Rút tiền bán** |
| Chủ sàn | `account == owner()` | Đổi phí, Tạm dừng / Mở lại, **Rút phí sàn** |

## 3. Kiến trúc dữ liệu (quan trọng nhất)

### 3.1 Phân lớp

```
src/
  lib/            format.ts (formatEth, formatLot, shortAddr, timeAgo), fee.ts (tính phí bằng BigInt)
  chain/          provider.ts, contracts.ts (instance + ABI), errors.ts (giải mã lỗi), networks.ts
  data/
    types.ts      NftItem, Listing, ActivityEvent, MarketStats, ListingQuery
    DataSource.ts interface chung
    ChainDataSource.ts   đọc trực tiếp từ chuỗi bằng event (mặc định)
    ApiDataSource.ts     gọi REST backend (stub, bật bằng VITE_DATA_SOURCE=api)
    index.ts      chọn nguồn theo env
  tx/             TxProvider + useTx (máy trạng thái giao dịch)
  wallet/         WalletProvider (account, chainId, signer, switchNetwork)
  ui/             component nguyên tử (Button, Chip, Table, Skeleton, Dialog, Drawer, Toast, AddressTag, EthAmount)
  features/       desk/, item/, portfolio/, admin/, about/, activity/
```

Component **không bao giờ** gọi ethers trực tiếp để đọc; chỉ gọi `DataSource`. Ghi giao dịch đi qua `tx/`.

### 3.2 Kiểu dữ liệu (dùng chung cho cả chain và API)

```ts
type ListingStatus = 'active' | 'stale' | 'unapproved';
// active: listings().price>0 && ownerOf==seller && marketplace được approve
// stale: ownerOf != seller (NFT đã rời ví người bán) — buyItem sẽ revert StaleListing
// unapproved: còn ở ví seller nhưng đã thu hồi approve — buyItem sẽ revert ở safeTransferFrom

interface Listing { seller: string; priceWei: bigint; status: ListingStatus; listedAtBlock: number; txHash: string }
interface NftItem {
  tokenId: number; lot: string; owner: string; tokenURI: string;
  meta: { name: string; description?: string; image?: string; attributes?: {trait_type: string; value: string}[] } | null;
  metaError?: string;               // tokenURI hỏng / ipfs placeholder → hiện tranh GenerativeArt + cảnh báo nhỏ
  listing: Listing | null;
  lastSale?: { priceWei: bigint; block: number };
}
type ActivityType = 'mint' | 'list' | 'cancel' | 'sale' | 'transfer';
interface ActivityEvent { type: ActivityType; tokenId: number; from?: string; to?: string; priceWei?: bigint; txHash: string; block: number; timestamp?: number; logIndex: number }
interface MarketStats {
  activeListings: number; floorWei: bigint | null; volumeWei: bigint; salesCount: number;
  totalMinted: number; feeBps: number; accumulatedFeesWei: bigint; paused: boolean; owner: string;
  syncedToBlock: number;
}
interface ListingQuery { q?: string; minWei?: bigint; maxWei?: bigint; status?: 'active'|'all'|'invalid'; seller?: string; sort?: 'price_asc'|'price_desc'|'recent'|'lot'; page?: number; limit?: number }
```

### 3.3 `ChainDataSource` — thuật toán đọc (thay cho quét ownerOf từ 0)

Contract có event đầy đủ, nên **không quét `ownerOf` đến khi revert**:

1. `DEPLOY_BLOCK` theo mạng (Sepolia ≈ `12162692`, local = 0) đặt trong `networks.ts`.
2. Đọc log theo lô từ `fromBlock` đến `latest`: `Transfer` của MyNFT (mint = `from == 0x0`, chuyển = còn lại),
   `ItemListed`, `ListingCancelled`, `ItemSold` của Marketplace. Kích thước lô mặc định 9 000 block; nếu RPC báo lỗi
   giới hạn phạm vi thì **chia đôi lô và thử lại** (tối thiểu 500).
3. Sắp xếp theo `(block, logIndex)`, dựng trạng thái: danh sách token, chủ hiện tại, ứng viên listing (event listing cuối của mỗi token chưa bị cancel/sold), volume = tổng `ItemSold.price`, lastSale.
4. **Xác minh ứng viên** (nguồn sự thật là state, không phải event): với mỗi ứng viên gọi `listings(nft,id)`, `ownerOf(id)`,
   `getApproved(id)`, `isApprovedForAll(seller, market)` → gán `status`. Giới hạn đồng thời 6 lời gọi.
5. Đọc `feeBps()`, `accumulatedFees()`, `paused()`, `owner()` song song.
6. **Cache tăng dần**: lưu snapshot (đã serialize bigint thành string) vào `localStorage` theo khóa `chainId:marketAddress`
   cùng `syncedToBlock`. Lần sau chỉ đọc từ `syncedToBlock + 1`. Có nút "Đồng bộ lại từ đầu" ở trang About.
7. **Làm mới**: lắng nghe `provider.on('block')`, gom tối đa 1 lần / 12 giây. Sau mỗi giao dịch của chính người dùng → làm mới ngay token liên quan + stats.
8. Metadata: hỗ trợ `data:application/json;base64,`, `data:application/json,` (utf8), `https://`, `ipfs://` (qua gateway cấu hình được). Cache theo tokenURI. Timeout 6 giây. Lỗi → `metaError`, UI vẫn chạy.
9. Timestamp: `getBlock(n)` có cache, chỉ cho các event đang hiển thị (lười).

> Giới hạn cần ghi trong báo cáo: dữ liệu suy ra từ event có thể trễ 1 chu kỳ làm mới; trạng thái listing luôn được xác minh lại bằng lời gọi `view` trước khi hiển thị nút Mua, và `buyItem` vẫn tự kiểm tra trên chuỗi.

### 3.4 `ApiDataSource` — hợp đồng API đề xuất cho backend Node.js

Chốt ngay để backend (môn Ngôn ngữ kịch bản) làm đúng hình dạng này. Mọi số wei trả về dạng **chuỗi thập phân**.

| Method | Endpoint | Trả về |
|---|---|---|
| GET | `/api/listings?q&minPrice&maxPrice&status&seller&sort&page&limit` | `{ items: NftItem[], total, page, limit, syncedToBlock }` |
| GET | `/api/nfts/:tokenId` | `NftItem` |
| GET | `/api/nfts?owner=0x…` | `NftItem[]` |
| GET | `/api/nfts/:tokenId/history` | `ActivityEvent[]` |
| GET | `/api/activity?type&limit&before` | `ActivityEvent[]` |
| GET | `/api/stats` | `MarketStats` |

Endpoint bảo mật (IDS/IPS, chặn IP) thuộc backend; frontend sẽ thêm trang `/security` **sau**, không làm trong đợt này.

## 4. Kiến trúc thông tin và định tuyến (hash routing)

| Route | Tên hiển thị | Mục đích |
|---|---|---|
| `#/` | Bàn giao dịch | Bảng listing + bộ lọc + bảng kiểm tra (inspector) + luồng hoạt động |
| `#/item/:tokenId` | (tên tác phẩm) | Chi tiết, hành động theo vai trò, lịch sử |
| `#/portfolio` | Danh mục | NFT của tôi, listing của tôi, tiền bán chờ rút, Mint |
| `#/activity` | Hoạt động | Nhật ký event toàn sàn, lọc theo loại |
| `#/admin` | Quản trị | Chỉ owner thao tác được; người khác thấy chế độ chỉ đọc |
| `#/about` | Giới thiệu | Kiến trúc, địa chỉ contract, giới hạn trung thực |
| `*` | 404 | |

Giữ tương thích: `#/mine` chuyển hướng sang `#/portfolio`.

## 5. Khung ứng dụng (app shell)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◆ Atelier   Bàn giao dịch  Danh mục  Hoạt động  Quản trị*   [/ Tìm Lot, tên] │ Sepolia ● │ 0x07A4…D224 ▾ │  56px
├──────────────────────────────────────────────────────────────────────────────┤
│ Đang bán 5 │ Giá sàn 0.0005 ETH │ Khối lượng 0.012 ETH (3 lượt) │ Phí sàn 2.5% │ Đã mint 8 │ Khối #12 345 678 ● │  32px (ticker)
├──────────────────────────────────────────────────────────────────────────────┤
│ ⚠ Sàn đang tạm dừng — niêm yết và mua bị khóa. Hủy niêm yết và rút tiền vẫn hoạt động.        (chỉ khi paused) │
└──────────────────────────────────────────────────────────────────────────────┘
```

- `Quản trị*`: chỉ hiện trong nav khi `account == owner()`; route vẫn truy cập được.
- **Network pill**: chấm `--up` khi đúng mạng; chấm `--warn` + nút "Chuyển sang Sepolia" (`wallet_switchEthereumChain`, nếu chưa có thì `wallet_addEthereumChain`) khi sai mạng. Chỉ hỗ trợ Sepolia.
- **Ticker**: mọi ô có tooltip giải thích nguồn số (ví dụ "Tổng giá các event ItemSold"). Giá sàn = min giá listing `active`. Không có listing → `—`.
- Ô khối cuối có chấm nhấp nháy nhẹ mỗi khi có block mới (xem §8).
- Chưa cài MetaMask → nút ví thành "Cài MetaMask" (link), app vẫn đọc qua `VITE_READ_RPC_URL`.

## 6. Đặc tả từng trang

### 6.1 Bàn giao dịch `#/` (≥1280px: 3 cột)

```
┌ Bộ lọc 240px ┐┌──────────── Bảng 1fr ─────────────────────────────┐┌ Inspector 360px ┐
│ Trạng thái    ││ [Bảng | Lưới]   5 kết quả · đồng bộ tới #12 345 678 ││  [tranh 1:1]     │
│ ◉ Đang bán    ││ LOT  TÁC PHẨM        NGƯỜI BÁN   GIÁ ▲   NIÊM YẾT ││  Lot 003         │
│ ○ Tất cả NFT  ││ 001  ▣ Arcs No.1     0x9A…11 Bạn 0.0005  3 phút   ││  Arcs No.3       │
│ ○ Không hợp lệ││▌003  ▣ Arcs No.3     0x07…24     0.0020  1 giờ    ││  Người bán 0x07… │
│ Giá (ETH)     ││ 004  ▣ Grid No.4     0x07…24     0.0100  2 ngày   ││  Giá  0.0020 ETH │
│ [min] – [max] ││ …                                                  ││  Phí sàn (2.5%)  │
│ ☐ Chỉ của tôi ││                                                    ││   0.00005        │
│ Sắp xếp       ││                                                    ││  Người bán nhận  │
│ [Giá tăng ▾]  ││                                                    ││   0.00195        │
│ [Xóa lọc]     ││                                                    ││ [   Mua ngay   ] │
└───────────────┘└────────────────────────────────────────────────────┘│ Hoạt động gần đây│
                                                                        │ ▲ Bán Lot 002 …  │
                                                                        └──────────────────┘
```

- **Cột bảng**: Lot (mono) · Tác phẩm (thumb 40px + tên) · Người bán (AddressTag; là mình → chip "Bạn") · Giá (mono, căn phải, ETH 4 số lẻ, tooltip giá wei đầy đủ) · Niêm yết (thời gian tương đối) · Trạng thái (chỉ hiện khi khác `active`).
- Bấm tiêu đề cột để sắp xếp; mũi tên chỉ hướng. Sắp xếp/lọc lưu vào query string của hash (`#/?sort=price_asc&min=0.001`) để chia sẻ link.
- **Chọn dòng** → inspector cập nhật (không đổi trang). Double-click / `Enter` → `#/item/:id`. Dòng chọn: nền `--raised` + vạch cobalt 3px trái.
- **Chế độ lưới**: thẻ 4 cột, tranh 1:1, Lot + tên + giá; hover phóng tranh 1.03.
- **Inspector**: tranh, tên, Lot, người bán, giá, **bảng tách phí** tính bằng BigInt đúng công thức contract `fee = price * feeBps / 10000` (làm tròn xuống), nút hành động theo vai trò (xem §7.3). Phía dưới: 8 event gần nhất toàn sàn, mỗi dòng có link tx.
- **Trạng thái trống/lỗi**: đang đồng bộ lần đầu → skeleton 8 dòng + dòng trạng thái "Đang đọc event từ khối X → Y (n%)" (tiến độ thật theo lô); không có listing → minh họa nhỏ + "Chưa có tác phẩm nào được niêm yết" + nút "Vào Danh mục để niêm yết" (nếu đã nối ví); lỗi RPC → banner `--down` + nút "Thử lại".
- **Phím tắt**: `/` focus tìm kiếm, `J/K` di chuyển dòng, `Enter` mở chi tiết, `B` mở xác nhận mua dòng đang chọn, `Esc` đóng dialog/xóa tìm kiếm. Có nút `?` hiện bảng phím tắt.
- 1024–1279px: bộ lọc thành thanh chip trên bảng; inspector thành drawer phải mở khi chọn dòng.
- <768px: danh sách thẻ dọc; mua qua bottom sheet. (Desktop là ưu tiên demo; mobile chỉ cần dùng được, không vỡ.)

### 6.2 Chi tiết `#/item/:tokenId`

Hai cột: trái tranh lớn (sticky); phải:
1. Breadcrumb "Bàn giao dịch / Lot 003". Tiêu đề tên tác phẩm (Be Vietnam Pro 700, cỡ 28–40).
2. Hàng thông tin: Chủ sở hữu (AddressTag + link explorer) · Token ID (mono, nút copy) · Contract (rút gọn, copy).
3. **Bảng hành động** (§7.3), có tách phí như inspector.
4. Thuộc tính (attributes) dạng lưới chip.
5. **Lịch sử**: timeline từ event (Mint → Niêm yết → Hủy → Bán → Chuyển), mỗi mục: loại, từ/đến, giá, thời gian, link tx.
6. "Metadata gốc" có thể mở rộng: tokenURI (cắt ngắn, copy), JSON đã giải mã.
- Token không tồn tại → trang lỗi "Lot này chưa được mint" + quay lại.
- Listing `stale` → banner `--warn`: "Niêm yết này không còn hợp lệ vì NFT đã rời ví người bán. Giao dịch mua sẽ bị contract từ chối (StaleListing)." Người bán cũ thấy nút "Hủy niêm yết cũ".

### 6.3 Danh mục `#/portfolio` (cần nối ví; chưa nối → màn hình mời nối ví)

- Đầu trang: địa chỉ, số dư ETH, **Thẻ tiền bán chờ rút** (`proceeds(account)`), nút "Rút về ví" (disable khi = 0, kèm lý do).
- Tab: **Đang sở hữu** (n) · **Đang niêm yết** (n, gồm cả listing stale của mình để hủy) · **Mint mới**.
- Mỗi NFT sở hữu: nút "Niêm yết" → **dialog niêm yết 2 bước**:
  1. *Cho phép sàn chuyển NFT* — kiểm tra `getApproved`/`isApprovedForAll`; đã có thì đánh dấu xong và bỏ qua. Mặc định dùng `approve(market, tokenId)` (chỉ token này); có checkbox "Cho phép mọi NFT của tôi" → `setApprovalForAll`.
  2. *Đặt giá* — input ETH (>0, ≤18 chữ số lẻ, dùng `parseEther`), xem trước "Bạn sẽ nhận … sau phí sàn …%".
  Stepper hiển thị trạng thái từng bước (chờ ký → đang xác nhận → xong).
- Đang niêm yết: "Đổi giá" (giải thích: contract không có hàm đổi giá → thực hiện Hủy + Niêm yết lại, 2 giao dịch), "Hủy niêm yết".
- **Mint mới**: tên, mô tả, chọn 1 trong 6 mẫu GenerativeArt + seed (xem trước trực tiếp), thuộc tính tùy chọn. Tạo `data:application/json;base64,` chứa SVG nhúng (≤ 2 KB, hiện kích thước và cảnh báo gas nếu lớn). Hoặc tab "Dùng URI có sẵn" (ipfs:// hoặc https://). Mint cho chính mình. Sau khi xác nhận → toast có nút "Niêm yết ngay".

### 6.4 Quản trị `#/admin`

- Không phải owner → mọi thông số hiện chỉ đọc + ghi chú "Chỉ ví chủ sàn (0x…) thao tác được".
- Thẻ **Phí sàn**: giá trị hiện tại (bps và %), input bps 0–1000 + slider, xem trước "Bán 0.01 ETH → phí …, người bán nhận …". Vượt 1000 → báo lỗi tại chỗ (không đợi revert).
- Thẻ **Phí tích lũy**: `accumulatedFees`, nút "Rút phí về ví owner".
- Thẻ **Trạng thái sàn**: Đang hoạt động / Đang tạm dừng; nút Tạm dừng / Mở lại với dialog xác nhận nêu rõ chức năng nào bị khóa (chỉ listItem, buyItem).
- Thẻ **Contract**: địa chỉ MyNFT, Marketplace, owner, link explorer; dòng "Mã nguồn đã verify" chỉ khi `VITE_CONTRACTS_VERIFIED=true`.
- Nhật ký quản trị: event `FeeUpdated`, `FeesWithdrawn`, `Paused`, `Unpaused`.

### 6.5 Hoạt động `#/activity`

Bảng toàn bộ event, lọc theo loại (chip: Mint, Niêm yết, Hủy, Bán, Chuyển), phân trang 25/lần ("Tải thêm"). Cột: Loại (icon + màu ngữ nghĩa) · Lot · Giá · Từ · Đến · Thời gian · Tx.

### 6.6 Giới thiệu `#/about`

Sơ đồ kiến trúc (React ↔ MetaMask ↔ Marketplace/MyNFT; đường đọc qua RPC/event hoặc backend), luồng mua bán 5 bước, quyết định thiết kế (không escrow, pull-payment, checks-effects-interactions, kiểm tra stale), **giới hạn trung thực** (không đấu giá, không hết hạn listing, không mua hàng loạt, listing cũ có thể tồn tại), địa chỉ contract, nguồn dữ liệu đang dùng (chain/api), nút đồng bộ lại cache.

## 7. Giao dịch (write path)

### 7.1 Máy trạng thái `useTx`

`idle → preflight → awaiting_signature → pending(hash) → confirmed(block) | failed(reason) | rejected`

- **preflight**: gọi `contract.fn.staticCall(...)` trước khi mở MetaMask để bắt lỗi sớm (ví dụ sàn đang pause, listing stale) và hiện thông báo tiếng Việt thay vì để MetaMask báo "may fail".
- Trạng thái hiện **tại chỗ** (trong nút/bảng hành động) **và** toast. Toast pending có link tx (Etherscan Sepolia; local chỉ hiện hash rút gọn).
- Sau `confirmed`: làm mới token liên quan, stats, proceeds; toast thành công có hành động tiếp theo hợp lý.
- `aria-live="polite"` cho vùng trạng thái giao dịch.

### 7.2 Bảng giải mã lỗi (dùng `Interface.parseError` trên ABI của cả hai contract + OZ errors)

| Lỗi | Thông báo |
|---|---|
| `PriceZero` | Giá phải lớn hơn 0. |
| `NotOwner` | Bạn không sở hữu NFT này. |
| `NotApproved` | Sàn chưa được cho phép chuyển NFT này. Hãy thực hiện bước Cho phép trước. |
| `AlreadyListed` | NFT này đã được bạn niêm yết. Muốn đổi giá, hãy hủy rồi niêm yết lại. |
| `NotListed` | NFT này hiện không được niêm yết. |
| `NotSeller` | Chỉ người niêm yết mới hủy được. |
| `WrongPayment` | Số ETH gửi không khớp giá niêm yết (giá có thể vừa thay đổi). |
| `StaleListing` | Niêm yết không còn hợp lệ: NFT đã rời ví người bán. |
| `CannotBuyOwnItem` | Bạn không thể mua NFT của chính mình. |
| `NoProceeds` | Bạn chưa có tiền bán để rút. |
| `NoFees` | Chưa có phí sàn để rút. |
| `FeeTooHigh` | Phí tối đa là 1000 bps (10%). |
| `TransferFailed` | Chuyển ETH thất bại. |
| `EnforcedPause` | Sàn đang tạm dừng. |
| `OwnableUnauthorizedAccount` | Chỉ chủ sàn được thực hiện. |
| `ERC721InsufficientApproval` | Người bán đã thu hồi quyền của sàn, không thể mua. |
| `ReentrancyGuardReentrantCall` | Giao dịch bị chặn do gọi lặp. |
| `ACTION_REJECTED` / code 4001 | Bạn đã hủy ký giao dịch. (không phải lỗi đỏ, dùng toast trung tính) |
| `INSUFFICIENT_FUNDS` | Số dư không đủ trả giá + phí gas. |
| sai chainId | Ví đang ở mạng khác. Hãy chuyển sang … |
| khác | "Giao dịch thất bại" + chi tiết kỹ thuật thu gọn |

### 7.3 Nút hành động theo vai trò (inspector + trang chi tiết)

| Điều kiện | Hiển thị |
|---|---|
| Chưa nối ví | "Nối ví để mua" |
| Sai mạng | "Chuyển sang Sepolia" (`--warn`) |
| Sàn pause | Nút Mua disable + "Sàn đang tạm dừng" |
| Listing `active`, ví ≠ seller | **Mua ngay · 0.0020 ETH** → dialog xác nhận (giá, phí, số dư sau) |
| Listing `active`, ví = seller | "Hủy niêm yết" + "Đổi giá" |
| Listing `stale` / `unapproved` | Nút Mua disable + lý do; seller thấy "Hủy niêm yết cũ" |
| Không listing, ví = owner | "Niêm yết" |
| Không listing, ví ≠ owner | "Chưa được niêm yết" (chữ muted) |
| Số dư < giá | Nút disable + "Số dư không đủ" |

## 8. Hệ thống thị giác

- **Màu**: đúng token trong MASTER.md (`--bg #0D0F12`, `--panel #14181D`, `--raised #1C2127`, `--line #272E36`, `--text #ECEFF4`, `--muted #94A0B0`, `--accent #6E8BFF`, `--accent-hover #8AA2FF`, `--on-accent #0B1022`, `--up #52D6A0`, `--down #FF7B7B`, `--warn #F5C26B`). Thêm `--accent-soft: rgb(110 139 255 / .12)` cho nền dòng chọn/chip; `--overlay: rgb(5 6 8 / .72)` cho backdrop.
- **Chữ** (sửa 01/12/2026): **Be Vietnam Pro** cho toàn bộ UI và tiêu đề (400/500/600/700), JetBrains Mono + `tabular-nums` cho số/định danh. **Bỏ Instrument Sans và Fraunces**: Instrument Sans không có subset tiếng Việt (trình duyệt mượn font hệ thống cho từng chữ có dấu), Fraunces dựng sai dấu chồng (thấy "số ́ 04", "điề ̀u" khi kiểm thử). Tiêu đề trang chi tiết và wordmark dùng Be Vietnam Pro 600–700 với letter-spacing âm nhẹ (-0.01em). Thang: 12 / 13 (bảng) / 14 (thân) / 16 / 20 / 28 / 40.
- **Lưới**: 4px. Padding ô bảng 10×12. Chiều cao dòng bảng 52px (có thumb). Bo góc: 6px (input, chip, nút), 10px (panel, dialog).
- **Độ sâu**: phẳng, phân lớp bằng nền + viền 1px. Bóng chỉ cho lớp nổi (dialog, drawer, toast, menu): `0 12px 32px rgb(0 0 0 / .45)`.
- **Icon**: lucide-react, 16px trong bảng/nút, 20px tiêu đề, stroke 1.75.
- **Chip trạng thái**: Đang bán (viền accent), Không hợp lệ (nền warn 12% + chữ warn), Đã bán (up), Đã hủy (muted). Loại event dùng icon riêng: Mint ✦, Niêm yết ◆, Hủy ✕, Bán ▲, Chuyển →.
- **GenerativeArt**: giữ như MASTER.md (nền bone #E7E3D8 — là "giấy" của tác phẩm, tương phản tốt trên nền tối). Tranh dùng `image` trong metadata nếu tải được; lỗi → GenerativeArt theo tokenId.

## 8b. Phụ lục từ skill thiết kế (ui-ux-pro-max + frontend-design, 01/12/2026)

Đã chạy `ui-ux-pro-max --design-system "NFT marketplace trading terminal dark"`: gợi ý chung là Cyberpunk (neon tím/vàng, Orbitron/Exo 2, glow, glitch, bố cục landing). **Không áp dụng**: trái hướng B + bảng màu đã chốt; Orbitron/Exo 2 không phù hợp tiếng Việt; neon/glow đã bị cấm ở §8. Chỉ giữ các quy tắc dưới đây.

**Điểm nhấn duy nhất (frontend-design: "spend your boldness in one place").** Mọi thứ quanh nó yên tĩnh, kỷ luật. Điểm nhấn của sàn là **tác phẩm**: tranh nền bone trong inspector chiếm trọn chiều rộng cột 360px, sát mép, là mảng sáng duy nhất trên nền graphite. Không thêm gradient, khung trang trí hay bóng quanh tranh.

**Tránh các dấu hiệu "giao diện tự sinh"** (frontend-design):
- Không nhãn eyebrow viết hoa trên mỗi tiêu đề (tiêu đề cột bảng 11px là ngoại lệ duy nhất, vì nó là cấu trúc dữ liệu).
- Không ghép thông tin bằng dấu chấm giữa "A · B · C"; dùng cột/nhãn rõ ràng. Không gắn "→" vào chữ trên nút/link.
- Không đánh số 01/02/03 trang trí. Lot là dữ liệu thật nên được phép.
- Không chặt mọi thứ thành thẻ bo góc giống hệt nhau có bóng mờ. Bàn giao dịch dùng bảng + đường kẻ; bo góc phân cấp theo §8 (6px điều khiển, 10px panel).
- Mono chỉ cho số/định danh (§1), không dùng cho nhãn nhỏ.

**Chuyển động có chủ đích** (frontend-design + ui-ux-pro-max): chỉ **một** khoảnh khắc tự động có dàn dựng, là lúc đồng bộ lần đầu xong thì các dòng bảng hiện lần lượt (stagger 20ms, tối đa 12 dòng, fade + 6px, easing chuẩn, **không dùng `back.out`/overshoot trên bảng dữ liệu**). Mọi chuyển động khác phải là phản hồi cho hành động người dùng hoặc sự kiện chuỗi thật (chọn dòng, mở drawer, giá đổi, event mới, tx xác nhận). **Bỏ** hiệu ứng đếm số ở ticker (§9) vì chỉ để trang trí.

**Chữ trên giao diện** (frontend-design): động từ rõ việc, giữ nguyên tên hành động suốt luồng ("Niêm yết" → toast "Đã niêm yết"; "Mua ngay" → "Đã mua Lot 003"). Lỗi nói rõ chuyện gì xảy ra và cách sửa, không xin lỗi, không mơ hồ. Trạng thái trống luôn kèm một hành động tiếp theo.

**Quy tắc UX bắt buộc** (ui-ux-pro-max, mức High):
- Link "Bỏ qua tới nội dung chính" ở đầu trang (skip link), hiện khi focus.
- Thứ tự Tab khớp thứ tự thị giác; mọi thao tác làm được không cần chuột; focus ring 2px `--accent` offset 2px trên mọi điều khiển, kể cả trong dialog/drawer.
- Giữ chỗ cố định cho nội dung bất đồng bộ (chip trạng thái, số đếm, tranh `aspect-ratio: 1`, skeleton cùng kích thước thật) để CLS < 0.1.
- Font tải với `font-display: swap` và fallback có số đo gần giống (`system-ui`).
- Thông báo cập nhật trực tiếp: **một** vùng `role="status" aria-atomic="true"` với câu có ngữ cảnh ("Lot 003 vừa được bán với giá 0.002 ETH"), không đọc số trơn, không biến mọi badge thành live region.
- Bảng ở màn hẹp: chuyển sang danh sách thẻ (§6.1), không để bảng tràn ngang trang.
- Mọi phần tử bấm được có `cursor: pointer` và trạng thái hover 120–200ms; icon dùng lucide SVG, không emoji.

**Checklist trước khi bàn giao** (ui-ux-pro-max): kiểm ở 375 / 768 / 1024 / 1440px; focus nhìn thấy; reduced-motion; không icon emoji; không có chuyển trạng thái tức thời 0ms ở điều khiển; tương phản chữ ≥ 4.5:1.

## 9. Chuyển động (để giao diện "có hồn" mà không lòe loẹt)

Easing chuẩn `cubic-bezier(0.16, 1, 0.3, 1)`. Tất cả tắt khi `prefers-reduced-motion: reduce`.

| Hiệu ứng | Chi tiết |
|---|---|
| Chuyển trang | View Transitions API, fade + dịch 4px, 200ms; fallback CSS |
| Dòng bảng lần đầu | stagger 20ms/dòng, tối đa 12 dòng, fade + 6px |
| Chọn dòng | vạch cobalt trượt theo dòng (transform), 180ms |
| Giá thay đổi khi làm mới | nền ô nháy `--up`/`--down` 14% → 0 trong 900ms, kèm ▲/▼ cạnh giá 3 giây |
| Event mới | dòng trượt vào đầu luồng hoạt động 220ms + chấm accent pulse 1 lần |
| Khối mới | chấm cạnh số khối pulse 600ms |
| Số thống kê | ~~đếm lên~~ bỏ (xem §8b); chỉ nháy nền nhẹ như ô giá khi giá trị đổi |
| Skeleton | shimmer 1.2s, cùng kích thước nội dung thật (không nhảy layout) |
| Inspector/drawer | trượt 220ms; dialog scale .98→1 + fade 180ms |
| Nút | hover 120ms, nhấn scale .98 |
| Giao dịch | thanh tiến độ không xác định trong nút khi pending; dấu ✓ vẽ nét 300ms khi confirmed |
| Thẻ lưới | hover tranh scale 1.03, 250ms |

Không dùng: parallax, glow/neon, gradient trang trí, nghiêng 3D, confetti.

## 10. Khả năng tiếp cận

Tương phản AA; focus ring 2px `--accent` offset 2px (chỉ `:focus-visible`); toàn bộ thao tác làm được bằng bàn phím; bảng dùng `<table>` thật với `aria-sort`; dialog có focus trap + `Esc`; vùng nhấn tối thiểu 32px desktop, 44px mobile; số tiền có `title` chứa giá wei đầy đủ; thông báo giao dịch qua `aria-live`.

## 11. Từ vựng thống nhất

Niêm yết · Hủy niêm yết · Mua ngay · Giá sàn (floor) · Khối lượng (volume) · Phí sàn · Tiền bán chờ rút · Rút về ví · Cho phép (approve) · Chủ sở hữu · Người bán · Lot · Tác phẩm · Tạm dừng / Mở lại · Không hợp lệ (stale/unapproved) · Đồng bộ tới khối.

## 12. Kịch bản demo khi bảo vệ (chạy trên Sepolia với MetaMask, bộ sưu tập đã seed bằng `scripts/seed.js --network sepolia`)

Chuẩn bị: hai ví MetaMask thử trên Sepolia, mỗi ví có ít SepoliaETH từ faucet. Ví #1 là ví deploy (owner sàn), ví #2 là người mua.

1. Mở app khi chưa nối ví → vẫn thấy bàn giao dịch (chỉ đọc).
2. Nối ví #1 (owner) → nav hiện "Quản trị".
3. Danh mục → Mint tác phẩm mới → Niêm yết (thấy 2 bước Approve + List).
4. Trong MetaMask đổi sang ví #2 → chọn tác phẩm → xem tách phí → Mua → thấy event mới trượt vào, giá sàn/khối lượng đổi.
5. Đổi lại ví #1 → Danh mục → Rút tiền bán.
6. **Listing cũ**: ví #1 niêm yết một tác phẩm rồi chuyển NFT đó sang ví #2 ngoài sàn (MetaMask → NFT → Gửi, hoặc Etherscan → Write Contract → `transferFrom`) → bàn giao dịch hiện "Không hợp lệ", nút Mua bị khóa với lý do → minh họa kiểm tra `StaleListing`.
7. Quản trị: đổi phí (ví dụ 1000 → 500) (bảng tách phí cập nhật ngay), Tạm dừng → banner vàng, nút Mua khóa; Mở lại; Rút phí.
8. Thử mua NFT của chính mình → thông báo `CannotBuyOwnItem` tiếng Việt (bắt ở preflight).

## 12b. Hiện trạng code (kiểm tra ngày 01/12/2026) và quyết định

Bản hiện tại build được, token màu đã đúng, bố cục Explore đã gần hướng B. Nhưng có lỗi nghiêm trọng:

| # | Lỗi | Vị trí | Hậu quả |
|---|---|---|---|
| 1 | `buyItem(token.owner, …)` truyền địa chỉ ví thay vì địa chỉ MyNFT | `pages/NftDetail.tsx:125` | Mua từ trang chi tiết **luôn revert** NotListed |
| 2 | Đọc `parsed.args[1]/[2]/[3]` sai vị trí (ItemListed, ItemSold, ListingCancelled) | `services/contracts.ts` ~:151, :447, :462, :477, :534, :548, :585 | Lịch sử, ticker, khối lượng rỗng hoặc sai; Lot rác |
| 3 | Chỉ đọc event 12–20k block gần nhất | `services/contracts.ts` | Mất toàn bộ lịch sử từ lúc deploy |
| 4 | Không phát hiện listing cũ (stale) | `services/contracts.ts:207` | Hiện nút Mua rồi revert StaleListing |
| 5 | Quét `ownerOf` 0→59, dừng ở lỗi đầu tiên; ~180 RPC call / 14 giây | `services/contracts.ts:179-262` | Chậm, mất dữ liệu khi RPC chập chờn |
| 6 | Mint dùng `myTokens.length` làm tokenId | `pages/Mine.tsx` | Metadata/tranh sai token |
| 7 | Không rebuild provider/signer khi `chainChanged` | `context/WalletContext.tsx:142` | ethers v6 lỗi "network changed" |
| 8 | Số giả: phí fallback 2.5%, gas "~0.00018", "khối lượng tích lũy" chỉ cộng 12 event, text "Khoản phí 2.5%" | `useMarketplaceConfig.ts`, `contracts.ts:384-421`, `Explore.tsx:190`, `Admin.tsx:240` | Vi phạm §1 |
| 9 | Giải mã lỗi bằng so chuỗi `err.message` | `config.ts:66-84` | Bỏ sót lỗi, thiếu lỗi ERC721 |
| 10 | Tính giá/phí bằng `Number(wei)/1e18` | `Explore.tsx:295,660` | Sai số làm tròn |
| 11 | Fraunces dùng tràn lan; favicon màu vermilion cũ; nhãn uppercase | nhiều file | Lệch §1, §8 |

**Quyết định:** giữ `ToastContext`, ABI, `Banner`, ý tưởng `useTx`, `GenerativeArt` (nền bone là chủ ý — "giấy" của tác phẩm);
**viết lại** `services/contracts.ts` thành `chain/` + `data/` theo §3, tách `Explore/Mine/NftDetail` (600–770 dòng mỗi file) thành `features/*`;
xóa `components/NftCard.tsx` (không dùng); thêm `frontend/dist` vào `.gitignore`.

## 13. Ngoài phạm vi đợt này

Đấu giá, hết hạn listing, mua hàng loạt, offer/bid, chế độ sáng, đa bộ sưu tập, trang `/security` (chờ backend), đăng nhập.

## 14. Tiêu chí nghiệm thu

- `npm run build` sạch lỗi TypeScript; không cảnh báo console khi chạy demo §12.
- Mọi mục §1 đạt; tìm kiếm toàn mã không còn chuỗi `Verified`, `%` phí hardcode, hay dữ liệu giả.
- Demo §12 chạy trọn vẹn trên Sepolia với 2 ví MetaMask.
- Đổi `VITE_DATA_SOURCE=api` không làm vỡ build (ApiDataSource tồn tại, có thể chưa có server).
- Lighthouse Accessibility ≥ 90 trên trang Bàn giao dịch.
