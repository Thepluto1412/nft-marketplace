# DÀN SLIDE THUYẾT TRÌNH BẢO VỆ ĐỒ ÁN
## ĐỀ TÀI: XÂY DỰNG SÀN GIAO DỊCH NFT ĐƠN GIẢN (MARKETPLACE)

---

### Slide 1: Trang tiêu đề & Thông tin sinh viên
- **Tiêu đề đề tài:** Xây dựng sàn giao dịch NFT đơn giản (Decentralized NFT Marketplace)
- **Môn học:** Lập trình Blockchain
- **Sinh viên thực hiện:** `[Họ và tên - MSSV]`
- **Giảng viên hướng dẫn:** `[Họ và tên giảng viên]`
- **Nền tảng công nghệ:** Solidity 0.8.24 | Hardhat | OpenZeppelin v5 | Sepolia Testnet

---

### Slide 2: Đặt vấn đề & Mục tiêu đề tài
- **Bài toán thực tế:** Nhu cầu mua bán, trao đổi tài sản số và tác phẩm nghệ thuật NFT một cách minh bạch, phi tập trung mà không phụ thuộc vào bên trung gian thu phí đắt đỏ.
- **Mục tiêu đạt được:**
  - Phát triển bộ Smart Contract chuẩn ERC-721 và sàn giao dịch phi tập trung.
  - Tối ưu hóa chi phí gas và đảm bảo an toàn tuyệt đối trước các lỗi bảo mật nổi tiếng (Reentrancy, DoS, Stale Listing).
  - Triển khai và xác thực thành công trên mạng thử nghiệm Ethereum Sepolia.

---

### Slide 3: Kiến trúc hệ thống & Luồng giao dịch
- **2 Smart Contracts chính:**
  1. `MyNFT.sol`: Quản lý tạo lập (Mint) và lưu trữ metadata trên IPFS (`ERC721URIStorage`).
  2. `Marketplace.sol`: Quản trị niêm yết, hủy niêm yết, mua bán và trích thu phí sàn.
- **Luồng hoạt động trực quan:**
  - `Mint` $\rightarrow$ `Approve` $\rightarrow$ `List Item` (Giá cố định ETH).
  - `Buy Item` (Người mua thanh toán ETH $\rightarrow$ Nhận NFT ngay lập tức).
  - `Withdraw Proceeds` (Người bán chủ động rút tiền).

---

### Slide 4: Thiết kế kỹ thuật cốt lõi (Core Design Decisions)
1. **Non-Escrow (Không giữ hộ NFT):**
   - NFT vẫn nằm trong ví người bán cho tới khi có người mua thanh toán tiền thật.
   - *Lợi ích:* Tiết kiệm gas chuyển 2 lần, giảm thiểu rủi ro tài sản bị kẹt trong hợp đồng.
2. **Pull-Payment Pattern (Rút tiền chủ động):**
   - Tiền bán sau khi trừ phí được ghi sổ vào `proceeds[seller]`. Người bán tự gọi lệnh rút.
   - *Lợi ích:* Chặn hoàn toàn nguy cơ Denial of Service (DoS) khi ví người bán cố tình từ chối nhận ETH.
3. **Gas Optimization:**
   - Sử dụng Solidity **Custom Errors** thay cho chuỗi `require()` dài dòng.

---

### Slide 5: Các hàm chính trong Marketplace
- `listItem(nft, tokenId, price)`: Kiểm tra quyền sở hữu, trạng thái approve và tạo listing.
- `cancelListing(nft, tokenId)`: Cho phép chính người bán hủy niêm yết.
- `buyItem(nft, tokenId)`: Kiểm tra thanh toán chính xác, xóa listing, ghi nhận doanh thu và chuyển giao NFT.
- `withdrawProceeds()`: Cho phép người bán rút tiền bán đã tích lũy.
- `withdrawFees()`: Quản trị viên (Owner) rút phí sàn thu được.
- `setFee(newFeeBps)`: Điều chỉnh tỷ lệ phần trăm phí sàn (có khống chế trần 10%).

---

### Slide 6: Cơ chế An toàn & Phòng chống tấn công
- **Reentrancy Protection:** Áp dụng mô hình **Checks-Effects-Interactions (CEI)** (xóa listing và cập nhật số dư trước khi chuyển NFT) kết hợp modifier `nonReentrant`.
- **Chống Stale Listing:** Kiểm tra `token.ownerOf(tokenId) == listing.seller` tại thời điểm mua, ngăn chặn việc mua phải NFT đã bị chuyển nhượng ngoài sàn.
- **Khẩn cấp (Emergency Pause):** Kế thừa `Pausable` có chọn lọc — khi `paused`, chỉ chặn `listItem` và `buyItem`; người dùng vẫn được phép `cancelListing` và `withdrawProceeds` để lấy lại tài sản.

---

### Slide 7: Kết quả Kiểm thử tự động (Unit Test & Coverage)
- **Tổng số test cases:** **38 / 38 PASS (100%)**
  - `MyNFT.test.js`: 3 tests
  - `Marketplace.test.js`: 10 tests
  - `Marketplace.buy.test.js`: 14 tests
  - `Marketplace.security.test.js`: 11 tests (Kiểm thử thực tế với 3 hợp đồng kẻ tấn công giả lập: `ReentrantSeller`, `RejectingSeller`, `ReentrantBuyer`).
- **Độ phủ kiểm thử (Coverage):**
  - **100% Statements** | **100% Lines** | **100% Functions** | **93.75% Branches**.

---

### Slide 8: Triển khai thực tế trên Sepolia Testnet
- **Mạng triển khai:** Ethereum Sepolia Testnet (Chain ID: 11155111)
- **Địa chỉ ví Deployer (Sàn):** `0x07A4475C4D3C7c591FBC9b2dECC755f14601D224`
- **Địa chỉ Contract MyNFT:** [`0x2062f74F44642FF8C363cCcF502472B9B6a64EB2`](https://sepolia.etherscan.io/address/0x2062f74F44642FF8C363cCcF502472B9B6a64EB2)
- **Địa chỉ Contract Marketplace:** [`0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e`](https://sepolia.etherscan.io/address/0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e)
- **Bằng chứng On-Chain:** Tệp `deployments/sepolia.json` và toàn bộ lịch sử giao dịch được ghi nhận trên Etherscan.

---

### Slide 9: Demo trực tiếp (Live Demo On-Chain)
- Trình diễn kịch bản giao dịch thực tế 7 bước on-chain thành công 100%:
  1. Cấp 0.005 ETH gas cho ví người mua (`0x3b64c...8287`).
  2. Người bán Mint NFT tác phẩm #0 (`Tx: 0x8b4d5...`).
  3. Approve Marketplace cho token #0 (`Tx: 0xbc2fb...`).
  4. Đăng bán với giá 0.001 ETH (`Tx: 0x153ca...`).
  5. Người mua thanh toán 0.001 ETH $\rightarrow$ Đổi chủ sở hữu sang buyer thành công (`Tx: 0x41e7d...`).
  6. Người bán rút 0.000975 ETH (sau khi trừ 2.5% phí sàn) (`Tx: 0xb87cf...`).
  7. Owner sàn rút 0.000025 ETH tiền phí tích lũy (`Tx: 0x2bf12...`).
- *Phương án dự phòng:* Có đầy đủ 7 liên kết Tx Hash thực tế trực tiếp trên Sepolia Etherscan.

---

### Slide 10: Hạn chế, Hướng phát triển & Q&A
- **Hạn chế:**
  - Chưa hỗ trợ đấu giá (Auctions) và thanh toán ERC-20 (USDT, DAI).
  - Chưa tích hợp chia sẻ phí bản quyền tác giả (ERC-2981 Royalty).
  - Quyền quản trị sàn vẫn tập trung vào 1 ví cá nhân.
- **Hướng phát triển:**
  - Tích hợp chuẩn ERC-2981, nâng cấp quản trị ví đa chữ ký (Multi-sig) hoặc DAO.
  - Xây dựng giao diện Web3 dApp bằng Next.js + Wagmi.
- **Hỏi & Đáp (Q&A):** Sẵn sàng trả lời câu hỏi của Hội đồng phản biện.
