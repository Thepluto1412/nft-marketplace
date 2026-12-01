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
