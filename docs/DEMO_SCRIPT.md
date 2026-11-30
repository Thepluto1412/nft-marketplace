# KỊCH BẢN THUYẾT TRÌNH VÀ DEMO SÀN GIAO DỊCH NFT — ATELIER D'ART

Tài liệu này cung cấp kịch bản từng bước (6–8 bước tiêu chuẩn) phục vụ thuyết trình đồ án hoặc demo sản phẩm thực tế trước hội đồng đánh giá.

---

## 1. THIẾT LẬP BAN ĐẦU & PHÂN VAI TÀI KHOẢN

### Yêu cầu môi trường
- Trình duyệt Chrome / Brave đã cài tiện ích **MetaMask**.
- Node.js & npm (đã cài đặt dependencies tại `frontend/`).
- Mạng: **Ethereum Sepolia Testnet** (Chain ID: `11155111`).
  - Hợp đồng NFT: `0x2062f74F44642FF8C363cCcF502472B9B6a64EB2`
  - Hợp đồng Marketplace: `0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e`

### Phân vai 2 tài khoản (Chuẩn bị trên MetaMask)
| Vai trò | Tên gọi | Tài khoản | Số dư khuyến nghị | Nhiệm vụ chính |
| :--- | :--- | :--- | :--- | :--- |
| **Vai 1** | **Chủ sàn & Nghệ sĩ** *(Owner / Seller)* | Account 1 (Ví deploy sàn) | ~0.05 Sepolia ETH | Quản trị sàn, Đúc NFT, Đăng bán, Rút doanh thu bán hàng |
| **Vai 2** | **Nhà sưu tầm** *(Collector / Buyer)* | Account 2 | ~0.02 Sepolia ETH | Khám phá phòng tranh, Đặt mua NFT, Kiểm tra quyền sở hữu |

---

## 2. KỊCH BẢN THỰC HIỆN CHI TIẾT (8 BƯỚC)

```mermaid
flowchart LR
    A["1. Khám phá"] --> B["2. Chi tiết Lot"]
    B --> C["3. Xưởng sáng tác"]
    C --> D["4. Đăng bán 2 bước"]
    D --> E["5. Mua tác phẩm"]
    E --> F["6. Rút doanh thu"]
    F --> G["7. Quản trị sàn"]
    G --> H["8. Giới thiệu kỹ thuật"]
```

### Bước 1: Khám phá phòng trưng bày (Catalogue nghệ thuật)
- **Tài khoản**: Bất kỳ (hoặc chưa kết nối ví).
- **Thao tác**:
  1. Truy cập trang chủ `http://localhost:5173`.
  2. Giới thiệu ngôn ngữ thiết kế: phong cách bàn giao dịch (trading terminal) với bảng màu Graphite & Cobalt chỉ dùng chế độ tối (`#0D0F12` / `#14181D`), chữ sáng (`#ECEFF4`), duy nhất một màu nhấn cobalt (`#6E8BFF`), font `Be Vietnam Pro` kết hợp `JetBrains Mono` (`tabular-nums`) cho số liệu và định danh.
  3. Chỉ ra số liệu thống kê thời gian thực đọc từ on-chain: số tác phẩm, số lượng đang mở bán, tỷ lệ phí sàn hiện hành (`2.5%`).
  4. Trải nghiệm bộ lọc: *Tất cả*, *Đang bán*, *Chưa bán* và ô tìm kiếm theo tên/Lot.
  5. Cuộn xuống xem khối **"Nhật ký hoạt động on-chain"** hiển thị các sự kiện `ItemListed`, `ItemSold` quét trực tiếp từ blockchain Sepolia.
- **Kỳ vọng**: Giao diện hiển thị mạch lạc, không giật lag; danh sách tác phẩm hiển thị đúng số Lot chuẩn hóa (`Lot 001`, `Lot 002`...).

---

### Bước 2: Xem chi tiết Lot & Minh bạch phí sàn
- **Tài khoản**: Bất kỳ.
- **Thao tác**:
  1. Bấm vào một tác phẩm đang niêm yết (ví dụ `Lot 001`).
  2. Giới thiệu bảng minh bạch tài chính:
     - Giá niêm yết (ví dụ `0.001 ETH`).
     - Phí sàn tính động (`2.5% = 0.000025 ETH`).
     - Số tiền người bán thực nhận (`97.5% = 0.000975 ETH`).
  3. Xem bảng **"Lịch sử chuyển nhượng & niêm yết"** (Provenance on-chain): hiển thị lịch sử mint, transfer, listing có kèm mã hash Etherscan.
- **Kỳ vọng**: Số liệu tính toán chính xác theo `feeBps` đọc từ hợp đồng thông minh; đường link Etherscan mở đúng giao dịch.

---

### Bước 3: Sáng tác và Đúc NFT tại Xưởng (Mint Studio)
- **Tài khoản**: **Account 1** (Chủ sàn / Nghệ sĩ).
- **Thao tác**:
  1. Vào menu **Của tôi** → chọn thẻ **Xưởng sáng tác**.
  2. Nhập tiêu đề: `Khúc đối thoại hình học`.
  3. Nhập mô tả: `Bố cục thử nghiệm cấu trúc Bauhaus trên nền giấy thô`.
  4. Chọn kiểu bố cục nghệ thuật thuật toán: *Vòng cung*, *Ma trận*, *Khối hình*, hoặc *Đường chéo*.
  5. Xem khung xem trước (Live Preview): giải thích cơ chế vector SVG nhúng trực tiếp dạng `data:application/json;base64,...` giúp NFT hoàn toàn độc lập, không phụ thuộc máy chủ IPFS ngoài và tiết kiệm gas.
  6. Bấm **Xác nhận đúc NFT**.
  7. Xác nhận giao dịch trên MetaMask.
- **Kỳ vọng**: Toast thông báo chuyển trạng thái từ *Đang chờ ký* → *Đang xử lý trên blockchain* → *Thành công*. Tác phẩm mới xuất hiện trong bộ sưu tập với đúng số Lot tiếp theo.

---

### Bước 4: Đăng bán qua Drawer 2 bước (Approve → Niêm yết)
- **Tài khoản**: **Account 1**.
- **Thao tác**:
  1. Tại thẻ **Tác phẩm của tôi**, tìm tác phẩm vừa đúc (đang ở trạng thái *Chưa niêm yết*).
  2. Bấm nút **Đăng bán** (mở drawer trượt từ cạnh phải).
  3. Nhập giá bán: ví dụ `0.002 ETH`.
  4. Trình bày quy trình an toàn 2 bước chuẩn ERC-721:
     - **Bước 1**: Cấp quyền (Approve) cho hợp đồng Marketplace thao tác với token.
     - **Bước 2**: Gọi `listItem` để đưa lên sàn giao dịch.
  5. Bấm thực hiện: ứng dụng tự động kiểm tra trạng thái phê duyệt on-chain để không bắt người dùng approve lặp lại nếu đã có quyền.
- **Kỳ vọng**: Tiến trình trực quan chuyển từ Bước 1 sang Bước 2, giao dịch hoàn tất và thẻ tác phẩm cập nhật ngay huy hiệu *Đang bán* kèm giá `0.002 ETH`.

---

### Bước 5: Mua tác phẩm và Vinh danh chủ sở hữu mới
- **Tài khoản**: Chuyển sang **Account 2** (Nhà sưu tầm) trên MetaMask.
- **Thao tác**:
  1. Tải lại hoặc bấm **Khám phá** (giao diện tự nhận diện địa chỉ ví mới `Account 2`).
  2. Mở tác phẩm `Account 1` vừa đăng bán ở Bước 4.
  3. Bấm **Mua tác phẩm**.
  4. Hộp thoại xác nhận hiện ra: hiển thị rõ số tiền thanh toán, địa chỉ người bán sẽ nhận tiền và ước lượng phí gas.
  5. Bấm **Xác nhận thanh toán** và ký giao dịch trên MetaMask.
- **Kỳ vọng**:
  - Giao dịch hoàn tất, xuất hiện modal chúc mừng trang trọng: *"Bạn đã sở hữu Lot [N] — Quyền sở hữu đã được ghi nhận trên sổ cái phi tập trung"*.
  - Kiểm tra lại: Quyền sở hữu chuyển sang `Account 2`. Nút mua bị vô hiệu hóa vì không còn niêm yết.

---

### Bước 6: Rút tiền doanh thu bán hàng (Mô hình Pull-Payment)
- **Tài khoản**: Chuyển lại về **Account 1** (Người bán).
- **Thao tác**:
  1. Vào menu **Của tôi** → chọn thẻ **Doanh thu bán hàng**.
  2. Giải thích kiến trúc bảo mật: Hợp đồng áp dụng mẫu thiết kế **Pull-Payment** thay vì tự động chuyển tiền khi mua, loại bỏ hoàn toàn rủi ro tấn công từ chối dịch vụ (DoS) hoặc Reentrancy.
  3. Kiểm tra số dư khả dụng (phản ánh 97.5% giá trị tác phẩm vừa bán).
  4. Bấm **Rút toàn bộ doanh thu** và ký giao dịch.
- **Kỳ vọng**: Toast thông báo thành công, số dư khả dụng chuyển về `0.0000 ETH` và số dư ví tăng tương ứng.

---

### Bước 7: Bảng điều khiển Quản trị (Admin) & Cơ chế khẩn cấp
- **Tài khoản**: Giữ **Account 1** (Ví chủ sở hữu hợp đồng `owner()`).
- **Thao tác**:
  1. Chỉ ra menu **Quản trị** xuất hiện trên thanh điều hướng (nếu đổi sang Account 2, tab này tự động ẩn đi và chặn truy cập).
  2. Vào trang Quản trị:
     - Xem số dư phí sàn tích lũy (`accumulatedFees`).
     - Xem tỷ lệ phí hiện hành (`2.5%`).
  3. Thử nghiệm **Khóa khẩn cấp (Emergency Pause)**:
     - Bấm **Kích hoạt tạm dừng sàn**. Ký giao dịch.
     - Sau khi pause, quay lại trang Khám phá: toàn bộ website hiển thị dải thông báo đỏ nổi bật cảnh báo sàn đang tạm dừng bảo trì; các nút *Mua* và *Niêm yết* tự động bị vô hiệu hóa.
     - Quay lại Quản trị, bấm **Mở lại hoạt động** để phục hồi sàn.
  4. Xem khối **"Nhật ký quản trị on-chain"** ghi lại các lần cập nhật phí, tạm dừng và rút phí.
- **Kỳ vọng**: Mọi thay đổi phản ánh tức thì lên trạng thái toàn sàn; bảo vệ an toàn cho nhà đầu tư khi có sự cố.

---

### Bước 8: Giới thiệu kiến trúc kỹ thuật & Kiểm thử
- **Thao tác**:
  1. Bấm vào menu **Giới thiệu** (`/about`).
  2. Trình bày tóm tắt các điểm nổi bật:
     - Bộ 38 unit tests bao phủ 100% dòng lệnh và 93.75% rẽ nhánh logic.
     - Cơ chế quét RPC theo batch 5 token kết hợp bộ nhớ đệm `sessionStorage` giúp tốc độ phản hồi dưới 1 giây.
     - Bấm vào link **"Xem mã nguồn trên Etherscan"** để đối chiếu địa chỉ hợp đồng thật đã triển khai trên mạng Sepolia.

---

## 3. PHƯƠNG ÁN XỬ LÝ SỰ CỐ DỰ PHÒNG (CONTINGENCY)

| Sự cố có thể gặp | Nguyên nhân | Cách xử lý nhanh tại chỗ |
| :--- | :--- | :--- |
| **MetaMask không phản hồi / Popup không hiện** | Tiện ích bị thu nhỏ hoặc xung đột tab | Bấm vào biểu tượng con cáo trên thanh tiện ích duyệt web để mở cửa sổ ký thủ công. |
| **Giao dịch Sepolia bị nghẽn (Pending lâu)** | Mạng Sepolia biến động gas | Mở MetaMask → bấm vào giao dịch đang pending → chọn **Tăng tốc (Speed up)** với gas cao hơn. |
| **Lỗi RPC Rate Limit ("Too many requests")** | Public RPC node Sepolia bị giới hạn tần suất | Bấm nút **Tải lại** trên thanh công cụ; dữ liệu đã được cache trong `sessionStorage` sẽ tự động phục hồi mà không cần tải lại toàn bộ. |
| **Bấm nhầm sang mạng khác (ví dụ Mainnet/Polygon)** | Ví đang ở sai chain | Ứng dụng tự động hiện thanh cảnh báo màu vàng kèm nút **"Chuyển sang Sepolia"**, bấm vào để chuyển mạng tự động chỉ bằng 1 click. |
