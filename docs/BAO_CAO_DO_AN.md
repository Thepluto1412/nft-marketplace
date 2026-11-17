# BÁO CÁO ĐỒ ÁN LẬP TRÌNH BLOCKCHAIN
## ĐỀ TÀI SỐ 13: XÂY DỰNG SÀN GIAO DỊCH NFT ĐƠN GIẢN (NFT MARKETPLACE)

---

**Thông tin chung:**
- **Môn học:** Lập trình Blockchain
- **Đề tài:** Số 13 – Xây dựng sàn giao dịch NFT đơn giản (Marketplace)
- **Công nghệ chính:** Solidity 0.8.24, Hardhat, OpenZeppelin v5, Ethers.js, Sepolia Testnet

---

## MỤC LỤC
1. [Chương 1: Giới thiệu & Tổng quan đề tài](#chương-1-giới-thiệu--tổng-quan-đề-tài)
2. [Chương 2: Phân tích yêu cầu hệ thống](#chương-2-phân-tích-yêu-cầu-hệ-thống)
3. [Chương 3: Thiết kế kiến trúc hệ thống](#chương-3-thiết-kế-kiến-trúc-hệ-thống)
4. [Chương 4: Hiện thực hóa Smart Contract](#chương-4-hiện-thực-hóa-smart-contract)
5. [Chương 5: Kiểm thử và Đo lường chất lượng](#chương-5-kiểm-thử-và-đo-lường-chất-lượng)
6. [Chương 6: Đánh giá an toàn & Phân tích rủi ro bảo mật](#chương-6-đánh-giá-an-toàn--phân-tích-rủi-ro-bảo-mật)
7. [Chương 7: Triển khai thử nghiệm trên Sepolia Testnet](#chương-7-triển-khai-thử-nghiệm-trên-sepolia-testnet)
8. [Chương 8: Kết luận & Hướng phát triển](#chương-8-kết-luận--hướng-phát-triển)

---

## CHƯƠNG 1: GIỚI THIỆU & TỔNG QUAN ĐỀ TÀI

### 1.1 Bối cảnh
Công nghệ Blockchain và hợp đồng thông minh (Smart Contract) đã tạo nên bước ngoặt trong việc xác thực quyền sở hữu kỹ thuật số thông qua tiêu chuẩn token không thể thay thế (Non-Fungible Token - NFT). Một sàn giao dịch NFT phi tập trung (Decentralized NFT Marketplace) cho phép các cá nhân tự do trao đổi, mua bán tài sản số mà không cần thông qua một bên trung gian đáng tin cậy (trustless).

### 1.2 Mục tiêu đề tài
- Xây dựng hợp đồng NFT theo chuẩn **ERC-721** hỗ trợ lưu trữ metadata phi tập trung qua IPFS (`ERC721URIStorage`).
- Xây dựng sàn giao dịch **Marketplace** hỗ trợ đăng bán với giá cố định, hủy bán, mua NFT bằng đồng ETH bản địa và thu phí sàn minh bạch.
- Tối ưu hóa tính an toàn, bảo vệ người dùng trước các lỗi bảo mật kinh điển như Reentrancy, từ chối nhận ETH (Denial of Service), và kiểm soát quyền hạn khẩn cấp (Pausable).
- Đạt độ phủ kiểm thử tự động (Unit Test Coverage) trên 90% và sẵn sàng triển khai trên mạng thử nghiệm Ethereum Sepolia.

### 1.3 Phạm vi đề tài
- **Trong phạm vi:** Bộ hợp đồng thông minh gồm `MyNFT.sol` và `Marketplace.sol`, kịch bản test đầy đủ, script triển khai tự động và script demo toàn diện trên môi trường Hardhat và Sepolia.
- **Ngoài phạm vi:** Đấu giá (auction), thanh toán qua token ERC-20, và giao diện người dùng frontend (dApp web).

---

## CHƯƠNG 2: PHÂN TÍCH YÊU CẦU HỆ THỐNG

### 2.1 Yêu cầu chức năng (Functional Requirements)

1. **Mint NFT:** Cho phép người dùng đúc token mới gắn với URI metadata IPFS.
2. **Đăng bán (Listing):** Chủ sở hữu NFT sau khi cấp quyền (`approve` hoặc `setApprovalForAll`) có thể đăng bán với giá cố định tính bằng ETH (> 0).
3. **Hủy bán (Cancel Listing):** Người bán có quyền hủy niêm yết NFT bất kỳ lúc nào nếu chưa có người mua.
4. **Mua NFT (Buy Item):** Người mua gửi đúng số ETH tương ứng với giá niêm yết; sàn chuyển quyền sở hữu NFT cho người mua, đồng thời ghi nhận doanh thu cho người bán và trích phí sàn.
5. **Rút tiền bán (Withdraw Proceeds):** Người bán chủ động rút số dư tích lũy từ các giao dịch thành công về ví cá nhân (Pull-Payment).
6. **Quản trị sàn (Administration):**
   - Rút phí giao dịch tích lũy (`withdrawFees`).
   - Cập nhật tỷ lệ phí sàn (`setFee`), đảm bảo không vượt trần quy định.
   - Cơ chế tạm dừng khẩn cấp (`pause` / `unpause`) nhằm phòng ngừa sự cố.

### 2.2 Yêu cầu phi chức năng (Non-Functional Requirements)
- **Tính toàn vẹn & An toàn:** Bảo vệ tài sản trước các cuộc tấn công tái nhập (Reentrancy), ngăn chặn các trường hợp listing cũ không hợp lệ (Stale Listings).
- **Tối ưu chi phí Gas:** Sử dụng Custom Errors (`error PriceZero()`,...) thay cho chuỗi ký tự dài của `require()`.
- **Tránh nghẽn lệnh (DoSLocked):** Tách biệt việc nhận ETH của người bán ra khỏi giao dịch mua của người mua thông qua mô hình Pull-Payment.

---

## CHƯƠNG 3: THIẾT KẾ KIẾN TRÚC HỆ THỐNG

### 3.1 Mô hình Non-Escrow (Không giữ hộ NFT)
Thay vì chuyển NFT vào hợp đồng Marketplace khi đăng bán (Escrow Model gây tốn gas và rủi ro nếu hợp đồng bị khóa), hệ thống sử dụng mô hình **Non-Escrow**:
- NFT vẫn nằm an toàn trong ví người bán.
- Người bán chỉ cấp quyền ủy thác (`approve`) cho Marketplace.
- Giao thức chỉ thực hiện chuyển NFT (`safeTransferFrom`) tại đúng thời điểm người mua thanh toán đủ tiền trong hàm `buyItem`.

### 3.2 Mô hình Rút tiền Chủ động (Pull-Payment Pattern)
Thay vì dùng phương thức đẩy (Push Payment: gửi ETH trực tiếp cho người bán trong hàm `buyItem`), hệ thống sử dụng **Pull-Payment**:
- Khi có giao dịch mua thành công, số tiền sau khi trừ phí sàn được cộng dồn vào biến `proceeds[seller]`.
- Người bán sẽ tự gọi hàm `withdrawProceeds()` để lấy ETH về ví.
- **Ý nghĩa:** Tránh hoàn toàn việc một contract người bán cố tình revert giao dịch nhận tiền nhằm phá hoại (DoS) quyền mua của người khác.

### 3.3 Quy tắc Checks-Effects-Interactions (CEI)
Hàm `buyItem` được tổ chức nghiêm ngặt theo mô hình CEI:
1. **Checks:** Kiểm tra giá hợp lệ, số tiền người mua gửi vào (`msg.value == listing.price`), người bán không tự mua lại của mình, và kiểm tra người bán vẫn còn là chủ sở hữu NFT.
2. **Effects:** Xóa listing khỏi lưu trữ (`delete listings[nft][tokenId]`), cập nhật phí tích lũy và cập nhật số dư `proceeds[seller]`.
3. **Interactions:** Gọi hàm chuyển giao NFT `token.safeTransferFrom(...)` sang người mua sau cùng.

---

## CHƯƠNG 4: HIỆN THỰC HÓA SMART CONTRACT

### 4.1 Hợp đồng `MyNFT.sol`
Kế thừa tiêu chuẩn `ERC721URIStorage` từ thư viện OpenZeppelin v5:
- **`_nextTokenId`:** Biến đếm tự tăng quản lý mã định danh tokenId bắt đầu từ 0.
- **Hàm `mint(address to, string calldata uri)`:** Tạo token mới gán cho địa chỉ chỉ định và gắn metadata tương ứng, phát ra sự kiện `NFTMinted`.

### 4.2 Hợp đồng `Marketplace.sol`
Kế thừa các module bảo mật tiêu chuẩn:
- **`Ownable(msg.sender)`:** Giới hạn quyền quản trị cho chủ sở hữu sàn.
- **`ReentrancyGuard`:** Modifier `nonReentrant` ngăn chặn đòn tấn công tái nhập.
- **`Pausable`:** Cho phép đóng băng tạm thời các hàm tạo giao dịch mới (`listItem`, `buyItem`) nhưng vẫn cho phép rút tài sản (`cancelListing`, `withdrawProceeds`, `withdrawFees`).

---

## CHƯƠNG 5: KIỂM THỬ VÀ ĐO LƯỜNG CHẤT LƯỢNG

Toàn bộ hệ thống kiểm thử tự động được xây dựng bằng Hardhat, Mocha và Chai framework.

### 5.1 Bảng tổng hợp kiểm thử (38 Test Cases)

| File Test | Số test | Mục tiêu kiểm thử | Trạng thái |
|---|:---:|---|:---:|
| `MyNFT.test.js` | 3 | Kiểm tra mint đúng chủ sở hữu, tokenURI, tokenId tăng dần và phát event `NFTMinted`. | **PASS (3/3)** |
| `Marketplace.test.js` | 10 | Kiểm tra đăng bán (`listItem`), `approveForAll`, kiểm tra lỗi giá 0, không phải chủ, chưa approve, đăng bán trùng, ghi đè listing cũ và hủy listing (`cancelListing`). | **PASS (10/10)** |
| `Marketplace.buy.test.js` | 14 | Kiểm tra mua hàng (`buyItem`), trích phí sàn, sổ tiền `proceeds`, kiểm tra trả thiếu/thừa tiền, mua lại chính mình, listing cũ, rút tiền (`withdrawProceeds`), rút phí (`withdrawFees`) và đổi phí (`setFee`). | **PASS (14/14)** |
| `Marketplace.security.test.js` | 11 | Kiểm tra cơ chế `pause`/`unpause`, kiểm tra chặn tấn công Reentrancy người bán, kiểm tra người bán từ chối nhận ETH, và chặn Reentrancy người mua (`onERC721Received`). | **PASS (11/11)** |
| **TỔNG CỘNG** | **38** | **Toàn bộ các use case và kịch bản tấn công giả lập đều được kiểm chứng.** | **PASS (38/38)** |

### 5.2 Báo cáo độ phủ mã nguồn (Code Coverage)

Công cụ `solidity-coverage` được tích hợp để đo đạc chính xác tỉ lệ mã nguồn được thực thi:

```text
------------------|----------|----------|----------|----------|----------------|
File              |  % Stmts | % Branch |  % Funcs |  % Lines |Uncovered Lines |
------------------|----------|----------|----------|----------|----------------|
 contracts\       |      100 |    93.75 |      100 |      100 |                |
  Marketplace.sol |      100 |    93.75 |      100 |      100 |                |
  MyNFT.sol       |      100 |      100 |      100 |      100 |                |
------------------|----------|----------|----------|----------|----------------|
All files         |      100 |    93.75 |      100 |      100 |                |
------------------|----------|----------|----------|----------|----------------|
```

> [!NOTE]
> Độ phủ kiểm thử đạt tuyệt đối **100% dòng lệnh (Lines), 100% hàm (Functions), 100% câu lệnh (Statements) và 93.75% rẽ nhánh (Branches)**.

---

## CHƯƠNG 6: ĐÁNH GIÁ AN TOÀN & PHÂN TÍCH RỦI RO BẢO MẬT

### 6.1 Ma trận đánh giá rủi ro và giải pháp trong mã nguồn

| Rủi ro bảo mật | Biện pháp giải quyết trong hợp đồng | Bằng chứng kiểm thử tự động |
|---|---|---|
| **Reentrancy khi rút tiền** | Dùng `nonReentrant`, gán `proceeds[msg.sender] = 0` trước khi thực hiện lệnh `.call`. | Test `ReentrantSeller`: Hợp đồng kẻ tấn công bị hoàn tác với lỗi `TransferFailed`, số dư trong sổ vẫn nguyên vẹn. |
| **Reentrancy khi mua NFT** | Dùng `nonReentrant`, áp dụng mô hình Checks-Effects-Interactions (xóa listing trước khi gọi `safeTransferFrom`). | Test `ReentrantBuyer`: Kẻ tấn công gọi đệ quy trong callback `onERC721Received` bị chặn đứng bởi `ReentrancyGuardReentrantCall`. |
| **Tấn công DoS bằng cách từ chối nhận ETH** | Áp dụng mô hình Pull-Payment; sàn không gửi ETH trực tiếp cho người bán khi người mua thanh toán. | Test `RejectingSeller`: Người mua vẫn mua thành công NFT bình thường; chỉ thao tác rút riêng của người bán bị revert. |
| **Listing cũ không còn hiệu lực (Stale Listing)** | Kiểm tra ràng buộc `token.ownerOf(tokenId) == listing.seller` tại thời điểm gọi `buyItem`. | Test `StaleListing`: Revert ngay lập tức nếu NFT đã được chủ cũ tặng/bán bên ngoài sàn. |
| **Thanh toán sai giá trị** | Yêu cầu nghiêm ngặt `if (msg.value != listing.price) revert WrongPayment()`. | Test kiểm tra trả thiếu tiền (`PRICE - 1`) và trả thừa tiền (`PRICE + 1`) đều bị từ chối. |
| **Lạm quyền quản trị phí sàn** | Áp dụng trần phí cứng `MAX_FEE_BPS = 1000` (tối đa 10%) và bảo vệ bằng `onlyOwner`. | Test `FeeTooHigh`: Cố gắng đặt phí 10.01% bị revert; ví không phải owner gọi bị chặn với `OwnableUnauthorizedAccount`. |
| **Sự cố bất khả kháng / Khẩn cấp** | Tích hợp OpenZeppelin `Pausable` có chọn lọc. | Test `EnforcedPause`: Khi pause thì chặn `listItem` và `buyItem`, nhưng `cancelListing` và `withdrawProceeds` vẫn hoạt động bình thường. |
| **Tràn số / Thiếu số (Overflow/Underflow)** | Sử dụng trình biên dịch Solidity 0.8.24 với cơ chế tự động kiểm tra arithmetic overflow. | Tích hợp sẵn trong compiler của ngôn ngữ. |

### 6.2 Kết quả phân tích tĩnh với Slither
`[CẦN ĐIỀN: KẾT QUẢ SLITHER THẬT SAU KHI CÀI PYTHON VÀ CHẠY LỆNH]`

*(Ghi chú: Điền các cảnh báo Slither xuất ra sau khi chạy lệnh: `slither . --filter-paths "node_modules|contracts/mocks"`. Phân tích mỗi cảnh báo theo 3 ý: Tên cảnh báo, Có phải lỗ hổng thực tế không, và Biện luận cách xử lý).*

---

## CHƯƠNG 7: TRIỂN KHAI THỬ NGHIỆM TRÊN SEPOLIA TESTNET

### 7.1 Kết quả chạy thực nghiệm trên môi trường Local
Đã hoàn thành kiểm thử tích hợp luồng giao dịch khép kín qua kịch bản `scripts/demo.js`:
1. Khởi tạo và cấp vốn gas cho ví người mua.
2. Người bán đúc (mint) thành công NFT #0.
3. Người bán approve và niêm yết NFT với giá 0.001 ETH.
4. Người mua thanh toán 0.001 ETH; quyền sở hữu NFT chuyển sang ví người mua tức thì.
5. Người bán thực hiện rút 0.000975 ETH (sau khi trừ 2.5% phí sàn).
6. Quản trị viên thực hiện rút 0.000025 ETH tiền phí sàn tích lũy.

### 7.2 Thông tin triển khai trên Sepolia Testnet
`[CẦN ĐIỀN SAU KHI CHẠY DEPLOY TRÊN SEPOLIA]`
- **Địa chỉ hợp đồng `MyNFT`:** `[CẦN ĐIỀN: 0x...]`
- **Địa chỉ hợp đồng `Marketplace`:** `[CẦN ĐIỀN: 0x...]`
- **Liên kết Etherscan Verify:**
  - `https://sepolia.etherscan.io/address/[CẦN ĐIỀN_MYNFT]#code` (Có dấu tích xanh)
  - `https://sepolia.etherscan.io/address/[CẦN ĐIỀN_MARKETPLACE]#code` (Có dấu tích xanh)
- **Hash giao dịch Demo trên Etherscan:** `[CẦN ĐIỀN TỪ LOG CHẠY DEMO]`

---

## CHƯƠNG 8: KẾT LUẬN & HƯỚNG PHÁT TRIỂN

### 8.1 Kết quả đạt được
- Xây dựng thành công hệ thống NFT Marketplace hoàn chỉnh, an toàn, tuân thủ các chuẩn mực công nghiệp của OpenZeppelin v5.
- Thiết kế không giữ hộ (Non-Escrow) kết hợp cơ chế rút tiền chủ động (Pull-Payment) giúp giải quyết triệt để các rủi ro DoS và tối ưu gas.
- Bộ kiểm thử tự động gồm 38 test case bao phủ 100% dòng lệnh và kiểm chứng trực quan bằng các hợp đồng tấn công giả lập.

### 8.2 Hạn chế của đồ án
- Phương thức thanh toán hiện tại chỉ hỗ trợ đồng tiền bản địa ETH với cơ chế giá cố định (Fixed-price listing), chưa hỗ trợ đấu giá (English/Dutch Auction) hoặc các token chuẩn ERC-20 (như USDT, DAI).
- Chưa tích hợp cơ chế chia sẻ bản quyền cho nghệ sĩ sáng tạo ban đầu (Creator Royalties - chuẩn ERC-2981).
- Tính năng mint trong `MyNFT.sol` mở tự do cho mọi người (nhằm phục vụ việc demo nhanh cho đồ án).
- Quyền quản trị sàn vẫn thuộc về một địa chỉ ví duy nhất (Owner), tiềm ẩn tính tập trung nếu khóa cá nhân bị lộ; chưa có cơ chế ví đa chữ ký (Multi-signature) hoặc khóa trễ thời gian (Timelock Controller).

### 8.3 Hướng phát triển trong tương lai
1. Mở rộng chuẩn **ERC-2981** để tự động trích phí bản quyền trả cho Creator khi giao dịch thành công.
2. Xây dựng mô hình đấu giá NFT theo phiên và hỗ trợ thanh toán qua các loại token chuẩn ERC-20.
3. Chuyển quyền sở hữu hợp đồng sang **Gnosis Safe (Multi-sig)** hoặc DAO quản trị phi tập trung.
4. Phát triển giao diện người dùng Web3 (React / Next.js kết hợp Wagmi và Viem) và triển khai Subgraph (The Graph) để truy vấn lịch sử giao dịch tốc độ cao.
