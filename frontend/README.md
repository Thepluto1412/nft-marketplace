# Atelier d'Art — Bàn Giao Dịch NFT (Trading Terminal)

Giao diện web chuyên nghiệp cho NFT Marketplace trên mạng Ethereum Sepolia, thiết kế theo phong cách **Bàn Giao Dịch (Trading Terminal / Dark Only)** lấy cảm hứng từ Blur: thông tin dày đặc, phản hồi tức thì, thứ bậc rõ ràng và minh bạch on-chain.

---

## 1. Yêu cầu môi trường

| Công cụ | Phiên bản yêu cầu |
|:---|:---|
| **Node.js** | ≥ 18.0.0 |
| **npm** | ≥ 9.0.0 |
| **MetaMask** | Tiện ích trình duyệt (hỗ trợ Sepolia Testnet) |

---

## 2. Cài đặt và Khởi chạy

```bash
# 1. Di chuyển vào thư mục frontend
cd nft-marketplace/frontend

# 2. Cài đặt gói phụ thuộc
npm install

# 3. Khởi chạy máy chủ phát triển
npm run dev
# Mở trình duyệt tại: http://localhost:5173
```

### Build kiểm tra Production
```bash
npm run build
# Bản xuất bản được lưu tại frontend/dist/
```

---

## 3. Hệ thống Token màu (Dark Mode Duy Nhất)

Thiết kế dựa trên 4 lớp bề mặt để tạo chiều sâu thị giác tự nhiên, hoàn toàn không sử dụng gradient lòe loẹt hay bóng mờ neon:

| Token CSS | Giá trị HEX | Vai trò trên giao diện |
|:---|:---|:---|
| `--bg` | `#0D0F12` | Nền trang tổng thể (Lớp 0) |
| `--panel` | `#14181D` | Bề mặt bảng, thẻ, thanh ticker (Lớp 1) |
| `--raised` | `#1C2127` | Lớp nổi, hover dòng bảng, dòng đang chọn (Lớp 2) |
| `--line` | `#272E36` | Đường kẻ phân cách hairline 1px (Lớp 3) |
| `--text` | `#ECEFF4` | Chữ chính (Tương phản cao WCAG AA) |
| `--muted` | `#94A0B0` | Chữ phụ, nhãn cột |
| `--accent` | `#6E8BFF` | Cobalt: Hành động chính, dòng đang chọn, focus |
| `--up` | `#52D6A0` | Tăng giá, mua thành công (kèm ▲ hoặc +) |
| `--down` | `#FF7B7B` | Giảm giá, hủy lệnh, lỗi (kèm ▼ hoặc -) |
| `--warn` | `#F5C26B` | Cảnh báo tạm dừng sàn hoặc sai mạng |

---

## 4. Bố cục & Tính năng Bàn Giao Dịch

1. **Header 56px:** Wordmark `Atelier d'Art`, thanh menu một dòng, số dư ETH, chip nhận diện mạng Sepolia và địa chỉ ví (sao chép/ngắt kết nối).
2. **Dải Ticker Live:** Sự kiện on-chain mới nhất (`ItemListed`, `ItemSold`, `ListingCancelled`) chạy ngang mượt mà, tạm dừng khi hover, tôn trọng `prefers-reduced-motion`.
3. **Thanh chỉ số 4 ô:** Giá sàn, Khối lượng tích lũy, Số lượng đang bán / Tổng, và Số ví chủ sở hữu độc lập (toàn bộ tính toán từ dữ liệu hợp đồng thật).
4. **Bảng tác phẩm trung tâm:** Dày dữ liệu với cột Tác phẩm (Thumb + Lô + Tên), Giá, Bán gần nhất, Thay đổi %, Chủ sở hữu, và Nút thao tác nhanh. Dòng được chọn có vạch cobalt 3px bên trái.
5. **Bảng Mua Nhanh (340px Sticky):** Cố định bên phải màn hình khi cuộn, hiển thị chi tiết phí sàn, ước tính gas thực tế và nút thanh toán 1-click.
6. **Phím tắt giao dịch chuyên nghiệp:**
   - `/`: Đưa con trỏ vào ô tìm kiếm.
   - `J` / `K`: Di chuyển lên / xuống giữa các dòng tác phẩm trong bảng.
   - `Enter`: Mở trang chi tiết của tác phẩm đang chọn.
   - `Esc`: Đóng ngăn mua nhanh hoặc xóa tìm kiếm.
7. **Dữ liệu sống (Live Polling):** Tự động quét lại trạng thái hợp đồng mỗi 14 giây mà không gây giật chuyển layout.
8. **Biểu đồ giá SVG:** Tab lịch sử giá tại trang chi tiết vẽ đường xu hướng từ các sự kiện `ItemSold` thật; nếu dưới 2 giao dịch sẽ hiển thị trạng thái chờ minh bạch, tuyệt đối không bịa số liệu.

---

## 5. Hợp đồng thông minh (Mạng Sepolia)

- **Mạng:** Ethereum Sepolia (Chain ID: `11155111`)
- **Block Explorer:** [https://sepolia.etherscan.io](https://sepolia.etherscan.io)
- **Deploy Block:** `12162692`

| Hợp đồng | Địa chỉ On-chain | Mã nguồn & ABI |
|:---|:---|:---|
| **MyNFT (ERC-721)** | `0x2062f74F44642FF8C363cCcF502472B9B6a64EB2` | `artifacts/contracts/MyNFT.sol/MyNFT.json` |
| **Marketplace** | `0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e` | `artifacts/contracts/Marketplace.sol/Marketplace.json` |
