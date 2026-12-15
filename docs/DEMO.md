# Kịch bản demo toàn bộ chức năng Atalier

Bản đầy đủ khoảng 45 phút, đi theo thứ tự dưới đây. Phần tấn công và phòng thủ có kịch bản chi tiết riêng ở [SECURITY_DEMO.md](SECURITY_DEMO.md). Nếu chỉ có 15 phút, xem mục **Bản rút gọn** ở cuối.

| Phần | Nội dung | Thời gian |
| --- | --- | --- |
| 1 | Mở đầu, Phòng tranh, chuyển ngôn ngữ | 5 phút |
| 2 | Tài khoản và đăng nhập | 5 phút |
| 3 | Giao dịch NFT trên blockchain | 8 phút |
| 4 | Cửa hàng VND và 3 cách thanh toán | 7 phút |
| 5 | Bảo mật: tấn công thật và phòng thủ | 20 phút |
| 6 | Kiểm duyệt nội dung và hỗ trợ | 3 phút |
| 7 | Vận hành: sao lưu, Telegram, HTTPS | 3 phút |

## Bố trí màn hình

| Ở đâu | Dùng để | Đăng nhập |
| --- | --- | --- |
| **Cửa sổ A**: Chrome thường | Chủ sàn, các trang Quản trị | Ví chủ sàn (thẻ **Bằng ví**) + mã 2FA |
| **Cửa sổ B**: Chrome ẩn danh (Ctrl+Shift+N) | Người dùng bị tấn công, bị chặn IP, demo KYC | Không đăng nhập sẵn |
| **Cửa sổ C**: Microsoft Edge (hoặc một hồ sơ Chrome khác) | Đăng nhập Google/GitHub, mua ở Cửa hàng VND | Đã đăng nhập sẵn Google và GitHub trong trình duyệt, để không phải gõ mật khẩu trước lớp |
| Bảng điều khiển tấn công | Phần 5 | Lối tắt **Demo tấn công Atalier** ngoài Desktop, hoặc Ctrl+Alt+T |
| Điện thoại | Google Authenticator (mã 2FA), Telegram (chat với bot @Atalier_bot) | |

MetaMask dùng chung cho mọi cửa sổ Chrome: đổi ví ở cửa sổ này thì cửa sổ kia cũng đổi theo. Đặt tên 3 ví trong MetaMask cho dễ chọn:

- **Chủ sàn**: ví sở hữu hợp đồng, có quyền quản trị.
- **Người mua**: ví đã xác minh KYC, có ít nhất 0,02 SepoliaETH.
- **Ví chưa xác minh**: ví mới tạo, không cần ETH, dùng cho phần demo KYC (trong SECURITY_DEMO.md gọi là "Tài khoản 2").

## 0. Chuẩn bị

### Trạng thái web ngày 15/12 (đã kiểm tra, chỉ đọc)

- Ví chủ sàn đã bật 2FA, đã duyệt KYC, không bị khóa.
- Chế độ bảo vệ đang là **IDS**, không có IP nào bị chặn.
- Phòng tranh có khoảng 22 tác phẩm đang bán, gần như tất cả thuộc ví chủ sàn.
- Cửa hàng VND có 5 món đang bán.
- PayPal sandbox đã chạy trọn vẹn: một đơn hoàn tất lúc 16:59 ngày 14/12.
- Chuyển khoản VietQR đã được SePay tự xác nhận: một đơn tạo lúc 11:02 ngày 14/12 chuyển sang hoàn tất sau 33 giây.
- Google và GitHub đang liên kết với cùng một tài khoản (tài khoản ví, không phải ví chủ sàn). Tài khoản này **đã bật 2FA** và có email đã xác minh.
- **Chưa có** tài khoản `demo_2fa`: phải tạo theo bước chuẩn bị của SECURITY_DEMO.md.

### Tối nay

1. **Ví Người mua**
   - Trong MetaMask chọn ví Chủ sàn, bấm **Gửi**, chuyển 0,02 SepoliaETH sang ví Người mua.
   - Chọn ví Người mua rồi mở `https://atalier.click`. Nếu có băng vàng "chưa được xác minh KYC" thì làm KYC cho ví này ngay tối nay: trên băng vàng bấm **Đăng nhập bằng ví để xác minh** và ký, vào **Tài khoản → Xác minh**, gửi hồ sơ bằng ảnh `docs/demo/giay-to-mau-kyc.png`, rồi đăng nhập lại bằng ví Chủ sàn và vào **Quản trị → Xác minh KYC** bấm **Duyệt**.
2. **Ví chưa xác minh**: trong MetaMask bấm **Thêm tài khoản** để tạo ví mới, rồi làm bước 3 phần "Làm một lần" của SECURITY_DEMO.md với ví này.
3. **Tài khoản thử PayPal**: vào `developer.paypal.com`, **Testing Tools → Sandbox Accounts**, tìm tài khoản loại **Personal**, bấm **⋮ → View/edit account** để xem email và mật khẩu thử. Ghi ra giấy. Đây là tài khoản ảo, chỉ có tiền ảo.
4. **Cửa sổ C**: mở Edge, đăng nhập sẵn Google và GitHub (đúng tài khoản đã liên kết với Atalier). Thử bấm **Tiếp tục với Google** ở `https://atalier.click/login` một lần: web sẽ hỏi mã 2FA của tài khoản đó.
5. **Telegram**: ở cửa sổ chủ sàn mở **Quản trị → Giám sát an ninh**, thẻ Telegram, bấm **Gửi tin thử**. Điện thoại phải nhận được tin.
6. **Bảng điều khiển tấn công**: bấm Ctrl+Alt+T một lần, thấy trang `http://127.0.0.1:7070` là được, rồi đóng cửa sổ PowerShell của tool.

### Trước giờ demo ít nhất 15 phút

- Làm mục "Trước giờ demo" của SECURITY_DEMO.md: đăng nhập cửa sổ A bằng ví chủ sàn, tạo `demo_2fa` trong cửa sổ B, mở bảng điều khiển tấn công.
- Lý do: mỗi IP chỉ có **10 lượt trong 15 phút** cho đăng ký, đăng nhập bằng mật khẩu, đăng nhập bằng ví và nhập mã 2FA. Bấm **Tiếp tục với Google/GitHub** không tính vào 10 lượt này, nhưng nhập mã 2FA sau đó thì có tính.

## 1. Mở đầu và Phòng tranh (5 phút)

1. Mở `https://atalier.click` ở cửa sổ B. Hộp thoại **"Website đồ án — đọc trước khi giao dịch"** hiện ra: web nói rõ phần NFT chạy trên mạng thử Sepolia, còn chuyển khoản ở Cửa hàng VND là tiền thật. Bấm **Tôi đã hiểu**.
2. **Phòng tranh**:
   - thanh chỉ số trên cùng: **Đang bán**, **Giá sàn**, **Khối lượng**;
   - lọc theo danh mục (Nghệ thuật sinh tự động, Vật phẩm game, Âm nhạc...), sắp xếp **Giá tăng**, **Giá giảm**, **Mới niêm yết**;
   - đổi kiểu xem **Lưới** / **Bảng**; gõ "Cửu Long" vào ô tìm kiếm;
   - cuối trang có phân trang "Hiển thị 1–12 trên ...".
3. Mở một tác phẩm, ví dụ **Cửu Long (Lot 006)**:
   - ảnh SVG được lưu thẳng trên blockchain, không cần máy chủ ảnh;
   - bảng **Thuộc tính**, **Lịch sử** (Mint, Niêm yết) có link sang Etherscan để xem giao dịch thật trên Sepolia;
   - **Metadata gốc**: dữ liệu đọc từ hợp đồng;
   - bấm **Chia sẻ** để chép link, dán vào Telegram hoặc Zalo: hiện thẻ xem trước có ảnh và tên tác phẩm.
4. **Chuyển ngôn ngữ**: bấm **English** trên đầu trang.
   - Toàn bộ giao diện, mô tả tác phẩm, vùng cảm hứng ("Mekong Delta") và thuộc tính chuyển sang tiếng Anh; tên tác phẩm "Cửu Long" giữ tiếng Việt vì là tên riêng.
   - Đổi ngôn ngữ không tải lại trang. Bấm **Tiếng Việt** để quay lại.
5. Câu chốt: "Dữ liệu NFT nằm trên blockchain nên không sửa được; web chỉ đọc và hiển thị, bản dịch chỉ áp dụng lúc hiển thị."

## 2. Tài khoản và đăng nhập (5 phút)

1. Ở cửa sổ C mở `https://atalier.click/login`:
   - trên cùng là **Tiếp tục với Google** và **Tiếp tục với GitHub**;
   - bên dưới là hai thẻ **Bằng ví** (ký bằng MetaMask, không cần mật khẩu) và **Mật khẩu**.
2. Bấm **Tiếp tục với Google**: Google xác nhận rồi quay về web, web đòi **mã 2FA** vì tài khoản này đã bật xác thực hai lớp. Nhập mã từ Google Authenticator.
   - Câu chốt: "Đăng nhập bằng Google vẫn phải qua 2FA nếu tài khoản đã bật."
3. Mở **Tài khoản**, đi qua 4 thẻ:
   - **Đăng nhập & bảo mật**: Google và GitHub đã **Liên kết** (có nút **Hủy liên kết**), khung **Xác thực hai lớp (2FA)** ghi **Đang bật từ ...**;
   - **Xác minh**: xác minh email và **Xác minh KYC (đủ 18 tuổi)**;
   - **Đơn hàng**: các đơn ở Cửa hàng VND và mã sở hữu;
   - **Dữ liệu & tài khoản**: nút xóa tài khoản. Chỉ cho xem, **không bấm xóa**.
4. Mở `https://atalier.click/register` (không cần gửi): có **Đăng ký nhanh với Google/GitHub**, ô **"Tôi không phải là người máy"** của Google reCAPTCHA chống bot, và các ô đồng ý điều khoản.
5. Mở **Quên mật khẩu**: web gửi link đặt lại mật khẩu qua email; đặt lại xong thì mọi phiên đăng nhập cũ bị đăng xuất.
6. Câu chốt: "Tài khoản chủ sàn chỉ đăng nhập được bằng ví, không đăng nhập bằng Google hay mật khẩu, nên lộ email cũng không chiếm được quyền quản trị."

## 3. Giao dịch NFT trên blockchain (8 phút)

Làm ở cửa sổ A. Mỗi giao dịch trên Sepolia mất khoảng 15–30 giây; trong lúc chờ thì giải thích.

1. **Đúc NFT**: MetaMask chọn ví Chủ sàn, mở **NFT của tôi → Đúc NFT mới**.
   - Chọn **Tranh sinh Địa hình**, chọn một mô-típ, xem ảnh xem trước sinh bằng thuật toán.
   - Có thêm các cách khác: **Mẫu thẻ / bìa số** (vật phẩm game, vé sự kiện, bìa nhạc), **Tải ảnh từ máy**, **Nhập Token URI**.
   - Bấm **Đúc NFT (Mint)**, xác nhận trong MetaMask. Xong thì NFT mới nằm ở thẻ **Đang sở hữu**.
2. **Niêm yết**: ở NFT vừa đúc bấm **Niêm yết**, nhập giá (ví dụ 0.001), xác nhận trong MetaMask. Mở Phòng tranh: tác phẩm hiện **Đang bán**.
3. **Mua**: trong MetaMask chọn ví **Người mua**, mở một tác phẩm đang bán, bấm **Mua ngay · ... ETH**, xác nhận.
   - Trang báo **Mua thành công Lot ...**; chủ sở hữu trên trang chi tiết đổi sang ví người mua.
   - Cửa sổ A có thể hiện băng "Bạn đăng nhập bằng ví ... nhưng MetaMask đang chọn ví ...". **Không** bấm nút trên băng đó.
4. **Hoạt động**: mở trang **Hoạt động**, các sự kiện Mint, Niêm yết, Bán vừa làm hiện ngay mà không cần tải lại trang.
5. **Phí sàn 10%**: chọn lại ví Chủ sàn, mở **Quản trị**:
   - **Số dư phí có thể rút** đã tăng thêm 10% giá vừa bán;
   - bấm **Rút phí về ví owner** và xác nhận;
   - có thêm **Cập nhật phí sàn** và **Tạm dừng / Mở lại** sàn. Nếu demo **Tạm dừng** thì phải bấm **Mở lại** ngay sau đó.
6. **Hủy bán** (tùy chọn): **NFT của tôi → Đang niêm yết → Hủy bán**.
7. Câu chốt:
   - "Tiền đi thẳng từ ví người mua sang ví người bán qua hợp đồng, sàn không giữ tiền của ai."
   - "Chỉ ví chủ sở hữu hợp đồng mới đổi được phí, rút phí hay tạm dừng sàn; quyền này nằm trong hợp đồng, không nằm ở web."

## 4. Cửa hàng VND và 3 cách thanh toán (7 phút)

Làm ở cửa sổ C (đã đăng nhập bằng Google ở phần 2). Cửa hàng VND bán ấn bản số ngoài chuỗi: người mua nhận **mã sở hữu**, không phải NFT.

1. Mở **Cửa hàng VND**, chỉ vào giá VND, giá USD cho PayPal và giá quy ra ETH Sepolia. Bấm **Chọn thanh toán** ở món rẻ nhất (Vịnh đá vôi, 25.000 ₫).
2. **PayPal (sandbox, tiền ảo)**:
   - chọn PayPal, web chuyển sang `sandbox.paypal.com`;
   - đăng nhập bằng tài khoản Personal thử đã ghi ở bước chuẩn bị, bấm thanh toán;
   - PayPal đưa về web, hiện **"Thanh toán PayPal thành công cho đơn ..."**;
   - đơn ghi hoàn tất, mã sở hữu bắt đầu bằng `TEST-`, số hàng còn lại không giảm vì là đơn thử.
3. **ETH Sepolia**: chọn ETH Sepolia, MetaMask (ví Người mua) xác nhận chuyển. Web đọc giao dịch trên chuỗi rồi hoàn tất đơn.
4. **Chuyển khoản ngân hàng (VietQR), tiền thật**:
   - chọn chuyển khoản: mã QR đã điền sẵn số tiền và nội dung `SEVQR ATS...`;
   - **cách 1, có chuyển thật**: quét bằng app ngân hàng và chuyển 25.000 ₫. Khoảng 30 giây sau, SePay báo về và đơn tự chuyển sang hoàn tất, không ai bấm tay. Nếu tài khoản có email đã xác minh, email biên nhận kèm mã sở hữu được gửi tới;
   - **cách 2, không chuyển**: chỉ giải thích luồng, rồi bấm **Hủy đơn**.
   - Nói rõ: "Đây là tiền thật. Chuyển sai hoặc muộn thì hoàn tiền thủ công theo Điều khoản sử dụng."
5. Ở cửa sổ A mở **Quản trị → Đơn Cửa hàng VND**:
   - danh sách đơn, dòng **Lần cuối SePay gọi tới**;
   - nút **Xác nhận đã nhận tiền** để giao hàng bằng tay khi SePay lỗi (sau khi xem sao kê), và nút đánh dấu đã hoàn tiền.
6. Ở cửa sổ C mở **Tài khoản → Đơn hàng**: thấy đơn vừa mua và mã sở hữu.

## 5. Bảo mật: tấn công thật và phòng thủ (20 phút)

Làm theo [SECURITY_DEMO.md](SECURITY_DEMO.md), các mục 2 đến 8. Thêm hai điểm:

- **Telegram**: đặt điện thoại cạnh laptop hoặc chiếu màn hình điện thoại.
  - Bot gửi tin khi có SQL Injection, XSS, NoSQL Injection, duyệt thư mục, chặn IP, sai mã 2FA và thao tác quản trị.
  - Cùng một loại cảnh báo trong 10 phút chỉ gửi một tin, sau đó gộp thành một tin tổng; nên không phải dòng nào trên trang Giám sát an ninh cũng có tin riêng.
  - Kịch bản **Dò mật khẩu** không tạo tin Telegram, vì bot chỉ báo khi một IP sai từ 10 lần trong 10 phút, còn công cụ dừng ở lần thứ 3 do reCAPTCHA.
- **Mục 8 (KYC)**: dùng **Ví chưa xác minh**, không dùng ví Người mua.

## 6. Kiểm duyệt nội dung và hỗ trợ (3 phút)

1. Ở cửa sổ C, mở một tác phẩm, bấm **Báo cáo vi phạm**, chọn lý do (ví dụ **Xâm phạm quyền tác giả**), gửi.
2. Ở cửa sổ A mở **Quản trị → Kiểm duyệt nội dung**, thẻ **Báo cáo**: thấy báo cáo vừa gửi; xử lý bằng cách ẩn tác phẩm hoặc bỏ qua báo cáo.
   - Nếu đã ẩn: thẻ **NFT đã ẩn** có tác phẩm đó, bấm **Bỏ ẩn** để trả lại như cũ.
   - Câu chốt: "NFT trên chuỗi không xóa được, nhưng sàn có quyền không hiển thị nội dung vi phạm."
3. Ở cửa sổ C mở **Hỗ trợ**, điền **Gửi yêu cầu hỗ trợ**, bấm **Gửi yêu cầu**. Ở cửa sổ A, thẻ **Yêu cầu hỗ trợ** của trang Kiểm duyệt: mở yêu cầu, trả lời, rồi bấm **Đóng yêu cầu**.

## 7. Vận hành: sao lưu, Telegram, HTTPS (3 phút)

1. **Sao lưu**: trang Giám sát an ninh, bộ lọc **Hệ thống**: dòng **Sao lưu dữ liệu** (3:15 sáng mỗi ngày) và **Kiểm tra phục hồi** (sáng Chủ nhật).
2. **Google Drive**: mở thư mục `Atelier-backups` trên Drive.
   - Mỗi ngày một file `.gpg`, giữ 30 ngày.
   - File được mã hóa AES-256 trên máy chủ trước khi gửi đi, nên Google chỉ giữ dữ liệu đã khóa; mất mật khẩu giải mã thì không ai mở được.
   - Trên máy chủ vẫn giữ 7 bản gần nhất; muốn tải bản mới nhất về laptop thì chạy `.\deploy\pull-backup.ps1`.
3. **Telegram**: thẻ Telegram trong Giám sát an ninh, bấm **Gửi tin thử**, điện thoại nhận tin ngay.
4. **HTTPS**: chỉ vào ổ khóa trên thanh địa chỉ. Web chạy sau Cloudflare, máy chủ gốc chỉ nhận kết nối từ Cloudflare (đã demo ở SECURITY_DEMO.md mục 6).
5. **Trang thông tin**: Hướng dẫn mua NFT lần đầu, Điều khoản (có mục hoàn tiền Cửa hàng VND), Chính sách dữ liệu (nêu rõ dữ liệu gửi cho Google, PayPal, SePay, Resend, Telegram), Chính sách an ninh.

## Bản rút gọn 15 phút

| Thời gian | Làm gì |
| --- | --- |
| 2 phút | Phần 1, bước 2–4: Phòng tranh, chi tiết tác phẩm, đổi sang English |
| 3 phút | Phần 3, bước 3–5: mua một tác phẩm, trang Hoạt động, phí sàn |
| 3 phút | Phần 4, bước 2 và 5: thanh toán PayPal sandbox, trang Đơn Cửa hàng VND |
| 5 phút | SECURITY_DEMO.md mục 5: bật IPS, bấm XSS, NoSQL, SQL Injection, IP bị chặn tự động, bỏ chặn; điện thoại nhận tin Telegram |
| 2 phút | Phần 7, bước 1–2: sao lưu và thư mục Google Drive |

## Khi có sự cố

Xem thêm bảng sự cố ở cuối SECURITY_DEMO.md.

| Tình huống | Cách xử lý |
| --- | --- |
| MetaMask báo sai mạng | Bấm **Chuyển sang Sepolia** trên đầu trang |
| Nút mua báo ví chưa xác minh KYC | MetaMask đang chọn nhầm ví; chọn ví Người mua |
| Giao dịch chờ quá lâu | Sepolia đôi khi chậm; nói trong lúc chờ, hoặc mở Etherscan từ thông báo để xem giao dịch đang chờ |
| PayPal sandbox chậm hoặc báo lỗi | Thử lại; đơn cũ tự hết hạn, không trừ tiền vì là tiền ảo |
| Chuyển khoản xong mà sau 2 phút đơn chưa hoàn tất | Mở app ngân hàng xem đã trừ tiền chưa, rồi ở **Đơn Cửa hàng VND** bấm **Xác nhận đã nhận tiền** |
| Telegram không có tin mới | Cảnh báo cùng loại trong 10 phút được gộp; bấm **Gửi tin thử** để chứng minh bot vẫn chạy |
| Đăng nhập báo gửi quá nhiều yêu cầu | Đã hết 10 lượt trong 15 phút; dùng Google/GitHub ở cửa sổ C, hoặc chỉ trình bày bằng lời |

## Sau buổi demo

- Nếu đã bấm **Tạm dừng** sàn: bấm **Mở lại**.
- Nếu đã ẩn tác phẩm: **Kiểm duyệt nội dung → NFT đã ẩn → Bỏ ẩn**.
- Làm mục "Sau buổi demo" của SECURITY_DEMO.md: chọn chế độ IDS hay IPS, tắt bảng điều khiển tấn công, xóa `demo_2fa` nếu không cần.
