# Backend sàn giao dịch NFT

Backend Node.js (CommonJS) đọc dữ liệu từ mạng Sepolia, lưu vào MongoDB và cung cấp REST API cho sàn NFT.

## Yêu cầu

- Node.js >= 22.13.
- MongoDB (máy cá nhân: dịch vụ MongoDB chạy tại `127.0.0.1:27017`; hoặc MongoDB Atlas). Đặt `MONGO_URL` và `MONGO_DB` trong `.env`.

## Cài đặt và chạy

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Chạy ở chế độ sản phẩm:

```bash
npm start
```

## Kiểm thử

```bash
npm test
```

## Cấu trúc thư mục

```text
backend/
├── .env.example          # Mẫu biến môi trường và chú thích
├── package.json          # Khai báo script và phụ thuộc (express, dotenv, ethers, mongodb)
├── README.md             # Tài liệu hướng dẫn backend
├── src/
│   ├── app.js            # Ứng dụng Express, route /api/health, xử lý 404 và lỗi
│   ├── config.js         # Nạp .env, kiểm tra hợp lệ và chuẩn hóa cấu hình
│   ├── server.js         # Điểm vào: kết nối MongoDB, chạy HTTP server và indexer nền
│   ├── chain/
│   │   ├── abi.js        # ABI rút gọn của MyNFT và Marketplace
│   │   └── provider.js   # Provider chỉ-đọc tới RPC
│   ├── db/
│   │   ├── index.js      # Kết nối MongoDB, tạo index, ghi chế độ bảo vệ ban đầu
│   │   └── collections.js# Thiết kế các collection và index
│   └── indexer/          # Đồng bộ blockchain (xem mục Indexer)
└── tests/
    ├── helpers/mongo.js  # Database kiểm thử tạm, tự xóa
    ├── health.test.js    # /api/health, 404, lỗi 400/413, index
    └── indexer.test.js   # Indexer trên chuỗi giả trong bộ nhớ
```

## Ghi chú

- Lược đồ CSDL nằm ở `src/db/collections.js`.
- ABI rút gọn nằm ở `src/chain/abi.js`.
- Backend chỉ đọc dữ liệu từ mạng Sepolia, không gửi giao dịch và không giữ khóa riêng.

## Indexer (đồng bộ blockchain)

- Khi chạy `npm run dev` / `npm start`, indexer chạy nền trong server, mỗi `INDEXER_INTERVAL_MS` (mặc định 15 giây) đọc event mới từ Sepolia vào CSDL.
- `npm run sync`: đồng bộ một lần tới block mới nhất rồi thoát, in số NFT và listing.
- `npm run verify`: đối chiếu từng NFT trong CSDL với `ownerOf()` và `listings()` trên contract, tại đúng block đã đồng bộ. Kết quả "khớp hoàn toàn" là bằng chứng dữ liệu API khớp chuỗi.

Cách indexer giữ dữ liệu đúng:

- Mỗi event có khóa duy nhất `(txHash, logIndex)`; ghi lại event đã có không tạo bản trùng.
- MongoDB chạy đơn lẻ không có transaction, nên mọi cập nhật `nfts`, `listings` đều kèm điều kiện vị trí: `pos = blockNumber * 1e6 + logIndex` của event phải lớn hơn `pos` đang lưu. Quét lại hay dừng giữa chừng rồi chạy lại đều cho cùng kết quả.
- Tiến độ (`sync_state.lastBlock`) chỉ lưu sau khi cả lô đã ghi xong.
- Listing đã hủy hoặc đã bán giữ lại với `active: false` cùng `pos`, để event cũ quét lại không làm listing sống lại.
- Chủ NFT theo event `Transfer`, nên bắt được cả chuyển nhượng ngoài sàn; listing cũ là listing `active` có `seller` khác `owner` hiện tại.
- Chỉ đọc tới block mới nhất trừ `CONFIRMATIONS`; nếu hash block cuối đã lưu không còn khớp (chuỗi bị viết lại) hoặc đổi contract/`START_BLOCK`, indexer xóa dữ liệu chuỗi và quét lại.
- RPC từ chối khoảng block quá rộng thì tự chia đôi lô rồi thử lại.

## Kiểm thử và MongoDB

`npm test` dùng MongoDB thật (mặc định `mongodb://127.0.0.1:27017`, đổi bằng biến `TEST_MONGO_URL`). Mỗi bộ kiểm thử tạo một database `nft_test_<ngẫu nhiên>` và xóa sau khi chạy, không đụng tới database thật. Máy không có MongoDB thì các ca được bỏ qua kèm lý do.

| File | Vai trò |
| --- | --- |
| `src/chain/provider.js` | Provider chỉ-đọc tới RPC |
| `src/indexer/decode.js` | Giải mã log thành sự kiện theo ABI |
| `src/db/collections.js` | Mô tả các collection, tạo index (unique, TTL) |
| `src/indexer/apply.js` | Ghi sự kiện và cập nhật `nfts`, `listings` có điều kiện vị trí |
| `src/indexer/metadata.js` | Tách tên, mô tả từ tokenURI dạng data URI (không tải URL ngoài) |
| `src/indexer/indexer.js` | Vòng đồng bộ theo lô |
| `src/indexer/cli.js`, `verify.js` | Lệnh `npm run sync`, `npm run verify` |

## REST API

Mọi endpoint chỉ đọc MongoDB (chi tiết trong `docs/API.md`):

- `GET /api/health` — Trạng thái dịch vụ, block đã đồng bộ, chế độ IDS/IPS, trạng thái indexer
- `GET /api/config` — Cấu hình runtime cho frontend (mạng, địa chỉ hợp đồng, cờ tính năng)
- `GET /api/nfts` — Tìm kiếm, lọc, sắp xếp, phân trang danh sách NFT
- `GET /api/nfts/:tokenId` — Chi tiết một NFT theo `tokenId`
- `GET /api/nfts/:tokenId/history` — Lịch sử hoạt động của một NFT
- `GET /api/owners/:address/nfts` — Danh sách NFT thuộc một địa chỉ ví
- `GET /api/activity` — Hoạt động gần đây toàn sàn
- `GET /api/stats` — Thống kê tổng quan của sàn và bộ sưu tập
- `GET /api/market-events` — Sự kiện quản trị sàn (`FeeUpdated`, `FeesWithdrawn`, `Paused`, `Unpaused`)
- `GET /api/stream` — Luồng sự kiện trực tiếp theo chuẩn Server-Sent Events (SSE)
- `GET /api/auth/captcha` — Cấp bài toán chống máy (proof-of-work) cho đăng ký hoặc đăng nhập
- `POST /api/auth/register` — Đăng ký tài khoản bằng tên đăng nhập và mật khẩu
- `POST /api/auth/login` — Đăng nhập bằng tên đăng nhập và mật khẩu
- `POST /api/auth/siwe/nonce` — Cấp nonce và thông điệp EIP-4361 (SIWE) cho ví
- `POST /api/auth/siwe/verify` — Xác minh chữ ký ví EIP-4361 và tạo phiên đăng nhập
- `POST /api/auth/logout` — Đăng xuất và xóa cookie phiên
- `GET /api/me` — Lấy thông tin tài khoản đang đăng nhập
- `DELETE /api/me` — Xóa vĩnh viễn tài khoản, phiên và bộ đếm đăng nhập sai
- `GET /api/support/tickets` — Danh sách yêu cầu hỗ trợ của tài khoản đang đăng nhập
- `POST /api/support/tickets` — Tạo yêu cầu hỗ trợ mới
- `GET /api/support/tickets/:id` — Chi tiết một yêu cầu hỗ trợ của tài khoản đang đăng nhập
- `POST /api/support/tickets/:id/messages` — Gửi tin nhắn phản hồi vào yêu cầu hỗ trợ
- `POST /api/support/tickets/:id/close` — Đóng yêu cầu hỗ trợ
- `GET /api/reports` — Danh sách báo cáo NFT vi phạm của tài khoản đang đăng nhập
- `POST /api/reports` — Gửi báo cáo NFT vi phạm
- `GET /api/admin/tickets` — Danh sách yêu cầu hỗ trợ cho quản trị viên (lọc, phân trang)
- `GET /api/admin/tickets/:id` — Chi tiết yêu cầu hỗ trợ kèm thông tin người gửi (quản trị viên)
- `POST /api/admin/tickets/:id/messages` — Trả lời yêu cầu hỗ trợ (quản trị viên)
- `POST /api/admin/tickets/:id/close` — Đóng yêu cầu hỗ trợ (quản trị viên)
- `GET /api/admin/reports` — Danh sách báo cáo NFT vi phạm cho quản trị viên (lọc, phân trang)
- `POST /api/admin/reports/:id/resolve` — Xử lý báo cáo bằng ẩn NFT hoặc bỏ qua (quản trị viên)
- `GET /api/admin/hidden` — Danh sách NFT đang bị ẩn (quản trị viên)
- `POST /api/admin/hidden` — Ẩn trực tiếp một NFT khỏi giao diện (quản trị viên)
- `DELETE /api/admin/hidden/:tokenId` — Bỏ ẩn một NFT (quản trị viên)
- `POST /api/csp-report` — Nhận báo cáo vi phạm CSP từ trình duyệt
- `GET /robots.txt` — Quy tắc thu thập dữ liệu cho máy tìm kiếm
- `GET /sitemap.xml` — Sơ đồ các trang công khai và danh sách NFT chưa bị ẩn
- `GET /og/default.png` — Ảnh thẻ chia sẻ mặc định (1200×630)
- `GET /og/item/{tokenId}.png` — Ảnh thẻ chia sẻ cho một NFT (1200×630)
- `GET /internal/og-meta?item={tokenId}` — Đoạn thẻ meta Open Graph/Twitter nội bộ (chỉ Nginx gọi)

Giới hạn tốc độ và header: xem `docs/API.md`.
