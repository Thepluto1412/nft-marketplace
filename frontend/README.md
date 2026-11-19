# NFT Marketplace — Frontend

Giao diện web cho NFT Marketplace đã deploy trên Ethereum Sepolia, phong cách **Phòng Đấu Giá / Catalogue Nghệ Thuật**.

## Yêu cầu

| Công cụ | Phiên bản |
|---------|-----------|
| Node.js | ≥ 18 |
| npm     | ≥ 9  |
| MetaMask| Đã cài trong trình duyệt |

## Cài đặt

```bash
cd nft-marketplace/frontend
npm install
```

## Biến môi trường

Sao chép file mẫu và chỉnh sửa nếu cần:

```bash
cp .env.example .env.local
```

| Biến | Mô tả | Mặc định |
|------|-------|---------|
| `VITE_PUBLIC_RPC` | RPC công khai để đọc dữ liệu khi chưa kết nối MetaMask | `https://ethereum-sepolia-rpc.publicnode.com` |

> **Bảo mật:** Không bao giờ đặt private key hoặc API key bí mật trong file `.env.local`. Mọi biến `VITE_*` đều bị nhúng vào bundle công khai.

## Chạy development

```bash
npm run dev
# → http://localhost:5173
```

## Build production

```bash
npm run build
# Output: dist/
```

Preview bản build:

```bash
npm run preview
```

## Hợp đồng (Sepolia)

| Contract | Địa chỉ |
|---------|---------|
| MyNFT (ERC-721) | `0x2062f74F44642FF8C363cCcF502472B9B6a64EB2` |
| Marketplace | `0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e` |

## Tính năng

1. **Kết nối MetaMask** — tự phát hiện sai mạng, nút chuyển sang Sepolia
2. **Khám phá** — lưới NFT với lọc (đang bán / chưa bán) và tìm kiếm
3. **Chi tiết NFT** — ảnh, metadata, chủ sở hữu, bảng phí 2.5% rõ ràng, nút Mua
4. **Của tôi** — Mint, Niêm yết (approve → listItem), Hủy niêm yết, Rút tiền
5. **Quản trị** — Pause/Unpause, đổi phí, rút phí tích lũy (chỉ owner)
6. **Dark mode** — cùng hệ màu, không đảo ngược máy móc
7. **Responsive** — 375px / 768px / 1440px

## Hệ thiết kế

- **Font heading:** Fraunces (serif biến thiên, hỗ trợ dấu tiếng Việt)
- **Font body:** Inter
- **Font mono:** JetBrains Mono (giá, địa chỉ, ID)
- **Màu nền:** `#F5F0E8` (off-white ấm) · Dark: `#141210`
- **Màu chữ:** `#1A1917` (ink) · Dark: `#EDE8E0`
- **Màu nhấn:** `#8B1A1A` (đỏ son)
- **Layout:** lưới bất đối xứng, hairline borders, số Lot, khoảng trắng rộng

## Lưu ý kỹ thuật

- Dùng **BigInt / formatEther** của ethers v6, không dùng số thực để tránh sai số
- Không có hàm liệt kê listing trên hợp đồng → scan `ownerOf(id)` từ 0, dừng khi revert
- NFT #0 dùng URI giả (`ipfs://REPLACE_WITH_YOUR_CID`) → có empty state thiết kế tử tế
- IPFS gateway: `https://ipfs.io/ipfs/<CID>` (có thể thay thành Cloudflare/Pinata gateway)
