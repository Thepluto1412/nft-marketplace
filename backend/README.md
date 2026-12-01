# Backend sàn giao dịch NFT

Backend Node.js (CommonJS) đọc dữ liệu từ mạng Sepolia, lưu vào SQLite và cung cấp REST API cho sàn NFT.

## Yêu cầu

- Node.js >= 22.13 (sử dụng mô-đun tích hợp `node:sqlite`).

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
├── package.json          # Khai báo script và phụ thuộc (express, dotenv, ethers)
├── README.md             # Tài liệu hướng dẫn backend
├── src/
│   ├── app.js            # Khởi tạo ứng dụng Express, route /api/health, xử lý 404 và lỗi 500
│   ├── config.js         # Nạp .env, kiểm tra hợp lệ và chuẩn hóa cấu hình
│   ├── server.js         # Điểm vào chạy HTTP server và xử lý đóng kết nối an toàn
│   ├── chain/
│   │   └── abi.js        # ABI rút gọn của MyNFT và Marketplace
│   └── db/
│       ├── index.js      # Mở SQLite bằng node:sqlite, nạp schema và cung cấp hàm transaction
│       └── schema.sql    # Lược đồ các bảng đồng bộ chuỗi và nhật ký bảo mật
└── tests/
    └── health.test.js    # Kiểm thử /api/health, 404 và tính chạy lại được của schema.sql
```

## Ghi chú

- Lược đồ CSDL nằm ở `src/db/schema.sql`.
- ABI rút gọn nằm ở `src/chain/abi.js`.
- Backend chỉ đọc dữ liệu từ mạng Sepolia, không gửi giao dịch và không giữ khóa riêng.

## Indexer (đồng bộ blockchain)

- Khi chạy `npm run dev` / `npm start`, indexer chạy nền trong server, mỗi `INDEXER_INTERVAL_MS` (mặc định 15 giây) đọc event mới từ Sepolia vào CSDL.
- `npm run sync`: đồng bộ một lần tới block mới nhất rồi thoát, in số NFT và listing.
- `npm run verify`: đối chiếu từng NFT trong CSDL với `ownerOf()` và `listings()` trên contract, tại đúng block đã đồng bộ. Kết quả "khớp hoàn toàn" là bằng chứng dữ liệu API khớp chuỗi.

Cách indexer giữ dữ liệu đúng:

- Mỗi lô block ghi trong một transaction cùng `sync_state`; dừng giữa chừng thì lần sau chạy tiếp đúng chỗ.
- Event có khóa duy nhất `(tx_hash, log_index)`; bảng `nfts`, `listings` chỉ cập nhật khi event được chèn mới, nên quét lại không làm sai dữ liệu.
- Chủ NFT theo event `Transfer`, nên bắt được cả chuyển nhượng ngoài sàn; listing cũ được tính khi truy vấn (`listings.seller <> nfts.owner`).
- Chỉ đọc tới block mới nhất trừ `CONFIRMATIONS`; nếu hash block cuối đã lưu không còn khớp (chuỗi bị viết lại) hoặc đổi contract/`START_BLOCK`, indexer xóa dữ liệu chuỗi và quét lại.
- RPC từ chối khoảng block quá rộng thì tự chia đôi lô rồi thử lại.

| File | Vai trò |
| --- | --- |
| `src/chain/provider.js` | Provider chỉ-đọc tới RPC |
| `src/indexer/decode.js` | Giải mã log thành sự kiện theo ABI |
| `src/indexer/apply.js` | Ghi sự kiện và cập nhật `nfts`, `listings` |
| `src/indexer/metadata.js` | Tách tên, mô tả từ tokenURI dạng data URI (không tải URL ngoài) |
| `src/indexer/indexer.js` | Vòng đồng bộ theo lô |
| `src/indexer/cli.js`, `verify.js` | Lệnh `npm run sync`, `npm run verify` |
