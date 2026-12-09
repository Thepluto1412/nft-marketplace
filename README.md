# NFT Marketplace (Đề tài 13 - Lập trình Blockchain)

Sàn giao dịch NFT đơn giản bằng Solidity 0.8.24, Hardhat 2.x và OpenZeppelin v5.

## Cấu trúc

```
contracts/        MyNFT.sol (ERC-721), Marketplace.sol
contracts/mocks/  Attackers.sol (contract tấn công, chỉ dùng cho test)
test/             38 test: MyNFT, Marketplace, buy/fees, pause/security
scripts/          deploy.js, demo.js
metadata/         nft-0.json (mẫu metadata ERC-721 để upload IPFS)
deployments/      địa chỉ contract theo từng mạng
```

## Tính năng

### Hợp đồng thông minh (trên chuỗi)

- `MyNFT.mint(to, uri)`: mint NFT kèm metadata.
- `Marketplace.listItem / cancelListing / buyItem`: đăng bán, hủy, mua bằng ETH.
- Phí sàn mặc định 2.5% trong mã hợp đồng (`setFee`, tối đa 10%), tiền bán theo mô hình pull-payment
  (`withdrawProceeds`, `withdrawFees`).
- `pause / unpause` chặn `listItem` và `buyItem`; hủy bán và rút tiền vẫn hoạt động.

### Website, tài khoản, bảo mật và vận hành (ngoài chuỗi)

- **Tài khoản, đăng nhập liên kết và xác thực 2 lớp (2FA):** hỗ trợ đăng nhập bằng ví (SIWE theo
  chuẩn EIP-4361), tên đăng nhập và mật khẩu, hoặc tài khoản liên kết **Google / GitHub** (OAuth 2.0
  có kiểm tra `state` + cookie chống giả mạo và hỗ trợ liên kết/gỡ liên kết với tài khoản sẵn có;
  nút nào chưa khai báo khóa trên máy chủ sẽ tự ẩn). Phiên đăng nhập dùng cookie `atelier_sid`
  (`HttpOnly`, `SameSite=Strict`, thời hạn 7 ngày); quyền quản trị được xác định động theo ví chủ
  hợp đồng `Marketplace`. 2FA (TOTP kèm 8 mã khôi phục dùng một lần, khóa bí mật mã hóa AES-256-GCM)
  áp dụng được cho các tài khoản đăng nhập trên website.
- **Email, quên mật khẩu và KYC mức 1 (OTP qua email):** tùy chọn cho cả tài khoản mật khẩu, ví và
  tài khoản liên kết (không chặn luồng KYC 18+). Mã OTP 6 số có hạn 10 phút, dùng một lần (tối đa 5
  lần sai); khi xác minh xong sẽ gắn huy hiệu *"KYC mức 1"*. Tài khoản mật khẩu đã xác minh email có
  thể dùng tính năng quên mật khẩu (`/forgot-password`, token dùng một lần hạn 15 phút, tự đăng xuất
  mọi phiên cũ). Mặc định chạy ở chế độ **mô phỏng** (`EMAIL_PROVIDER=mock`, hiển thị mã thử trên
  giao diện, không gửi mail thật) và hỗ trợ chuyển sang gửi qua Resend (`EMAIL_PROVIDER=resend`).
- **Xác minh độ tuổi KYC 18+ (mô phỏng):** chỉ áp dụng cho tài khoản ví (gửi họ tên, ngày sinh tính
  tuổi theo giờ Việt Nam UTC+7 và ảnh JPEG tối đa 900 KB, giao diện tự nén ảnh trước khi gửi). Quản
  trị viên duyệt, từ chối hoặc thu hồi; ảnh và hồ sơ chờ duyệt (`kyc_documents`) bị xóa khi duyệt,
  từ chối/thu hồi, không đủ 18 tuổi, rút hồ sơ hoặc xóa tài khoản. Có thể tắt qua
  `DISABLED_FEATURES=kyc`.
  - Lưu ý: KYC là **mô phỏng** và **chỉ website chặn** việc đúc, niêm yết, mua (niêm yết của ví chưa
    xác minh hiển thị *"Chờ xác minh"*); người gọi thẳng hợp đồng trên chuỗi vẫn giao dịch được.
  - **Không dùng giấy tờ thật** khi thử nghiệm (bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP).
- **Quản lý người dùng và khóa ví:** quản trị viên có thể khóa, mở khóa hoặc xóa tài khoản (trừ ví
  chủ sàn). Khi khóa tài khoản ví, phiên đăng nhập bị thu hồi, website chặn đúc/niêm yết/mua mới và
  niêm yết đang mở hiện *"Tạm ngừng bán"* (hủy bán và rút tiền vẫn hoạt động; khóa ví chỉ có hiệu
  lực trên website). Ngoài ra có chức năng hỗ trợ (ticket), báo cáo vi phạm và ẩn/bỏ ẩn NFT trên
  giao diện.
- **WAF (IDS/IPS) và trang giám sát an ninh (`/admin/security`):** tường lửa ứng dụng kiểm tra các
  mẫu tấn công `SQLI`, `XSS`, `TRAV`, `NOSQL`, `PROBE`, `SCAN`, kết hợp kiểm tra `Origin` chống
  CSRF, giới hạn tần suất (rate limit) và các header bảo mật/CSP. Hỗ trợ chuyển trực tiếp giữa chế
  độ **IDS** (ghi cảnh báo; đường dẫn dò quét nhạy cảm trả `404`) và **IPS** (chặn và tự khóa IP
  10 phút sau 5 lần vi phạm trong 10 phút). Trang giám sát hiển thị cảnh báo, thống kê 24 giờ, danh
  sách IP đang chặn và nhật ký thao tác quản trị.
- **Thanh toán VND chế độ thử nghiệm (VNPay & MoMo sandbox):** chỉ cho phép địa chỉ sandbox
  (`sandbox.vnpayment.vn`, `test-payment.momo.vn`); cổng nào chưa khai báo khóa trên máy chủ sẽ tự
  ẩn nút. Kiểm tra chữ ký HMAC (SHA-512 với VNPay, SHA-256 với MoMo), chống nhận trùng thông báo
  webhook (`payment_webhooks` + khóa giữ chỗ duy nhất theo NFT), tự chuyển trạng thái *"Cần hoàn
  tiền"* khi NFT không còn hợp lệ hoặc chuyển NFT lỗi, và có trang quản trị `/admin/fiat-orders`.
  Mặc định chạy ở chế độ `sandbox_hold` (**chưa** tự ký giao dịch mua bằng ví nóng trên Sepolia).
- **Sao lưu và khôi phục:** bộ script trong `deploy/` gồm sao lưu MongoDB nén gzip kèm mã SHA-256
  (`deploy/backup.sh`, mặc định giữ 7 bản, loại bỏ bảng `kyc_documents` để ảnh giấy tờ chờ duyệt
  không nằm trong bản sao lưu), diễn tập khôi phục sang cơ sở dữ liệu tạm
  (`deploy/restore-test.sh`), khôi phục ghi đè có cờ xác nhận (`deploy/restore.sh`), cài lịch cron
  (`deploy/install-backup-cron.sh`: chạy `20:15` UTC hằng ngày / `03:15` giờ Việt Nam và diễn tập
  `20:45` UTC thứ Bảy / `03:45` sáng Chủ nhật giờ Việt Nam) và kéo bản sao lưu về máy Windows
  (`deploy/pull-backup.ps1`).

Tài liệu chi tiết:

- Kịch bản demo bảo mật và KYC: [docs/SECURITY_DEMO.md](docs/SECURITY_DEMO.md)
- Hướng dẫn triển khai VPS và sao lưu: [docs/DEPLOY.md](docs/DEPLOY.md)
- Đặc tả API và các lớp bảo mật backend: [docs/API.md](docs/API.md)

## Cài đặt và chạy test

```bash
npm install
npx hardhat compile
npx hardhat test
npx hardhat coverage
```

## Mạng dùng cho dự án: Sepolia

Mọi thứ chạy trên Sepolia (testnet, SepoliaETH miễn phí từ faucet): contract đã deploy, dữ liệu mẫu và giao diện.
Bộ test `npx hardhat test` vẫn chạy trên mạng Hardhat dựng sẵn trong bộ nhớ: đó là trình chạy test, không phải nơi deploy.

```bash
# Dữ liệu mẫu: bộ sưu tập 35 tác phẩm "Địa hình" (chỉ chạy một lần, xem chú thích trong scripts/seed.js)
npx hardhat run scripts/seed.js --network sepolia

# Giao diện (mặc định đọc Sepolia)
cd frontend && npm install && npm run dev   # http://localhost:5173, ví MetaMask để ở mạng Sepolia
```

## Deploy lên Sepolia

1. Sao chép `.env.example` thành `.env` và điền `SEPOLIA_RPC_URL`, `PRIVATE_KEY`
   (ví test riêng, có ETH Sepolia), `ETHERSCAN_API_KEY`. Không commit file `.env`.
2. (Tùy chọn) Upload ảnh và `metadata/nft-0.json` lên IPFS (ví dụ Pinata), thay
   `REPLACE_WITH_IMAGE_CID` trong file JSON, rồi đặt `NFT_METADATA_URI` trong `.env`.
3. Chạy:

```bash
npx hardhat run scripts/deploy.js --network sepolia
npx hardhat run scripts/demo.js --network sepolia
```

`deploy.js` tự đợi confirmation và verify trên Etherscan. Nếu verify lỗi, chạy tay:

```bash
npx hardhat verify --network sepolia <địa chỉ MyNFT>
npx hardhat verify --network sepolia <địa chỉ Marketplace>
```

## Phân tích tĩnh (Slither)

```bash
pip install slither-analyzer solc-select
solc-select install 0.8.24
solc-select use 0.8.24
slither . --filter-paths "node_modules|contracts/mocks"
```
