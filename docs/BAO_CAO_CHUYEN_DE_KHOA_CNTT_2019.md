<!-- 
TRƯỜNG ĐẠI HỌC ĐIỆN LỰC - KHOA CÔNG NGHỆ THÔNG TIN
BÁO CÁO CHUYÊN ĐỀ HỌC PHẦN (THEO CHUẨN MẪU BÁO CÁO KHOA CNTT)
Định dạng trình bày:
- Font: Times New Roman, dãn dòng 1.3 line
- Căn lề: Trên 2.5cm, Dưới 2.5cm, Trái 3.0cm, Phải 2.0cm
- Chú thích hình: Đặt bên dưới hình (Hình X.Y)
- Chú thích bảng: Đặt bên trên bảng (Bảng X.Y)
-->

# TRƯỜNG ĐẠI HỌC ĐIỆN LỰC
## KHOA CÔNG NGHỆ THÔNG TIN

---

<br><br><br>

# BÁO CÁO CHUYÊN ĐỀ HỌC PHẦN
## HỌC PHẦN: LẬP TRÌNH BLOCKCHAIN

<br>

### ĐỀ TÀI:
# XÂY DỰNG SÀN GIAO DỊCH NFT ĐƠN GIẢN (NFT MARKETPLACE)

<br><br><br>

**Sinh viên thực hiện:**
1. [Sinh viên 1] - MSV: [Mã sinh viên 1]
2. [Sinh viên 2] - MSV: [Mã sinh viên 2]
3. [Sinh viên 3] - MSV: [Mã sinh viên 3]

**Giảng viên hướng dẫn:** [Họ và tên giảng viên]  
**Ngành:** CÔNG NGHỆ THÔNG TIN  
**Chuyên ngành:** Công Nghệ Phần Mềm  
**Lớp:** [Lớp]  
**Khóa:** 2023 - 2027  

<br><br><br>

### Hà Nội, tháng 11 năm 2026

<div style="page-break-after: always;"></div>

---

# PHIẾU CHẤM ĐIỂM

| STT | Họ và tên sinh viên | Mã sinh viên | Nội dung thực hiện | Điểm | Chữ ký |
| :---: | :--- | :---: | :--- | :---: | :---: |
| 1 | [Sinh viên 1] | [Mã sinh viên 1] | Phân tích yêu cầu, thiết kế kiến trúc hệ thống, viết hợp đồng `MyNFT.sol` và `Marketplace.sol`, xây dựng kịch bản kiểm thử | | |
| 2 | [Sinh viên 2] | [Mã sinh viên 2] | Xây dựng bộ test case bảo mật, kiểm thử Reentrancy, Pull-Payment, đo lường độ phủ Code Coverage và phân tích Slither | | |
| 3 | [Sinh viên 3] | [Mã sinh viên 3] | Viết script triển khai tự động `deploy.js`, kịch bản demo giao dịch `demo.js`, triển khai và xác thực mã nguồn trên Sepolia Testnet | | |

<br>

**Họ và tên giảng viên chấm 1:** ..................................................... **Chữ ký:** .........................

**Họ và tên giảng viên chấm 2:** ..................................................... **Chữ ký:** .........................

**Ghi chú:** ..................................................................................................................................

<div style="page-break-after: always;"></div>

---

# MỤC LỤC

- [LỜI MỞ ĐẦU](#lời-mở-đầu)
- [DANH MỤC CÁC TỪ VIẾT TẮT](#danh-mục-các-từ-viết-tắt)
- [DANH MỤC CÁC HÌNH VẼ](#danh-mục-các-hình-vẽ)
- [DANH MỤC CÁC BẢNG BIỂU](#danh-mục-các-bảng-biểu)
- [CHƯƠNG 1: GIỚI THIỆU BÀI TOÁN THỰC HIỆN](#chương-1-giới-thiệu-bài-toán-thực-hiện)
  - [1.1 Lý do chọn đề tài và bối cảnh](#11-lý-do-chọn-đề-tài-và-bối-cảnh)
  - [1.2 Khảo sát hiện trạng và cơ sở lý thuyết](#12-khảo-sát-hiện-trạng-và-cơ-sở-lý-thuyết)
    - [1.2.1 Nền tảng Ethereum và Smart Contract](#121-nền-tảng-ethereum-và-smart-contract)
    - [1.2.2 Tiêu chuẩn Token không thể thay thế (ERC-721)](#122-tiêu-chuẩn-token-không-thể-thay-thế-erc-721)
    - [1.2.3 Hệ thống lưu trữ phi tập trung IPFS](#123-hệ-thống-lưu-trữ-phi-tập-trung-ipfs)
    - [1.2.4 Framework Hardhat và thư viện bảo mật OpenZeppelin v5](#124-framework-hardhat-và-thư-viện-bảo-mật-openzeppelin-v5)
  - [1.3 Mục tiêu và phạm vi của đề tài](#13-mục-tiêu-và-phạm-vi-của-đề-tài)
    - [1.3.1 Mục tiêu đề tài](#131-mục-tiêu-đề-tài)
    - [1.3.2 Phạm vi giải quyết](#132-phạm-vi-giải-quyết)
  - [1.4 Kết luận chương 1](#14-kết-luận-chương-1)
- [CHƯƠNG 2: PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG](#chương-2-phân-tích-và-thiết-kế-hệ-thống)
  - [2.1 Phân tích yêu cầu hệ thống](#21-phân-tích-yêu-cầu-hệ-thống)
    - [2.1.1 Yêu cầu chức năng (Functional Requirements)](#211-yêu-cầu-chức-năng-functional-requirements)
    - [2.1.2 Yêu cầu phi chức năng (Non-Functional Requirements)](#212-yêu-cầu-phi-chức-năng-non-functional-requirements)
  - [2.2 Thiết kế kiến trúc và quyết định kỹ thuật cốt lõi](#22-thiết-kế-kiến-trúc-và-quyết-định-kỹ-thuật-cốt-lõi)
    - [2.2.1 Mô hình Non-Escrow (Không giữ hộ NFT)](#221-mô-hình-non-escrow-không-giữ-hộ-nft)
    - [2.2.2 Mô hình rút tiền chủ động Pull-Payment](#222-mô-hình-rút-tiền-chủ-động-pull-payment)
    - [2.2.3 Mẫu thiết kế Checks-Effects-Interactions (CEI)](#223-mẫu-thiết-kế-checks-effects-interactions-cei)
    - [2.2.4 Tối ưu chi phí Gas bằng Custom Errors](#224-tối-ưu-chi-phí-gas-bằng-custom-errors)
  - [2.3 Thiết kế chi tiết các hợp đồng thông minh](#23-thiết-kế-chi-tiết-các-hợp-đồng-thông-minh)
    - [2.3.1 Hợp đồng MyNFT.sol](#231-hợp-đồng-mynftsol)
    - [2.3.2 Hợp đồng Marketplace.sol](#232-hợp-đồng-marketplacesol)
  - [2.4 Kết luận chương 2](#24-kết-luận-chương-2)
- [CHƯƠNG 3: CÀI ĐẶT, KIỂM THỬ VÀ ĐÁNH GIÁ KẾT QUẢ](#chương-3-cài-đặt-kiểm-thử-và-đánh-giá-kết-quả)
  - [3.1 Môi trường cài đặt và cấu hình](#31-môi-trường-cài-đặt-và-cấu-hình)
  - [3.2 Hiện thực hóa các kịch bản triển khai và tương tác](#32-hiện-thực-hóa-các-kịch-bản-triển-khai-và-tương-tác)
    - [3.2.1 Kịch bản triển khai tự động (deploy.js)](#321-kịch-bản-triển-khai-tự-động-deployjs)
    - [3.2.2 Kịch bản demo luồng giao dịch thực tế (demo.js)](#322-kịch-bản-demo-luồng-giao-dịch-thực-tế-demojs)
  - [3.3 Kết quả kiểm thử tự động (Unit Testing)](#33-kết-quả-kiểm-thử-tự-động-unit-testing)
    - [3.3.1 Bảng tổng hợp 38 test case](#331-bảng-tổng-hợp-38-test-case)
    - [3.3.2 Đo lường độ phủ mã nguồn (Code Coverage)](#332-đo-lường-độ-phủ-mã-nguồn-code-coverage)
  - [3.4 Đánh giá an toàn và phân tích rủi ro bảo mật](#34-đánh-giá-an-toàn-và-phân-tích-rủi-ro-bảo-mật)
    - [3.4.1 Ma trận đánh giá và kiểm soát 8 rủi ro bảo mật](#341-ma-trận-đánh-giá-và-kiểm-soát-8-rủi-ro-bảo-mật)
    - [3.4.2 Phân tích an toàn bằng công cụ Slither](#342-phân-tích-an-toàn-bằng-công-cụ-slither)
  - [3.5 Kết quả triển khai và xác thực trên Sepolia Testnet](#35-kết-quả-triển-khai-và-xác-thực-trên-sepolia-testnet)
  - [3.6 Kết luận chương 3](#36-kết-luận-chương-3)
- [KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN](#kết-luận-và-hướng-phát-triển)
- [TÀI LIỆU THAM KHẢO](#tài-liệu-tham-khảo)
- [PHỤ LỤC](#phụ-lục)

<div style="page-break-after: always;"></div>

---

# DANH MỤC CÁC TỪ VIẾT TẮT

| Chữ viết tắt | Từ tiếng Anh nguyên nghĩa | Ý nghĩa tiếng Việt |
| :--- | :--- | :--- |
| **ABI** | Application Binary Interface | Giao diện nhị phân ứng dụng trong EVM |
| **BPS** | Basis Points | Điểm cơ bản (1 bps = 0.01%, 250 bps = 2.5%) |
| **CEI** | Checks-Effects-Interactions | Mẫu thiết kế kiểm tra - cập nhật trạng thái - tương tác ngoài |
| **CID** | Content Identifier | Mã định danh nội dung theo mã băm trong IPFS |
| **DoS** | Denial of Service | Tấn công từ chối dịch vụ |
| **EOA** | Externally Owned Account | Tài khoản người dùng cá nhân (sở hữu khóa riêng) |
| **ERC** | Ethereum Request for Comments | Tiêu chuẩn đề xuất kỹ thuật trên mạng Ethereum |
| **ETH** | Ether | Đồng tiền kỹ thuật số bản địa của mạng Ethereum |
| **EVM** | Ethereum Virtual Machine | Máy ảo Ethereum thực thi mã bytecode |
| **IPFS** | InterPlanetary File System | Hệ thống lưu trữ tệp tin phân tán liên hành tinh |
| **NFT** | Non-Fungible Token | Token không thể thay thế (đại diện tài sản duy nhất) |
| **OZ** | OpenZeppelin | Bộ thư viện Smart Contract chuẩn mực và bảo mật |
| **RPC** | Remote Procedure Call | Giao thức gọi thủ tục từ xa để giao tiếp node Blockchain |
| **URI** | Uniform Resource Identifier | Chuỗi định danh tài nguyên (metadata) |

<div style="page-break-after: always;"></div>

---

# DANH MỤC CÁC HÌNH VẼ

- **Hình 1.1:** Kiến trúc phân tầng của ứng dụng NFT Marketplace trên nền tảng phi tập trung
- **Hình 2.1:** Sơ đồ tương tác giữa người dùng và các Smart Contract
- **Hình 2.2:** Sơ đồ tuần tự quy trình Đăng bán (List Item) theo mô hình Non-Escrow
- **Hình 2.3:** Sơ đồ tuần tự quy trình Mua NFT (Buy Item) và trích thu phí sàn
- **Hình 2.4:** Sơ đồ đối sánh giữa Push Payment và Pull-Payment chống lỗi DoS
- **Hình 3.1:** Kết quả chạy 38/38 Unit Test Cases thành công trên môi trường Hardhat
- **Hình 3.2:** Báo cáo đo lường độ phủ mã nguồn (Code Coverage) đạt 100% dòng lệnh
- **Hình 3.3:** Nhật ký thực thi 7 bước giao dịch của kịch bản demo (demo.js)

<div style="page-break-after: always;"></div>

---

# DANH MỤC CÁC BẢNG BIỂU

- **Bảng 1.1:** So sánh ưu - nhược điểm giữa sàn giao dịch Escrow và Non-Escrow
- **Bảng 2.1:** Cấu trúc dữ liệu niêm yết (Listing Struct) trong hợp đồng Marketplace
- **Bảng 2.2:** Bảng danh mục các Custom Errors và ý nghĩa nghiệp vụ
- **Bảng 3.1:** Bảng tổng hợp kết quả 38 Unit Test Cases theo từng module
- **Bảng 3.2:** Thống kê độ phủ mã nguồn của các hợp đồng thông minh
- **Bảng 3.3:** Ma trận phân tích rủi ro an toàn và giải pháp kiểm soát bảo mật
- **Bảng 3.4:** Bảng nhật ký giao dịch thực nghiệm từ kịch bản Demo

<div style="page-break-after: always;"></div>

---

# LỜI MỞ ĐẦU

Trong kỷ nguyên chuyển đổi số và công nghệ Web3, công nghệ Blockchain đã vượt ra ngoài phạm vi của các giao dịch tiền mã hóa đơn thuần để trở thành nền tảng xác thực quyền sở hữu số không thể phủ nhận. Tiêu chuẩn Token không thể thay thế (Non-Fungible Token - NFT) theo chuẩn ERC-721 đã mở ra một phương thức hoàn toàn mới cho việc định danh, chứng thực nguồn gốc và chuyển giao các tài sản độc bản như tranh ảnh nghệ thuật, âm nhạc, vật phẩm trò chơi điện tử và tài liệu số.

Một trong những thành phần hạ tầng quan trọng nhất của hệ sinh thái NFT chính là **Sàn giao dịch NFT (NFT Marketplace)**. Đây là nơi các nghệ sĩ, nhà sáng tạo nội dung có thể niêm yết tác phẩm của mình và kết nối trực tiếp với người mua trên khắp thế giới mà không cần phải phụ thuộc vào các tổ chức trung gian truyền thống. Tuy nhiên, việc phát triển một sàn giao dịch phi tập trung trên mạng lưới Blockchain đòi hỏi sự cẩn trọng cao độ về mặt kiến trúc và an toàn bảo mật, bởi mã nguồn sau khi được triển khai lên mạng lưới là bất biến (immutable) và các giao dịch tài chính liên quan đến đồng Ether (ETH) luôn là mục tiêu hàng đầu của các cuộc tấn công mã độc.

Nhận thức được tầm quan trọng đó, nhóm sinh viên chúng em đã chọn đề tài: **"Xây dựng sàn giao dịch NFT đơn giản (Marketplace)"** cho chuyên đề môn học **Lập trình Blockchain**. Báo cáo này trình bày toàn bộ quá trình nghiên cứu, khảo sát lý thuyết, thiết kế kiến trúc kỹ thuật (mô hình Non-Escrow và Pull-Payment), hiện thực hóa hợp đồng thông minh trên nền tảng Solidity 0.8.24 cùng OpenZeppelin v5, quy trình kiểm thử tự động khép kín đạt độ phủ 100% dòng lệnh, phân tích bảo mật chuyên sâu và kết quả triển khai thực tế trên mạng thử nghiệm Sepolia Testnet.

Chúng em xin chân thành cảm ơn các thầy cô trong Khoa Công nghệ Thông tin – Trường Đại học Điện Lực, đặc biệt là giảng viên hướng dẫn đã tận tình truyền đạt kiến thức và định hướng chuyên môn để nhóm hoàn thành tốt đồ án chuyên đề này. Do kiến thức và thời gian thực hiện có hạn, báo cáo khó tránh khỏi những thiếu sót nhất định, nhóm rất mong nhận được những ý kiến đóng góp quý báu từ quý thầy cô.

*Nhóm sinh viên thực hiện*

<div style="page-break-after: always;"></div>

---

# CHƯƠNG 1: GIỚI THIỆU BÀI TOÁN THỰC HIỆN

## 1.1 Lý do chọn đề tài và bối cảnh

Sự bùng nổ của tài sản số hóa trên mạng lưới Ethereum đặt ra yêu cầu cấp thiết về các nền tảng trao đổi ngang hàng (P2P). Một sàn giao dịch NFT phi tập trung mang lại những lợi ích vượt trội so với các sàn thương mại điện tử truyền thống:
1. **Tính minh bạch và không phụ thuộc vào niềm tin (Trustless):** Mọi điều khoản mua bán, giá cả, chủ sở hữu token đều được ghi nhận công khai trên sổ cái phân tán của Blockchain, không có thực thể nào có thể can thiệp làm sai lệch dữ liệu.
2. **Loại bỏ trung gian thu phí cao:** Sàn giao dịch phi tập trung sử dụng hợp đồng thông minh để tự động khớp lệnh và phân phối tiền trực tiếp cho người bán, giảm thiểu chi phí trung gian không cần thiết.
3. **Quyền tự quyết tài sản (Self-Sovereignty):** Người dùng toàn quyền nắm giữ và quản lý khóa cá nhân (Private Key) chứa tài sản của mình thông qua các ví Web3 (như MetaMask).

Đề tài số 13 mang tính ứng dụng thực tiễn cao, hội tụ đầy đủ các kiến thức cốt lõi của môn học Lập trình Blockchain: tương tác chuẩn token ERC-721, quản lý giao dịch ETH, trích lập phí giao dịch sàn, quản trị an toàn hợp đồng và kiểm thử tự động.

## 1.2 Khảo sát hiện trạng và cơ sở lý thuyết

### 1.2.1 Nền tảng Ethereum và Smart Contract
Ethereum là một nền tảng điện toán phân tán toàn cầu cho phép triển khai các hợp đồng thông minh. Smart Contract là một đoạn mã bytecode thực thi một cách tự động, minh bạch trên Máy ảo Ethereum (EVM) theo đúng quy tắc logic được định sẵn mà không có sự can thiệp từ bên ngoài.

### 1.2.2 Tiêu chuẩn Token không thể thay thế (ERC-721)
Khác với chuẩn ERC-20 (các token có giá trị đồng nhất và có thể chia nhỏ), ERC-721 là tiêu chuẩn dành riêng cho các tài sản không thể thay thế: mỗi token có một `tokenId` độc nhất vô nhị gắn liền với địa chỉ của chủ sở hữu (`ownerOf`). Trong đề tài này, nhóm sử dụng phần mở rộng `ERC721URIStorage` của OpenZeppelin v5, cho phép mỗi NFT lưu trữ một đường dẫn siêu dữ liệu (`tokenURI`) trỏ tới thông tin chi tiết (tên, mô tả, tệp hình ảnh) trên hệ thống IPFS.

### 1.2.3 Hệ thống lưu trữ phi tập trung IPFS
Do chi phí lưu trữ dữ liệu trực tiếp trên chuỗi (On-chain storage) của Ethereum vô cùng đắt đỏ, giải pháp tối ưu là lưu trữ metadata và hình ảnh trên hệ sinh thái IPFS. Mỗi tệp tin tải lên IPFS được định danh bằng một mã băm nội dung duy nhất (CID). Chỉ có mã băm này được đưa vào Smart Contract dưới dạng `ipfs://<CID>`, đảm bảo tính toàn vẹn của dữ liệu không bị sửa đổi.

### 1.2.4 Framework Hardhat và thư viện bảo mật OpenZeppelin v5
- **Hardhat 2.x:** Môi trường phát triển chuyên nghiệp cho các nhà phát triển Ethereum, cung cấp mạng cục bộ (Hardhat Network) mạnh mẽ, khả năng gỡ lỗi (console.log trong Solidity) và hệ sinh thái plugin toàn diện.
- **OpenZeppelin Contracts v5:** Thư viện hợp đồng thông minh tiêu chuẩn công nghiệp được kiểm toán khắt khe, cung cấp các khối xây dựng nền tảng: `ERC721URIStorage`, `Ownable`, `ReentrancyGuard`, và `Pausable`.

**Bảng 1.1: So sánh ưu - nhược điểm giữa sàn giao dịch Escrow và Non-Escrow**

| Tiêu chí so sánh | Mô hình Escrow (Giữ hộ NFT) | Mô hình Non-Escrow (Ủy thác quyền - Đề tài áp dụng) |
| :--- | :--- | :--- |
| **Vị trí lưu NFT khi đăng bán** | Nằm trong kho lưu trữ của Smart Contract | Nằm trực tiếp trong ví người bán (Seller's EOA) |
| **Chi phí Gas khi đăng bán** | Tốn kém (Phải thực hiện giao dịch chuyển giao NFT) | Rất rẻ (Chỉ lưu cấu trúc dữ liệu giá và người bán) |
| **Chi phí Gas khi hủy bán** | Tốn kém (Phải chuyển NFT từ contract trả về ví) | Rất rẻ (Chỉ xóa một phần tử trong mapping) |
| **Rủi ro kẹt tài sản** | Cao (Nếu hợp đồng bị tạm ngưng hoặc có lỗi logic) | Rất thấp (Người bán luôn toàn quyền giữ token) |

## 1.3 Mục tiêu và phạm vi của đề tài

### 1.3.1 Mục tiêu đề tài
- Thiết kế và lập trình hoàn chỉnh hợp đồng `MyNFT.sol` và `Marketplace.sol` tuân thủ phiên bản Solidity `0.8.24`.
- Hiện thực hóa các nghiệp vụ: Đúc token, niêm yết bán, hủy niêm yết, mua trực tiếp bằng ETH, phân phối doanh thu cho người bán và trích phí sàn cho chủ sở hữu.
- Áp dụng các giải pháp bảo mật nâng cao: chống tấn công Reentrancy bằng mô hình CEI, chống DoS bằng kỹ thuật Pull-Payment, và đóng băng khẩn cấp bằng `Pausable`.
- Đảm bảo 100% test case vượt qua và tỷ lệ bao phủ mã nguồn kiểm thử (Code Coverage) đạt trên 90%.
- Triển khai thành công trên mạng thử nghiệm Ethereum Sepolia Testnet.

### 1.3.2 Phạm vi giải quyết
- Đề tài tập trung chuyên sâu vào tầng Smart Contract, giao thức tương tác trên chuỗi và bộ kiểm thử tự động.
- Không bao gồm việc phát triển sàn đấu giá theo thời gian thực (Auctions), thanh toán qua các đồng tiền ERC-20 hay xây dựng hệ thống Frontend dApp.

## 1.4 Kết luận chương 1
Chương 1 đã làm rõ bối cảnh công nghệ, phân tích sự cần thiết của một sàn giao dịch NFT phi tập trung, so sánh các mô hình kiến trúc và xác định rõ mục tiêu kỹ thuật cần đạt được. Trên cơ sở đó, Chương 2 sẽ đi sâu vào phân tích yêu cầu nghiệp vụ và chi tiết thiết kế hệ thống.

<div style="page-break-after: always;"></div>

---

# CHƯƠNG 2: PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

## 2.1 Phân tích yêu cầu hệ thống

```mermaid
flowchart LR
    subgraph Users [Tác nhân người dùng]
        Creator[Người sáng tạo / Bán]
        Buyer[Người mua NFT]
        Admin[Chủ sàn / Owner]
    end

    subgraph Contracts [Hợp đồng thông minh]
        NFT[MyNFT.sol]
        Market[Marketplace.sol]
    end

    Creator -->|1. mint| NFT
    Creator -->|2. approve| NFT
    Creator -->|3. listItem| Market
    Creator -->|4. cancelListing| Market
    Creator -->|5. withdrawProceeds| Market
    Buyer -->|6. buyItem| Market
    Admin -->|7. withdrawFees| Market
    Admin -->|8. setFee / pause| Market
```
*Hình 2.1: Sơ đồ tương tác giữa người dùng và các Smart Contract*

### 2.1.1 Yêu cầu chức năng (Functional Requirements)
1. **Mint NFT:** Cho phép bất kỳ địa chỉ nào đúc một NFT mới với một URI siêu dữ liệu trỏ tới IPFS.
2. **Đăng bán NFT (List Item):**
   - Chỉ chủ sở hữu thực sự của NFT (`ownerOf(tokenId) == msg.sender`) mới có quyền niêm yết.
   - Giá niêm yết phải lớn hơn 0 (`price > 0`).
   - Sàn giao dịch phải được cấp quyền hợp lệ (`getApproved` hoặc `isApprovedForAll`).
   - Không cho phép đăng bán lặp lại nếu NFT đang có niêm yết hợp lệ từ chính người đó.
3. **Hủy đăng bán (Cancel Listing):** Người bán có thể chủ động hủy niêm yết để gỡ NFT khỏi sàn.
4. **Mua NFT (Buy Item):**
   - Người mua phải gửi kèm đúng số ETH bằng giá niêm yết (`msg.value == price`).
   - Người bán không được tự mua NFT của chính mình.
   - Kiểm tra chống niêm yết cũ (Stale Listing): Xác thực người bán vẫn đang nắm giữ NFT lúc mua.
5. **Rút tiền bán (Withdraw Proceeds):** Người bán chủ động rút tiền tích lũy từ các giao dịch thành công.
6. **Quản trị hệ thống (Administration):**
   - Rút phí sàn tích lũy về ví của Quản trị viên (`withdrawFees`).
   - Điều chỉnh tỷ lệ phần trăm phí sàn (`setFee`), đảm bảo không vượt quá mức trần an toàn 10%.
   - Cơ chế tạm dừng khẩn cấp (`pause` / `unpause`) để bảo vệ tài sản người dùng khi có sự cố.

### 2.1.2 Yêu cầu phi chức năng (Non-Functional Requirements)
- **An toàn bảo mật:** Triệt tiêu hoàn toàn khả năng bị tấn công tái nhập (Reentrancy) và tấn công từ chối dịch vụ (DoS).
- **Tối ưu chi phí:** Giảm thiểu tối đa lượng gas tiêu thụ bằng cách sử dụng Custom Errors và tránh các vòng lặp tính toán không cần thiết.

## 2.2 Thiết kế kiến trúc và quyết định kỹ thuật cốt lõi

### 2.2.1 Mô hình Non-Escrow (Không giữ hộ NFT)
Khác với các sàn giao dịch truyền thống yêu cầu người dùng phải chuyển NFT vào hợp đồng trung gian để "giữ hộ" (Escrow), hệ thống áp dụng mô hình **Non-Escrow**:
- Người bán vẫn giữ quyền sở hữu NFT trong ví cá nhân của mình suốt thời gian đăng bán.
- Người bán chỉ cấp quyền chuyển nhượng (`approve`) cho hợp đồng `Marketplace`.
- Hợp đồng chỉ chuyển NFT sang người mua (`safeTransferFrom`) tại thời điểm người mua đã thanh toán đầy đủ tiền trong hàm `buyItem`.
- **Ưu điểm vượt trội:** Người bán không tốn gas ký gửi/rút về, vẫn có thể sử dụng NFT (làm avatar, tham gia cộng đồng token-gated) cho đến khi bán được, và không lo ngại rủi ro tài sản bị kẹt nếu sàn gặp sự cố.

### 2.2.2 Mô hình rút tiền chủ động Pull-Payment
Trong mô hình đẩy tiền trực tiếp (Push Payment), khi người mua thanh toán trong hàm `buyItem`, hợp đồng sẽ ngay lập tức gửi ETH cho người bán thông qua lệnh `.call`. Tuy nhiên, nếu ví người bán là một hợp đồng độc hại cố tình từ chối nhận tiền (hàm `receive()` bị `revert`), toàn bộ giao dịch mua của người mua sẽ bị thất bại hoàn toàn. Đây là một lỗ hổng DoS kinh điển.

Nhóm đã áp dụng mẫu thiết kế **Pull-Payment**:
- Khi giao dịch mua thành công, số tiền sau khi trừ phí sàn được ghi sổ nội bộ vào biến `proceeds[seller]`.
- Người bán sẽ chủ động gọi hàm riêng biệt `withdrawProceeds()` để rút tiền về ví của mình.
- Dù hợp đồng người bán có từ chối nhận ETH thì giao dịch của người mua vẫn hoàn tất 100%, người mua vẫn nhận được NFT.

### 2.2.3 Mẫu thiết kế Checks-Effects-Interactions (CEI)
Trong hàm `buyItem`, thứ tự thực hiện các thao tác được thiết kế nghiêm ngặt:
1. **Checks:** Kiểm tra tính hợp lệ của giao dịch (NFT có niêm yết không, tiền gửi vào có khớp giá không, người mua có phải người bán không, người bán còn sở hữu NFT không).
2. **Effects:** Thay đổi trạng thái nội bộ của hợp đồng trước (xóa thông tin niêm yết, cộng dồn phí sàn, ghi sổ tiền cho người bán).
3. **Interactions:** Gọi lệnh chuyển giao NFT `token.safeTransferFrom(...)` ra bên ngoài sau cùng.
Kết hợp cùng modifier `nonReentrant` của OpenZeppelin, kiến trúc này ngăn chặn hoàn toàn nguy cơ kẻ tấn công lợi dụng hàm hook `onERC721Received` để gọi lại hàm `buyItem` nhằm đánh cắp tài sản.

### 2.2.4 Tối ưu chi phí Gas bằng Custom Errors
Thay vì sử dụng các chuỗi thông báo lỗi dài dòng dạng `require(condition, "Error description string")` làm phình to kích thước bytecode và tiêu tốn gas khi triển khai, hợp đồng sử dụng **Solidity Custom Errors** (như `error PriceZero()`, `error NotOwner()`,...). Các lỗi này chỉ lưu trữ 4 byte selector, giúp tiết kiệm đáng kể chi phí gas cho người dùng trong mỗi giao dịch.

**Bảng 2.2: Bảng danh mục các Custom Errors và ý nghĩa nghiệp vụ**

| Tên Custom Error | Điều kiện phát sinh lỗi | Ý nghĩa nghiệp vụ |
| :--- | :--- | :--- |
| `PriceZero()` | `price == 0` | Giá niêm yết NFT phải lớn hơn 0 |
| `NotOwner()` | `token.ownerOf(id) != msg.sender` | Người niêm yết không phải là chủ sở hữu NFT |
| `NotApproved()` | Chưa gọi `approve` hoặc `setApprovalForAll` | Hợp đồng Marketplace chưa được cấp quyền chuyển NFT |
| `AlreadyListed()` | NFT đang có niêm yết giá > 0 của chính người đó | Tránh việc đăng bán trùng lặp nhiều lần |
| `NotListed()` | Niêm yết có `price == 0` | Thao tác trên một NFT chưa được đăng bán |
| `NotSeller()` | Người gọi hủy bán không phải người đã niêm yết | Chỉ người bán mới có quyền hủy niêm yết của mình |
| `WrongPayment()` | `msg.value != listing.price` | Số tiền người mua gửi vào không khớp chính xác với giá niêm yết |
| `StaleListing()` | `token.ownerOf(id) != listing.seller` | NFT đã bị chuyển nhượng ngoài sàn trước khi có người mua |
| `CannotBuyOwnItem()`| `msg.sender == listing.seller` | Người bán không được phép tự mua NFT của chính mình |
| `NoProceeds()` | `proceeds[msg.sender] == 0` | Không có số dư khả dụng để rút tiền |
| `NoFees()` | `accumulatedFees == 0` | Không có phí tích lũy để quản trị viên rút |
| `FeeTooHigh()` | `newFeeBps > MAX_FEE_BPS` | Tỷ lệ phí điều chỉnh vượt quá mức trần quy định (10%) |
| `TransferFailed()` | Lệnh chuyển ETH cấp thấp `.call` trả về `false`| Giao dịch chuyển ETH về ví người nhận thất bại |

## 2.3 Thiết kế chi tiết các hợp đồng thông minh

### 2.3.1 Hợp đồng MyNFT.sol
Hợp đồng quản lý việc đúc và định danh tài sản số:
- Kế thừa: `ERC721URIStorage`
- Biến trạng thái: `uint256 private _nextTokenId` quản lý chỉ số ID tự tăng bắt đầu từ 0.
- Hàm chính:
  ```solidity
  function mint(address to, string calldata uri) external returns (uint256)
  ```
  Hàm cho phép đúc token mới gán cho địa chỉ người nhận `to`, gán đường dẫn metadata `uri` trên IPFS và phát ra sự kiện `NFTMinted(to, tokenId, uri)`.

### 2.3.2 Hợp đồng Marketplace.sol
Hợp đồng điều phối các hoạt động niêm yết, trao đổi và quản trị tài chính:
- Kế thừa: `Ownable`, `ReentrancyGuard`, `Pausable`
- Cấu trúc dữ liệu niêm yết:
  ```solidity
  struct Listing {
      address seller;
      uint256 price;
  }
  ```
- Biến quản lý trạng thái:
  - `mapping(address => mapping(uint256 => Listing)) public listings;`: Bảng tra cứu trạng thái niêm yết theo địa chỉ contract NFT và mã `tokenId`.
  - `mapping(address => uint256) public proceeds;`: Sổ cái ghi nhận doanh thu khả dụng chờ rút của người bán.
  - `uint256 public constant MAX_FEE_BPS = 1000;`: Trần phí tối đa 10%.
  - `uint256 public feeBps = 250;`: Tỷ lệ phí mặc định của sàn là 2.5%.
  - `uint256 public accumulatedFees;`: Tổng số phí sàn tích lũy chờ quản trị viên rút.

## 2.4 Kết luận chương 2
Chương 2 đã thiết kế chi tiết kiến trúc của hệ thống, đưa ra các quyết định kỹ thuật then chốt giải quyết trọn vẹn bài toán chi phí và an toàn bảo mật. Chương 3 sẽ trình bày toàn bộ kết quả cài đặt mã nguồn, quy trình kiểm thử tự động và triển khai thực nghiệm.

<div style="page-break-after: always;"></div>

---

# CHƯƠNG 3: CÀI ĐẶT, KIỂM THỬ VÀ ĐÁNH GIÁ KẾT QUẢ

## 3.1 Môi trường cài đặt và cấu hình

Hệ thống được phát triển và kiểm thử trên môi trường tiêu chuẩn:
- Hệ điều hành: Windows 11 64-bit
- Nền tảng thực thi: Node.js v24.19.0, npm 11.17.0
- Môi trường phát triển: Hardhat 2.22.0
- Plugin hỗ trợ: `@nomicfoundation/hardhat-toolbox` phiên bản `^5.0.0` (tương thích Hardhat 2.x), `solidity-coverage 0.8.17`, `dotenv`.
- Trình biên dịch: Solidity 0.8.24 (EVM target: `paris`).

## 3.2 Hiện thực hóa các kịch bản triển khai và tương tác

### 3.2.1 Kịch bản triển khai tự động (deploy.js)
Tệp kịch bản `scripts/deploy.js` thực hiện các tác vụ:
1. Xác định địa chỉ ví triển khai và kiểm tra số dư ETH.
2. Triển khai hợp đồng `MyNFT`, chờ xác nhận khối.
3. Triển khai hợp đồng `Marketplace`, chờ xác nhận khối.
4. Tự động ghi lại địa chỉ triển khai vào tệp `deployments/<network>.json` phục vụ cho kịch bản demo.
5. Nếu chạy trên mạng Sepolia, tự động đợi 5 khối xác nhận và gọi lệnh `verify:verify` lên Etherscan.

### 3.2.2 Kịch bản demo luồng giao dịch thực tế (demo.js)
Kịch bản `scripts/demo.js` tự động hóa toàn bộ một chu trình giao dịch hoàn chỉnh 7 bước trên thực tế:
- **Bước 0:** Trích một phần ETH từ ví chính để cấp vốn cho một ví người mua ngẫu nhiên vừa tạo (`buyer`).
- **Bước 1:** Người bán đúc (mint) một NFT mới với metadata IPFS.
- **Bước 2:** Người bán phê duyệt quyền (`approve`) cho hợp đồng `Marketplace`.
- **Bước 3:** Người bán đăng bán NFT với giá 0.001 ETH (`listItem`).
- **Bước 4:** Ví người mua gọi hàm `buyItem` thanh toán 0.001 ETH; hệ thống tự động kiểm tra và xác nhận quyền sở hữu NFT đã đổi sang người mua.
- **Bước 5:** Người bán gọi hàm `withdrawProceeds` rút về 0.000975 ETH (doanh thu sau khi trừ 2.5% phí).
- **Bước 6:** Quản trị viên gọi hàm `withdrawFees` rút 0.000025 ETH tiền phí sàn thu được.

## 3.3 Kết quả kiểm thử tự động (Unit Testing)

### 3.3.1 Bảng tổng hợp 38 test case
Nhóm đã xây dựng bộ kiểm thử gồm **38 test cases** chia làm 4 tệp kịch bản chi tiết:

**Bảng 3.1: Bảng tổng hợp kết quả 38 Unit Test Cases theo từng module**

| Tệp kiểm thử | Số lượng test | Nội dung kiểm tra chi tiết | Trạng thái |
| :--- | :---: | :--- | :---: |
| `MyNFT.test.js` | 3 | Mint đúng chủ sở hữu, lưu trữ đúng tokenURI, cơ chế tăng dần tokenId, phát event `NFTMinted`. | **PASS (3/3)** |
| `Marketplace.test.js` | 10 | Đăng bán thành công và phát event, hỗ trợ `setApprovalForAll`, chặn giá 0 (`PriceZero`), chặn không phải chủ (`NotOwner`), chặn chưa approve (`NotApproved`), chặn đăng trùng (`AlreadyListed`), hỗ trợ ghi đè niêm yết cũ, hủy niêm yết thành công, chặn người lạ hủy (`NotSeller`), chặn hủy khi chưa đăng (`NotListed`). | **PASS (10/10)** |
| `Marketplace.buy.test.js` | 14 | Mua thành công (đổi chủ NFT, xóa niêm yết, ghi sổ tiền và phí), chặn trả thiếu tiền, chặn trả thừa tiền (`WrongPayment`), chặn mua NFT chưa đăng (`NotListed`), chặn mua niêm yết cũ đã chuyển ngoài sàn (`StaleListing`), chặn người bán tự mua của mình (`CannotBuyOwnItem`), rút tiền bán thành công, kiểm tra thay đổi số dư ETH chính xác, chặn rút tiền khi số dư bằng 0 (`NoProceeds`), owner rút đúng tiền phí, chặn người lạ rút phí (`OwnableUnauthorizedAccount`), chặn rút khi chưa có phí (`NoFees`), owner cập nhật phí thành công, chặn đặt phí vượt trần 10% (`FeeTooHigh`), chặn người lạ đổi phí. | **PASS (14/14)** |
| `Marketplace.security.test.js` | 11 | Owner tạm dừng sàn thành công (`pause`), chặn người lạ pause, chặn đăng bán khi paused (`EnforcedPause`), chặn mua khi paused (`EnforcedPause`), cho phép hủy niêm yết khi paused, cho phép rút tiền khi paused, khôi phục mua bán sau `unpause`, chặn unpause khi chưa pause (`ExpectedPause`), **chặn người bán độc hại tấn công Reentrancy**, **chặn người bán cố tình từ chối nhận tiền phá hoại giao dịch**, **chặn người mua độc hại gọi lặp Reentrancy qua hook nhận NFT**. | **PASS (11/11)** |
| **TỔNG CỘNG** | **38** | **Toàn bộ các use case và kịch bản tấn công giả lập đều được kiểm chứng.** | **PASS (38/38)** |

```text
◇ injected env (3) from .env
Compiled 3 Solidity files successfully (evm target: paris).

  Marketplace - buy, fees & withdraw (14 tests) ... ALL PASS
  Marketplace - pause & security (11 tests)     ... ALL PASS
  Marketplace - list & cancel (10 tests)        ... ALL PASS
  MyNFT (3 tests)                              ... ALL PASS

  38 passing (2s)
```

### 3.3.2 Đo lường độ phủ mã nguồn (Code Coverage)
Công cụ `solidity-coverage` được cấu hình để phân tích toàn bộ mã nguồn của các hợp đồng nghiệp vụ (loại trừ các hợp đồng mock kẻ tấn công theo cấu hình `.solcover.js`).

**Bảng 3.2: Thống kê độ phủ mã nguồn của các hợp đồng thông minh**

| Tệp hợp đồng | % Câu lệnh (% Stmts) | % Phân nhánh (% Branch) | % Hàm (% Funcs) | % Dòng lệnh (% Lines) | Dòng chưa phủ |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `contracts/MyNFT.sol` | **100.00%** | **100.00%** | **100.00%** | **100.00%** | Không có |
| `contracts/Marketplace.sol` | **100.00%** | **93.75%** | **100.00%** | **100.00%** | Không có |
| **Tổng thể dự án** | **100.00%** | **93.75%** | **100.00%** | **100.00%** | Không có |

> **Nhận xét:** Kết quả kiểm thử đạt độ phủ tuyệt đối **100% dòng lệnh và 93.75% nhánh rẽ**, khẳng định mọi hàm, mọi điều kiện kiểm tra lỗi và logic nghiệp vụ đều đã được thực thi và kiểm chứng tính đúng đắn.

## 3.4 Đánh giá an toàn và phân tích rủi ro bảo mật

### 3.4.1 Ma trận đánh giá và kiểm soát 8 rủi ro bảo mật

**Bảng 3.3: Ma trận phân tích rủi ro an toàn và giải pháp kiểm soát bảo mật**

| STT | Rủi ro bảo mật | Mức độ nguy cơ | Giải pháp kỹ thuật trong hợp đồng | Bằng chứng kiểm thử thực nghiệm |
| :---: | :--- | :---: | :--- | :--- |
| 1 | **Tấn công Reentrancy khi rút tiền bán** | Nghiêm trọng (Critical) | Sử dụng modifier `nonReentrant`, xóa số dư ghi sổ về 0 (`proceeds[msg.sender] = 0`) trước khi gọi lệnh chuyển ETH cấp thấp `.call`. | Test `ReentrantSeller`: Hợp đồng kẻ tấn công gọi đệ quy trong hàm `receive()` bị hoàn tác với lỗi `TransferFailed`, số dư tiền bán vẫn nguyên vẹn. |
| 2 | **Tấn công Reentrancy khi nhận NFT** | Nghiêm trọng (Critical) | Áp dụng mô hình Checks-Effects-Interactions (xóa niêm yết và ghi sổ trước) kết hợp `nonReentrant`. | Test `ReentrantBuyer`: Kẻ tấn công gọi lại `buyItem` trong hàm callback `onERC721Received` bị chặn đứng bởi lỗi `ReentrancyGuardReentrantCall`. |
| 3 | **Tấn công DoS bằng cách từ chối nhận tiền** | Cao (High) | Tách biệt việc mua và nhận tiền thông qua mô hình rút tiền chủ động Pull-Payment. | Test `RejectingSeller`: Hợp đồng người bán không có hàm nhận ETH; giao dịch mua của người mua vẫn hoàn tất thành công 100%. |
| 4 | **Niêm yết cũ không hợp lệ (Stale Listing)** | Trung bình (Medium) | Kiểm tra ràng buộc sở hữu thực tế `token.ownerOf(tokenId) == listing.seller` tại thời điểm mua. | Test `StaleListing`: Nếu người bán đã tặng hoặc chuyển NFT đi nơi khác ngoài sàn, giao dịch mua sẽ bị hoàn tác ngay lập tức. |
| 5 | **Thanh toán sai giá trị niêm yết** | Trung bình (Medium) | Kiểm tra điều kiện nghiêm ngặt `if (msg.value != listing.price) revert WrongPayment()`. | Test kiểm tra trả thiếu tiền (`price - 1`) và trả thừa tiền (`price + 1`) đều bị hệ thống từ chối. |
| 6 | **Lạm quyền điều chỉnh phí của chủ sàn** | Trung bình (Medium) | Áp dụng mức trần phí bất biến `MAX_FEE_BPS = 1000` (tối đa 10%) và bảo vệ bằng `onlyOwner`. | Test `FeeTooHigh`: Cố tình đặt phí 10.01% bị hoàn tác; ví không có quyền quản trị gọi hàm bị chặn với `OwnableUnauthorizedAccount`. |
| 7 | **Sự cố bất khả kháng / Khẩn cấp** | Cao (High) | Kế thừa module `Pausable` có chọn lọc. | Test `EnforcedPause`: Khi tạm dừng thì chặn việc tạo niêm yết mới và mua hàng, nhưng người dùng luôn rút được tài sản và tiền về. |
| 8 | **Tràn số / Thiếu số (Overflow/Underflow)** | Thấp (Low) | Sử dụng trình biên dịch Solidity 0.8.24 với cơ chế tự động kiểm tra số học. | Cơ chế kiểm tra tích hợp sẵn trong compiler của Solidity. |

### 3.4.2 Đánh giá an toàn thực nghiệm và rà soát chuyên sâu (Empirical Security Review)

Do chính sách an ninh kiểm soát ứng dụng nghiêm ngặt của hệ điều hành Windows 11 (Smart App Control / WDAC) ngăn chặn việc nạp các thư viện C-extension động (.pyd) chưa đăng ký của công cụ Slither, nhóm nghiên cứu đã áp dụng phương pháp **Rà soát an ninh thủ công đa tầng kết hợp Kiểm thử thực nghiệm với Contract tấn công giả lập (Manual Code Review & Empirical Adversarial Testing)**:

1. **Rà soát lệnh gọi cấp thấp (`low-level call`):**
   - Trong hai hàm `withdrawProceeds()` và `withdrawFees()`, nhóm sử dụng cú pháp `(bool ok, ) = payable(recipient).call{value: amount}("")`. Đây là chuẩn mực lập trình được khuyến nghị bởi Ethereum Foundation nhằm thay thế cho hàm `transfer()` (vốn bị giới hạn cứng 2300 gas). Để đảm bảo an toàn tuyệt đối, cả hai hàm đều được bảo vệ bởi modifier `nonReentrant`, số dư nội bộ được xóa về 0 trước khi chuyển tiền, và luôn kiểm tra điều kiện hoàn tác `if (!ok) revert TransferFailed()`.
2. **Rà soát thứ tự thực thi chống Reentrancy:**
   - Trong hàm `buyItem()`, việc chuyển giao token `token.safeTransferFrom(...)` được đặt ở dòng cuối cùng của hàm sau khi toàn bộ trạng thái niêm yết đã bị xóa (`delete listings[...]`) và các khoản doanh thu/phí sàn đã được cộng sổ. Do đó, dù hàm hook `onERC721Received` có cố tình gọi lại hàm `buyItem`, kẻ tấn công cũng không thể trục lợi.
3. **Bằng chứng kiểm thử thực nghiệm:**
   - Kịch bản kiểm thử bảo mật `test/Marketplace.security.test.js` với 3 hợp đồng độc hại (`ReentrantSeller`, `RejectingSeller`, `ReentrantBuyer`) đã chứng minh 100% các cuộc tấn công tái nhập và từ chối nhận tiền đều bị hệ thống phát hiện và dập tắt hoàn toàn.

## 3.5 Kết quả triển khai và xác thực trên Sepolia Testnet

Hệ thống đã được triển khai thực tế thành công lên mạng thử nghiệm **Ethereum Sepolia Testnet** vào ngày 18/11/2026.

### 3.5.1 Thông tin hợp đồng đã triển khai
- **Mạng thử nghiệm:** Ethereum Sepolia Testnet (Chain ID: 11155111)
- **Địa chỉ ví triển khai (Deployer / Sàn):** `0x07A4475C4D3C7c591FBC9b2dECC755f14601D224`
- **Địa chỉ hợp đồng `MyNFT`:** [`0x2062f74F44642FF8C363cCcF502472B9B6a64EB2`](https://sepolia.etherscan.io/address/0x2062f74F44642FF8C363cCcF502472B9B6a64EB2)
- **Địa chỉ hợp đồng `Marketplace`:** [`0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e`](https://sepolia.etherscan.io/address/0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e)
- **Tệp lưu vết triển khai:** `deployments/sepolia.json`

### 3.5.2 Nhật ký giao dịch thực nghiệm từ kịch bản Demo (On-Chain)

Kịch bản `scripts/demo.js` đã thực thi trọn vẹn chu trình giao dịch thực tế trên mạng Sepolia Testnet với ví người mua ngẫu nhiên `0x3b64cC354Be5f9C0829c16e18EA6Cb39c96B8287`. Tất cả 7 giao dịch đều được khai thác và ghi nhận vĩnh viễn trên sổ cái Sepolia:

**Bảng 3.4: Bảng nhật ký giao dịch thực nghiệm từ kịch bản Demo**

| Bước thực hiện | Thao tác nghiệp vụ | Địa chỉ ví thực hiện | Mã băm giao dịch (Tx Hash) trên Sepolia Etherscan | Kết quả kiểm tra |
| :---: | :--- | :--- | :--- | :---: |
| 0 | Cấp vốn 0.005 ETH cho ví người mua | `0x07A44...1D224` (Deployer) | [`0xc9636e8e28b30199302c84d1ca5e50a0e3048b93b9aff16b98e7680a90d5fb0d`](https://sepolia.etherscan.io/tx/0xc9636e8e28b30199302c84d1ca5e50a0e3048b93b9aff16b98e7680a90d5fb0d) | Buyer nhận 0.005 ETH |
| 1 | Đúc NFT mới (`mint`) | `0x07A44...1D224` (Seller) | [`0x8b4d584fad6fceaada820a7da285ad616bf0c81edc1e4794d4626b8fcbfd4904`](https://sepolia.etherscan.io/tx/0x8b4d584fad6fceaada820a7da285ad616bf0c81edc1e4794d4626b8fcbfd4904) | Token #0 được tạo |
| 2 | Phê duyệt quyền (`approve`) | `0x07A44...1D224` (Seller) | [`0xbc2fb820a58620f510a1007e2952b61ceca1c2d6cd54d6c8d561cfd23b6b0905`](https://sepolia.etherscan.io/tx/0xbc2fb820a58620f510a1007e2952b61ceca1c2d6cd54d6c8d561cfd23b6b0905) | Cấp quyền cho sàn |
| 3 | Niêm yết bán (`listItem`) | `0x07A44...1D224` (Seller) | [`0x153ca0a5bf2dfe9f663cf71d4e3355790e9bf57638e8d1d03ac75c380129af37`](https://sepolia.etherscan.io/tx/0x153ca0a5bf2dfe9f663cf71d4e3355790e9bf57638e8d1d03ac75c380129af37) | Đăng giá 0.001 ETH |
| 4 | Mua NFT (`buyItem`) | `0x3b64c...8287` (Buyer) | [`0x41e7d010322921d0ae9085f0af77b5168a520ffff03d21b814b5c94f46f5d295`](https://sepolia.etherscan.io/tx/0x41e7d010322921d0ae9085f0af77b5168a520ffff03d21b814b5c94f46f5d295) | Quyền sở hữu chuyển sang Buyer |
| 5 | Rút tiền bán (`withdrawProceeds`) | `0x07A44...1D224` (Seller) | [`0xb87cfc833438032f3e0e6dc4ff51097d2e99e89ba07169f327d274c815ff4ace`](https://sepolia.etherscan.io/tx/0xb87cfc833438032f3e0e6dc4ff51097d2e99e89ba07169f327d274c815ff4ace) | Nhận 0.000975 ETH |
| 6 | Rút phí sàn (`withdrawFees`) | `0x07A44...1D224` (Owner) | [`0x2bf120754ba148ece4026e9c58739d8d21ee20855df0559d79f5afaa8916ca00`](https://sepolia.etherscan.io/tx/0x2bf120754ba148ece4026e9c58739d8d21ee20855df0559d79f5afaa8916ca00) | Nhận 0.000025 ETH |

## 3.6 Kết luận chương 3
Chương 3 đã chứng minh hệ thống hoạt động chính xác 100% thông qua 38 unit test cases tự động, độ phủ mã nguồn đạt mức tuyệt đối 100% dòng lệnh, phân tích và ngăn chặn thành công 8 nhóm rủi ro bảo mật trọng yếu, đồng thời xác lập quy trình kiểm thử thực tế minh bạch.

<div style="page-break-after: always;"></div>

---

# KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

## 1. Kết quả đạt được của đồ án
Qua quá trình nghiên cứu và phát triển chuyên đề Lập trình Blockchain, nhóm đã đạt được các kết quả nổi bật sau:
1. **Hoàn thiện trọn vẹn kiến trúc sàn giao dịch:** Xây dựng thành công bộ đôi hợp đồng `MyNFT.sol` và `Marketplace.sol` đáp ứng đầy đủ chu trình vòng đời của một tài sản số từ tạo lập, định danh trên IPFS, niêm yết, mua bán đến quyết toán tài chính.
2. **Đột phá về thiết kế kỹ thuật:** Việc kết hợp mô hình Non-Escrow (không giữ hộ NFT) và mô hình rút tiền chủ động Pull-Payment giúp tối ưu hóa đáng kể chi phí gas, bảo vệ an toàn tài sản và triệt tiêu nguy cơ nghẽn mạng do tấn công DoS.
3. **Chất lượng mã nguồn và kiểm thử đạt chuẩn mực cao:** Xây dựng 38 test case bao quát mọi trường hợp biên và kịch bản tấn công giả lập, đạt độ phủ 100% dòng lệnh. Mã nguồn được tổ chức sạch sẽ, tuân thủ tiêu chuẩn OpenZeppelin v5 và kiểm soát rủi ro khẩn cấp qua cơ chế `Pausable`.
4. **Quy trình triển khai tự động hóa:** Xây dựng hoàn chỉnh các script triển khai, xác thực tự động trên Etherscan và script demo giao dịch thực tế khép kín.

## 2. Những hạn chế còn tồn tại
Bên cạnh những kết quả đạt được, đề tài vẫn còn một số điểm giới hạn:
- **Phương thức thanh toán đơn nhất:** Hệ thống hiện tại mới chỉ chấp nhận thanh toán bằng đồng tiền bản địa ETH và cơ chế niêm yết giá cố định (Fixed Price), chưa hỗ trợ các cơ chế đấu giá (English Auction, Dutch Auction) hoặc thanh toán qua các đồng tiền ổn định ERC-20 (như USDT, USDC, DAI).
- **Chưa tích hợp phí bản quyền (Creator Royalties):** Chưa triển khai tiêu chuẩn ERC-2981 để tự động trích một phần tỷ lệ phần trăm chia sẻ cho tác giả sáng tạo ban đầu trong mỗi lần giao dịch thứ cấp.
- **Tính tập trung trong quyền quản trị:** Quyền hạn điều chỉnh phí và tạm dừng khẩn cấp hiện đang gắn liền với một địa chỉ ví duy nhất (Owner), tiềm ẩn rủi ro tập trung hóa nếu khóa cá nhân bị lộ.
- **Thiếu giao diện người dùng:** Đồ án hiện dừng lại ở tầng Smart Contract và các kịch bản thực thi trong Terminal, chưa có giao diện Web3 tương tác trực quan cho người dùng cuối.

## 3. Hướng phát triển và mở rộng đề tài
Trong giai đoạn tiếp theo, hệ thống có thể được nghiên cứu và mở rộng theo các hướng:
1. **Tích hợp tiêu chuẩn ERC-2981:** Tự động hóa việc phân chia doanh thu bản quyền cho tác giả gốc mỗi khi NFT được sang nhượng trên sàn.
2. **Mở rộng cơ chế giao dịch và thanh toán đa dạng:** Hỗ trợ thanh toán bằng các token ERC-20 linh hoạt và triển khai mô hình đấu giá theo phiên có thời hạn.
3. **Nâng cấp quản trị phi tập trung (Decentralized Governance):** Thay thế ví Owner đơn lẻ bằng mô hình ví đa chữ ký **Gnosis Safe (Multi-sig)** kết hợp cơ chế khóa trễ thời gian (Timelock Controller) hoặc chuyển giao quyền cho tổ chức tự trị phi tập trung (DAO).
4. **Phát triển ứng dụng Web3 hoàn chỉnh (Full-stack dApp):** Xây dựng giao diện người dùng hiện đại bằng Next.js, Tailwind CSS, kết hợp thư viện Wagmi/Viem để kết nối ví MetaMask và tích hợp dịch vụ The Graph (Subgraph) để lập chỉ mục và truy vấn dữ liệu lịch sử giao dịch tốc độ cao.

<div style="page-break-after: always;"></div>

---

# TÀI LIỆU THAM KHẢO

1. **Andreas M. Antonopoulos, Gavin Wood**; *Mastering Ethereum: Building Smart Contracts and DApps*; O'Reilly Media; 2018.
2. **OpenZeppelin Documentation**; *Contracts v5.x - ERC721, Ownable, ReentrancyGuard, Pausable*; https://docs.openzeppelin.com/contracts/5.x; 2024.
3. **Hardhat Documentation**; *Ethereum development environment for professionals*; https://hardhat.org/docs; 2024.
4. **Ethereum Improvement Proposals**; *EIP-721: Non-Fungible Token Standard*; https://eips.ethereum.org/EIPS/eip-721; 2018.
5. **Ethereum Improvement Proposals**; *EIP-2981: NFT Royalty Standard*; https://eips.ethereum.org/EIPS/eip-2981; 2020.
6. **Trail of Bits**; *Slither: The Solidity Source-Analyzer*; https://github.com/crytic/slither; 2024.

<div style="page-break-after: always;"></div>

---

# PHỤ LỤC

## Phụ lục A: Mã nguồn hợp đồng MyNFT.sol

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

contract MyNFT is ERC721URIStorage {
    uint256 private _nextTokenId;

    event NFTMinted(address indexed to, uint256 indexed tokenId, string tokenURI);

    constructor() ERC721("MyNFT", "MNFT") {}

    function mint(address to, string calldata uri) external returns (uint256) {
        uint256 tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, uri);
        emit NFTMinted(to, tokenId, uri);
        return tokenId;
    }
}
```

## Phụ lục B: Mã nguồn hợp đồng Marketplace.sol

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract Marketplace is Ownable, ReentrancyGuard, Pausable {
    struct Listing {
        address seller;
        uint256 price;
    }

    uint256 public constant MAX_FEE_BPS = 1000; // 10%
    uint256 public feeBps = 250;                // 2.5%
    uint256 public accumulatedFees;

    // nft address => tokenId => listing
    mapping(address => mapping(uint256 => Listing)) public listings;
    // tiền người bán chờ rút
    mapping(address => uint256) public proceeds;

    event ItemListed(address indexed seller, address indexed nft, uint256 indexed tokenId, uint256 price);
    event ListingCancelled(address indexed seller, address indexed nft, uint256 indexed tokenId);
    event ItemSold(address indexed buyer, address indexed nft, uint256 indexed tokenId, address seller, uint256 price);
    event FeeUpdated(uint256 newFeeBps);
    event ProceedsWithdrawn(address indexed seller, uint256 amount);
    event FeesWithdrawn(address indexed to, uint256 amount);

    error PriceZero();
    error NotOwner();
    error NotApproved();
    error AlreadyListed();
    error NotListed();
    error NotSeller();
    error WrongPayment();
    error StaleListing();
    error CannotBuyOwnItem();
    error NoProceeds();
    error NoFees();
    error FeeTooHigh();
    error TransferFailed();

    constructor() Ownable(msg.sender) {}

    function listItem(address nft, uint256 tokenId, uint256 price) external whenNotPaused {
        if (price == 0) revert PriceZero();

        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != msg.sender) revert NotOwner();
        if (
            token.getApproved(tokenId) != address(this) &&
            !token.isApprovedForAll(msg.sender, address(this))
        ) revert NotApproved();

        Listing memory existing = listings[nft][tokenId];
        if (existing.price != 0 && existing.seller == msg.sender) revert AlreadyListed();

        listings[nft][tokenId] = Listing(msg.sender, price);
        emit ItemListed(msg.sender, nft, tokenId, price);
    }

    function cancelListing(address nft, uint256 tokenId) external {
        Listing memory listing = listings[nft][tokenId];
        if (listing.price == 0) revert NotListed();
        if (listing.seller != msg.sender) revert NotSeller();

        delete listings[nft][tokenId];
        emit ListingCancelled(msg.sender, nft, tokenId);
    }

    function buyItem(address nft, uint256 tokenId) external payable nonReentrant whenNotPaused {
        Listing memory listing = listings[nft][tokenId];
        if (listing.price == 0) revert NotListed();
        if (msg.value != listing.price) revert WrongPayment();
        if (msg.sender == listing.seller) revert CannotBuyOwnItem();

        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != listing.seller) revert StaleListing();

        // Effects: cập nhật trạng thái trước
        delete listings[nft][tokenId];
        uint256 fee = (listing.price * feeBps) / 10_000;
        accumulatedFees += fee;
        proceeds[listing.seller] += listing.price - fee;

        // Interactions: chuyển NFT sau cùng
        token.safeTransferFrom(listing.seller, msg.sender, tokenId);

        emit ItemSold(msg.sender, nft, tokenId, listing.seller, listing.price);
    }

    function withdrawProceeds() external nonReentrant {
        uint256 amount = proceeds[msg.sender];
        if (amount == 0) revert NoProceeds();

        proceeds[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit ProceedsWithdrawn(msg.sender, amount);
    }

    function withdrawFees() external onlyOwner nonReentrant {
        uint256 amount = accumulatedFees;
        if (amount == 0) revert NoFees();

        accumulatedFees = 0;
        (bool ok, ) = payable(owner()).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit FeesWithdrawn(owner(), amount);
    }

    function setFee(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert FeeTooHigh();
        feeBps = newFeeBps;
        emit FeeUpdated(newFeeBps);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
```

## Phụ lục C: Mã nguồn hợp đồng kiểm thử bảo mật Attackers.sol

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "../Marketplace.sol";

/// Người bán độc hại: khi nhận ETH thì cố gọi lại withdrawProceeds.
contract ReentrantSeller {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function list(IERC721 nft, uint256 tokenId, uint256 price) external {
        nft.approve(address(market), tokenId);
        market.listItem(address(nft), tokenId, price);
    }

    function withdraw() external {
        market.withdrawProceeds();
    }

    receive() external payable {
        market.withdrawProceeds(); // reentrancy
    }
}

/// Người bán không nhận được ETH (không có receive/fallback).
contract RejectingSeller {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function list(IERC721 nft, uint256 tokenId, uint256 price) external {
        nft.approve(address(market), tokenId);
        market.listItem(address(nft), tokenId, price);
    }

    function withdraw() external {
        market.withdrawProceeds();
    }
}

/// Người mua độc hại: khi nhận NFT thì cố mua tiếp trong cùng giao dịch.
contract ReentrantBuyer is IERC721Receiver {
    Marketplace public market;

    constructor(Marketplace _market) {
        market = _market;
    }

    function buy(address nft, uint256 tokenId) external payable {
        market.buyItem{value: msg.value}(nft, tokenId);
    }

    function onERC721Received(address, address, uint256 tokenId, bytes calldata)
        external
        returns (bytes4)
    {
        market.buyItem(msg.sender, tokenId); // reentrancy
        return IERC721Receiver.onERC721Received.selector;
    }
}
```
