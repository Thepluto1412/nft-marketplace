# Design System Master File — NFT Marketplace: Bàn Giao Dịch (Trading Terminal)

> **LOGIC:** Single source of truth for the NFT Marketplace trading terminal on Ethereum Sepolia.
> Dark-mode ONLY trading desk aesthetic (Blur-inspired): high data density, clear visual hierarchy, instantaneous feedback, and strictly verifiable on-chain facts.

---

**Project:** NFT Marketplace — Atelier d'Art  
**Theme:** Bàn Giao Dịch (Trading Terminal — Dark Only)  
**Design Dials:** Density 9/10 (Trading Terminal) | Motion 4/10 (150–250ms, snappy, prefers-reduced-motion) | Visual Depth 4 layers  

---

## 1. Hệ Thống Màu Sắc (Color Tokens — Single Source of Truth)

Chỉ dùng chế độ tối (Dark-mode only). Loại bỏ hoàn toàn bảng màu giấy ngà và đỏ chu sa cũ.
Mọi biến được khai báo tại `:root` trong `index.css`; `tailwind.config.js` tham chiếu trực tiếp.

### Bảng biến CSS Surface & Semantic

| Token CSS | Giá trị HEX | Vai trò & Quy tắc sử dụng |
|:---|:---|:---|
| `--bg` | `#0D0F12` | Nền trang tổng thể (Lớp 0) |
| `--panel` | `#14181D` | Bề mặt bảng, thẻ dữ liệu, thanh ticker (Lớp 1) |
| `--raised` | `#1C2127` | Lớp nổi, hover dòng bảng, dòng đang chọn, nền phụ (Lớp 2) |
| `--line` | `#272E36` | Đường kẻ phân cách, viền hairline 1px (Lớp 3) |
| `--text` | `#ECEFF4` | Chữ chính (Tương phản ≥ 12:1 trên nền `--bg`) |
| `--muted` | `#94A0B0` | Chữ phụ, nhãn cột, thông số thứ cấp (Tương phản ≥ 5.5:1) |
| `--accent` | `#6E8BFF` | Cobalt: Hành động chính, dòng đang chọn, liên kết, focus ring (~10% diện tích) |
| `--accent-hover` | `#8AA2FF` | Trạng thái hover của màu cobalt |
| `--on-accent` | `#0B1022` | Màu chữ trên nền nút cobalt nhấn (Tương phản ≥ 7:1) |
| `--up` | `#52D6A0` | Tăng giá, sự kiện mua thành công (luôn kèm ▲ hoặc dấu `+`) |
| `--down` | `#FF7B7B` | Giảm giá, hủy niêm yết, lỗi (luôn kèm ▼ hoặc dấu `-`) |
| `--warn` | `#F5C26B` | Cảnh báo tạm dừng sàn (Pause) hoặc sai mạng Sepolia |

### Quy tắc chiều sâu:
- Sử dụng 4 lớp bề mặt phẳng (`--bg` → `--panel` → `--raised` → viền `--line`) để phân tách thứ bậc.
- Tuyệt đối không dùng bóng đổ lớn (`shadow-2xl`), không dùng gradient màu mè, không phát sáng neon (`glow`).
- Mọi cặp màu văn bản / nền đều đạt chuẩn tiếp cận WCAG AA (≥ 4.5:1).

---

## 2. Hệ Thống Kiểu Chữ (Typography)

Tải một lần duy nhất trong `index.html`:
- **Nội dung & Nút bấm:** `Instrument Sans` (Sans hiện đại, dấu tiếng Việt chuẩn xác, viết hoa chữ đầu câu tự nhiên).
- **Số liệu & Định danh:** `JetBrains Mono` với thuộc tính `font-variant-numeric: tabular-nums` cho **MỌI** số (giá ETH, khối lượng, token ID, số lô, mã hash, địa chỉ ví). Các cột số trong bảng luôn căn phải.
- **Tiêu đề đặc biệt:** `Fraunces` CHỈ dùng cho logo Wordmark và tiêu đề tác phẩm lớn ở trang chi tiết.
- **Cỡ chữ:** Tối thiểu 12px. Tiêu đề cột nhỏ dùng 11px uppercase với tracking nhẹ (`text-[11px] font-medium text-[var(--muted)] tracking-wider uppercase`). Không dùng uppercase trên nút hoặc nhãn thông thường.

---

## 3. Tranh Placeholder Thuật Toán (GenerativeArt)

Sinh tranh xác định dựa theo `tokenId` với vector SVG phẳng:
- **Nền:** Màu bone nhã nhặn `#E7E3D8`.
- **Họa tiết hình học:** Graphite `#14181D`, Cobalt `#6E8BFF`, và Xám `#B8B5AB`.
- **Bố cục:** Vòng cung đồng tâm (Arcs), Ma trận ô vuông (Grid), Khối chồng đối xứng (Blocks), Đường chéo nhịp điệu (Diagonals).
- Tuyệt đối không dùng gradient, không hiệu ứng mờ nhòe (blur), không in chữ đè lên tranh.

---

## 4. Chuyển Động & Tương Tác Bàn Giao Dịch (Motion & Interactions)

- **Thời lượng chuyển động:** 150ms – 250ms với easing chuẩn `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Tôn trọng tiếp cận:** Tự động vô hiệu hóa toàn bộ chuyển động khi hệ thống bật `prefers-reduced-motion: reduce`.
- **Chuyển trang:** Sử dụng View Transitions API (`document.startViewTransition`) với CSS fallback mượt mà.
- **Vạch chỉ báo dòng chọn:** Vạch cobalt 3px bên trái dòng bảng đang kích hoạt.
- **Phím tắt giao dịch chuyên nghiệp:**
  - `/`: Đưa con trỏ vào ô tìm kiếm tác phẩm.
  - `J` / `K`: Di chuyển lên / xuống giữa các dòng tác phẩm trong bảng.
  - `Enter`: Mở trang chi tiết của tác phẩm đang chọn.
  - `Esc`: Đóng ngăn mua nhanh, drawer hoặc xóa tìm kiếm.
- **Dữ liệu sống (Live Polling):** Quét định kỳ mỗi 12–15 giây để cập nhật trạng thái niêm yết, giá sàn và nhật ký sự kiện mà không gây giật layout.
