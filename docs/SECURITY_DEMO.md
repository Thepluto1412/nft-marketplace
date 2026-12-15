# Kịch bản demo bảo mật: tấn công thật vào atalier.click và cách web phòng thủ

Thời lượng khoảng 20 phút. Đây là phần 5 của [DEMO.md](DEMO.md) (kịch bản demo toàn bộ chức năng). Người demo điều khiển hai cửa sổ đặt cạnh nhau trên máy chiếu:

- **Bên trái, kẻ tấn công**: bảng điều khiển demo tấn công `http://127.0.0.1:7070`, chạy trên laptop. Mỗi nút gửi một kiểu tấn công thật tới web.
- **Bên phải, người phòng thủ**: trang **Giám sát an ninh** `https://atalier.click/admin/security`, đăng nhập bằng ví chủ sàn. Cảnh báo hiện ra trong khoảng 3 giây.

Mọi yêu cầu tấn công chỉ nhắm vào web của nhóm, gửi tuần tự, tối đa 45 yêu cầu mỗi lượt. Công cụ không gây quá tải và không vượt được ô xác minh Google reCAPTCHA.

> **Giới hạn đăng nhập.** Mỗi IP chỉ được 10 lượt đăng nhập (bằng mật khẩu hay bằng ví), đăng ký hoặc nhập mã 2FA trong 15 phút. Buổi demo dùng khoảng 9 lượt. Vì vậy:
> - làm xong mục 1 trước giờ demo ít nhất 15 phút;
> - không bấm thử các kịch bản tấn công trong 15 phút trước giờ demo (riêng "Header bảo mật" thì bấm thử được).

## 1. Chuẩn bị

### Làm một lần, từ trước ngày demo

1. **Bật 2FA cho ví chủ sàn** (đã làm; kiểm tra ngày 15/12 vẫn đang bật). Đăng nhập bằng ví chủ sàn, vào **Tài khoản**, bật **Xác thực hai lớp (2FA)** bằng Google Authenticator, rồi lưu 8 mã khôi phục ở nơi riêng.
   - Khung 2FA ghi **Đang bật từ …**, và trang **Quản trị** không còn băng cảnh báo "Tài khoản quản trị chưa bật xác thực hai lớp".
   - Từ đây, đăng nhập bằng ví chủ sàn thì ký xong vẫn phải nhập mã 6 số.
2. **Xác minh KYC cho ví chủ sàn** (đã làm; kiểm tra ngày 15/12 vẫn còn hiệu lực). Gần như mọi tác phẩm đang bán đều thuộc ví chủ sàn. Ví này chưa được duyệt KYC thì mọi tác phẩm đó hiện **Chờ xác minh** và không ai mua được.
   - Vào **Tài khoản**, khung **Xác minh KYC (đủ 18 tuổi)**: nhập họ tên, ngày sinh, chọn ảnh giấy tờ giả (bước 4), tích hai ô, bấm **Gửi hồ sơ xác minh**.
   - Vào **Quản trị → Xác minh KYC**, bấm **Duyệt**. Hộp thoại báo đây là ví của chính bạn, và nhật ký ghi "(tự duyệt)", vì hệ thống chỉ có một quản trị viên.
   - Mở Phòng tranh: các tác phẩm hiện lại **Đang bán**.
3. **Tạo ví thứ hai cho phần demo KYC (mục 8).**
   - Trong MetaMask, thêm một tài khoản mới (**Tài khoản 2**). Không cần ETH.
   - Mở `chrome://extensions`, vào **Chi tiết** của MetaMask, bật **Cho phép ở chế độ ẩn danh**.
   - Trong một cửa sổ ẩn danh, chọn Tài khoản 2 trong MetaMask và kết nối nó với `atalier.click` (MetaMask hỏi thì đồng ý). Không đăng nhập. Xong thì chọn lại ví chủ sàn.
4. **Ảnh giấy tờ giả**: dùng ảnh mẫu `docs/demo/giay-to-mau-kyc.png` (thẻ ghi rõ "MẪU, KHÔNG CÓ GIÁ TRỊ", họ tên Nguyễn Văn Demo, sinh 01/01/2000). Không dùng ảnh CCCD thật của bất kỳ ai.

### Trước giờ demo ít nhất 15 phút

1. Trên Chrome có MetaMask (ví chủ sàn), mở `https://atalier.click/login`, chọn thẻ **Bằng ví**, bấm **Ký để đăng nhập**, ký trong MetaMask, nhập mã 2FA, rồi mở `https://atalier.click/admin/security`. Kiểm tra:
   - chế độ đang là **IDS · Chỉ phát hiện**;
   - mục **IP đang bị chặn** trống;
   - MetaMask đang chọn ví chủ sàn, và Phòng tranh có tác phẩm **Đang bán** (không phải **Chờ xác minh**);
   - luồng cảnh báo có thể còn các dòng từ lần nhóm chạy thử trên web thật chiều 9/12 (Dò file, XSS, CSRF, Sao lưu dữ liệu...). Đó là dữ liệu thật, không cần xóa; nếu thầy hỏi thì giải thích đó là lần kiểm tra trước buổi demo.
2. Mở một **cửa sổ ẩn danh** (Ctrl+Shift+N). Cửa sổ này không có phiên chủ sàn, nên sẽ thấy băng báo khi IP bị chặn.
3. Trong cửa sổ ẩn danh, tạo sẵn tài khoản 2FA:
   - đăng ký một tài khoản mật khẩu, ví dụ `demo_2fa`;
   - vào **Tài khoản**, bật **Xác thực hai lớp (2FA)** bằng Google Authenticator trên điện thoại;
   - lưu 8 mã khôi phục;
   - đăng xuất.
4. Nhấp đúp lối tắt **Demo tấn công Atalier** ngoài Desktop (hoặc bấm Ctrl+Alt+T). Trang `http://127.0.0.1:7070` tự mở; chọn đích **Web thật (atalier.click)**. Nếu máy không có lối tắt, mở PowerShell tại thư mục repo và chạy:

   ```powershell
   node tools/attack-demo/server.js
   ```

5. Mở Telegram trên điện thoại, vào cuộc trò chuyện với bot **@Atalier_bot**. Các đòn SQL Injection, XSS, NoSQL, duyệt thư mục, chặn IP, sai mã 2FA và thao tác quản trị đều có tin báo; cùng một loại trong 10 phút chỉ gửi một tin rồi gộp lại.

## 2. Mở đầu: các lớp bảo vệ (1 phút)

- Mở `https://atalier.click/security` (trang **Chính sách an ninh**), lướt qua 8 mục: mục tiêu, các lớp bảo vệ, phân quyền, nhật ký, sao lưu, quy trình xử lý sự cố, hướng dẫn an toàn, báo cáo lỗ hổng.
- Quay lại trang Giám sát an ninh, chỉ vào dải **Các lớp bảo vệ**: Cloudflare → Nginx → Tường lửa ứng dụng → Ứng dụng → Trình duyệt → Dữ liệu.
- Câu chốt: "Một lớp bị vượt qua thì lớp sau vẫn chặn."

## 3. Đăng nhập an toàn: xác thực hai lớp (2 phút)

Làm trước các đòn tấn công, khi IP chưa có lần đăng nhập sai nào nên chưa bị đòi xác minh reCAPTCHA.

1. Trong cửa sổ ẩn danh, đăng nhập `demo_2fa` bằng mật khẩu.
2. Trang chuyển sang bước xác thực hai lớp và đòi mã 6 số.
3. Cố ý nhập sai một mã:
   - trang báo "Mã xác thực không đúng hoặc đã hết hạn.";
   - bên phải hiện dòng **Sai mã 2FA**.
4. Nhập mã đúng từ Google Authenticator: vào được tài khoản.
5. Câu chốt:
   - "Kẻ gian có mật khẩu cũng không đăng nhập được nếu không cầm điện thoại."
   - "Mỗi mã chỉ dùng được một lần. Sai 5 lần thì khóa nhập mã 15 phút."
   - "Khóa bí mật 2FA được mã hóa AES-256-GCM trong cơ sở dữ liệu."
6. Bên phải mở **Tài khoản**: ví chủ sàn cũng bật 2FA (**Đang bật từ …**). Câu chốt: "Tài khoản ví cũng bật được 2FA. Ký bằng ví chủ sàn xong vẫn phải nhập mã, nên kẻ gian lấy được ví mà không có điện thoại thì vẫn không vào được các trang quản trị của website."

## 4. Chế độ IDS: phát hiện và ghi lại (3 phút)

| Bấm kịch bản | Bên trái thấy | Bên phải thấy | Nói gì |
| --- | --- | --- | --- |
| **Header bảo mật** | 6 header đều "Có" | không có cảnh báo | HSTS, CSP, X-Frame-Options... bảo vệ người dùng ngay tại trình duyệt |
| **SQL Injection** | bước 1–2 **Đi qua**, bước 3 **Bị từ chối** (đăng nhập thất bại) | 3 dòng **SQL Injection** (**Đã ghi lại**) và 1 dòng **Đăng nhập sai** | IDS chỉ phát hiện, không chặn. Dữ liệu vẫn an toàn vì MongoDB không chạy câu lệnh SQL và dữ liệu luôn được truyền như chuỗi |
| **Dò file nhạy cảm** | bước 1–4 **Bị từ chối** (404, "Không có gì để lấy"), bước 5 **Đi qua** | 4 dòng **Dò file nhạy cảm**, 1 dòng **Duyệt thư mục** | `.env`, `.git` không bao giờ được trả về, và mỗi lượt dò đều để lại dấu vết |
| **Công cụ quét tự động** | 2 bước **Đã chặn**, lớp **Cloudflare** (403) | không có dòng mới, vì yêu cầu bị chặn ở Cloudflare, chưa tới máy chủ | Kẻ tấn công thường quét trước khi đánh. Lớp ngoài cùng là Cloudflare đã nhận ra sqlmap, Nikto và chặn trước; nếu lọt qua Cloudflare thì WAF của web vẫn bắt được (nhóm đã thử ở máy local) |
| **Giả mạo địa chỉ IP** | 1 bước **Đi qua** | 1 dòng **XSS** ghi **IP thật** của laptop, không phải `203.0.113.66` | Nginx chỉ tin IP do Cloudflare cung cấp, không giả được IP để trốn |

Bấm vào một dòng cảnh báo để mở chi tiết: đường dẫn, tham số và mẫu bị bắt (ví dụ `' OR 1=1 --`).

## 5. Bật IPS: phát hiện và chặn (3 phút)

1. Bên phải, bấm **IPS · Phát hiện và chặn**.
   - Trong luồng cảnh báo hiện dòng **Thao tác quản trị**: "Đổi chế độ bảo vệ IDS → IPS".
   - Câu chốt: mọi thao tác của chủ sàn đều bị ghi nhật ký.
2. Bấm **XSS (chèn mã script)**:
   - bước 1–2 **Đã chặn**, lớp "Tường lửa ứng dụng (WAF)", mã 403;
   - bước 3 **Đã chặn**, lớp "Trình duyệt (CSP)": kể cả khi mã độc lọt vào trang thì trình duyệt cũng không chạy nó.
3. Bấm **NoSQL Injection**: 2 bước **Đã chặn** (WAF). Đây là kiểu tấn công nhắm vào MongoDB mà web đang dùng.
4. Bấm **SQL Injection**:
   - bước 1 **Đã chặn** (WAF). Đây là yêu cầu tấn công thứ 5 kể từ lúc bật IPS, nên IP bị **tự động chặn 10 phút**;
   - bước 2–3 **Đã chặn**, lớp "IPS: IP đã bị chặn";
   - bên phải hiện dòng **Chặn IP** "Tự động chặn IP … trong 10 phút", và mục **IP đang bị chặn** có IP của laptop, đếm ngược từ 10:00.
5. Chuyển sang cửa sổ ẩn danh và tải lại trang: băng đỏ **"IP của bạn đang bị chặn tạm thời"** hiện ra, kèm "Tự mở lại sau …".
6. Bên trái bấm thử bất kỳ kịch bản nào: mọi bước gửi tới máy chủ đều **Đã chặn**, lớp "IPS: IP đã bị chặn".
7. Bên phải vẫn dùng được, vì phiên của chủ sàn không bị chặn. Bấm **Bỏ chặn**:
   - cửa sổ ẩn danh tải lại thì hết băng đỏ;
   - luồng cảnh báo hiện dòng **Thao tác quản trị**: "Bỏ chặn IP …".

> Phải bỏ chặn IP như bước 7 trước khi sang mục 6, nếu không các kịch bản sau đều bị chặn từ đầu.

## 6. Các đòn còn lại (3 phút, vẫn ở IPS)

| Bấm kịch bản | Kết quả | Lớp chặn |
| --- | --- | --- |
| **Dò mật khẩu** | 2 lần sai (**Bị từ chối**), lần 3 **Đã chặn** vì máy chủ đòi **reCAPTCHA**, công cụ không vượt được ô "Tôi không phải là người máy" nên dừng | Sau 3 lần sai của IP (tính cả lượt đăng nhập SQL Injection ở mục 4), trình duyệt hiện ô "Tôi không phải là người máy" của Google reCAPTCHA; công cụ tấn công không vượt được ô này nên dừng, còn người dùng thật chỉ cần đánh dấu ô. Sai 5 lần thì tên đăng nhập bị khóa 15 phút. Bên phải hiện các dòng **Đăng nhập sai** |
| **Spam yêu cầu** | lưới ô xanh, khoảng từ yêu cầu thứ 31 chuyển đỏ (429). Nếu trong 1 phút trước đó vừa chạy kịch bản có ô tìm kiếm thì ô đỏ đến sớm hơn (ví dụ thứ 27) | Mỗi IP chỉ được tìm kiếm 30 lần mỗi phút; ngoài cùng có Nginx (20 yêu cầu/giây) và Cloudflare (DDoS). Bên phải hiện dòng **Vượt giới hạn tần suất** |
| **Giả mạo yêu cầu (CSRF)** | 3 bước **Đã chặn**, lớp "Chống CSRF" (403) | Yêu cầu có Origin lạ hoặc thiếu Origin bị từ chối; cookie đặt SameSite=Strict. Bên phải hiện 3 dòng **Giả mạo yêu cầu (CSRF)** |
| **Nhúng trang (clickjacking)** | **Đã chặn**, khung nhúng bên dưới để trống | Trình duyệt từ chối vì X-Frame-Options: DENY và frame-ancestors 'none' |
| **Đánh thẳng vào máy chủ gốc** | **Đã chặn**, lớp "Nginx (đóng kết nối)" | Máy chủ gốc chỉ nhận kết nối từ Cloudflare (Nginx đóng ngay, mã 444), nên không thể vòng qua Cloudflare để đánh sập máy chủ |

## 7. Phân quyền, quản lý người dùng, nhật ký, sao lưu (4 phút)

- **Phân quyền**:
  - Trong cửa sổ ẩn danh (đang đăng nhập `demo_2fa`), mở `https://atalier.click/admin/security`: trang báo "Trang này chỉ dành cho tài khoản đăng nhập bằng ví chủ sàn" và không hiện dữ liệu nào.
  - Quyền chủ sàn chỉ đến từ ví sở hữu hợp đồng Marketplace. Hợp đồng còn có quyền riêng: chỉ chủ sở hữu được tạm dừng sàn, đổi phí, rút phí.
- **Quản lý người dùng** (cửa sổ ẩn danh vẫn đang đăng nhập `demo_2fa`):
  1. Bên phải mở **Quản trị → Quản lý người dùng** (`https://atalier.click/admin/users`). Chỉ vào cột **Đăng nhập gần nhất** và **Xác thực 2 lớp**: chủ sàn rà soát tài khoản định kỳ, đúng ý "đánh giá định kỳ quyền truy cập" trong slide.
  2. Ở dòng `demo_2fa`, bấm **Khóa**, ghi lý do `Demo khóa tài khoản vi phạm`, rồi bấm **Khóa tài khoản**.
  3. Sang cửa sổ ẩn danh, tải lại trang: `demo_2fa` đã bị đăng xuất. Khóa là đăng xuất ngay trên mọi thiết bị.
  4. Đăng nhập lại `demo_2fa` bằng mật khẩu đúng: trang báo "Tài khoản này đã bị quản trị viên khóa. Lý do: Demo khóa tài khoản vi phạm". Nếu gõ sai mật khẩu thì web chỉ báo sai mật khẩu, để người lạ không dò được tài khoản nào đang bị khóa.
  5. Bên phải bấm **Mở khóa** ở dòng `demo_2fa`.
  6. Câu chốt: "Không ai khóa hay xóa được tài khoản chủ sàn. Muốn xóa tài khoản phải gõ lại tên để xác nhận. Mọi thao tác khóa, mở khóa, xóa đều vào nhật ký."
  7. Nếu thầy hỏi "khóa ví rồi người đó gọi thẳng hợp đồng thì sao?":
     - Website chặn mọi giao dịch đi qua website: ví bị khóa không đúc, niêm yết hay mua được; tác phẩm ví đó đang bán chuyển sang **Tạm ngừng bán**; ví đó vẫn hủy niêm yết và rút tiền của mình được.
     - Hợp đồng trên blockchain là công khai, ai cũng gọi được, nên giao dịch gọi thẳng vào hợp đồng (ví dụ qua Etherscan) thì website không chặn được. Muốn chặn tận gốc phải thêm danh sách chặn vào hợp đồng rồi triển khai lại hợp đồng mới.
- **Nhật ký**: bên phải bấm bộ lọc **Quản trị** để thấy các thao tác đổi chế độ, bỏ chặn IP, khóa và mở khóa tài khoản vừa làm.
- **Sao lưu**:
  - Bấm bộ lọc **Hệ thống** để thấy hai loại dòng:
    - **Sao lưu dữ liệu**: mỗi ngày lúc 3:15 sáng, giữ 7 bản, kèm mã SHA-256;
    - **Kiểm tra phục hồi**: khôi phục vào cơ sở dữ liệu riêng rồi đối chiếu số bản ghi.
  - Mỗi bản sao lưu còn được mã hóa AES-256 trên máy chủ rồi gửi lên thư mục `Atelier-backups` trên Google Drive, giữ 30 ngày; Google chỉ giữ file đã khóa. Mở thư mục đó trên Drive để chỉ cho thầy. Sao lưu hay kiểm tra phục hồi lỗi thì bot Telegram báo ngay.
  - Trên laptop chạy lệnh dưới để tải bản sao lưu mới nhất về máy và kiểm tra mã băm. Đây là bản sao ngoại tuyến:

    ```powershell
    .\deploy\pull-backup.ps1
    ```

## 8. Xác minh KYC 18+ trước khi giao dịch (3 phút)

Atelier có nội dung dành cho người từ 18 tuổi trở lên, nên ví phải được xác minh đủ 18 tuổi mới đúc, niêm yết hay mua NFT được trên website.

Trước khi bắt đầu: nếu mục **IP đang bị chặn** ở bên phải có IP của laptop thì bấm **Bỏ chặn**.

1. Trong MetaMask, chọn **Tài khoản 2** (ví chưa xác minh).
   - Bên phải có thể hiện băng "Bạn đăng nhập bằng ví … nhưng MetaMask đang chọn ví …". **Không** bấm nút trên băng đó, vì sẽ mất phiên chủ sàn. Các thao tác quản trị vẫn chạy bình thường.
2. Trong cửa sổ ẩn danh (đã đăng xuất `demo_2fa` ở mục 7), mở `https://atalier.click`. Nếu trang chưa hiện ví thì bấm nút kết nối ví.
   - Băng vàng hiện: "Ví … chưa được xác minh KYC. Atelier có nội dung dành cho người từ 18 tuổi trở lên…".
   - Mở một tác phẩm đang bán: khu vực mua báo ví chưa được xác minh KYC nên chưa mua được trên website.
3. Trên băng vàng, bấm **Đăng nhập bằng ví để xác minh** và ký bằng Tài khoản 2. Trang **Tài khoản** có khung **Xác minh KYC (đủ 18 tuổi)**, nhãn **Chưa xác minh**.
4. Thử người chưa đủ tuổi: nhập họ tên giả, chọn ngày sinh cách đây 17 năm.
   - Dưới ô hiện ngay "Bạn chưa đủ 18 tuổi nên không thể xác minh để giao dịch trên Atelier.", và nút gửi bị tắt.
   - Câu chốt: "Máy chủ cũng tự tính tuổi theo ngày ở Việt Nam và từ chối hồ sơ dưới 18 tuổi, kể cả khi ai đó gửi thẳng vào API. Ảnh vừa tải lên khi đó bị xóa ngay."
5. Sửa ngày sinh cho đủ 18 tuổi, chọn ảnh giấy tờ giả, tích hai ô xác nhận, bấm **Gửi hồ sơ xác minh**.
   - Ảnh xem trước hiện ra. Ảnh được nén lại và bỏ thông tin đi kèm như vị trí chụp ngay trên máy, trước khi gửi.
   - Nhãn chuyển sang **Chờ duyệt**.
6. Bên phải mở **Quản trị → Xác minh KYC** (`https://atalier.click/admin/kyc`), thẻ **Chờ duyệt**:
   - thấy ví, họ tên, ngày sinh và số tuổi;
   - bấm **Xem ảnh giấy tờ**, chỉ vào dòng "Mỗi lần xem ảnh đều được ghi vào nhật ký quản trị.";
   - bấm **Duyệt**, rồi **Duyệt** trong hộp thoại.
7. Quay lại cửa sổ ẩn danh, tải lại trang (F5):
   - băng vàng biến mất;
   - khung KYC ghi **Đã xác minh** và "Ảnh giấy tờ, họ tên và ngày sinh đã được xóa khỏi máy chủ.";
   - mở lại tác phẩm đang bán: nút mua đã bấm được (không cần mua thật).
8. Bên phải mở trang Giám sát an ninh, bộ lọc **Quản trị**: có dòng "Xem ảnh giấy tờ KYC của ví …" và "Duyệt KYC cho ví …".
9. Câu chốt:
   - "Ví chưa xác minh không đúc, niêm yết hay mua được trên website. Tác phẩm của người bán chưa xác minh chuyển sang **Chờ xác minh** và không bán được."
   - "Đây là KYC mô phỏng với ảnh giấy tờ giả. Ảnh CCCD thật là dữ liệu cá nhân nhạy cảm theo Nghị định 13/2023, nên web chỉ giữ ảnh tới lúc duyệt xong rồi xóa ngay; sau đó chỉ còn trạng thái đã xác minh."
   - Nếu thầy hỏi người dùng gọi thẳng hợp đồng thì sao: giống khóa ví, website không chặn được giao dịch gọi thẳng vào hợp đồng. Muốn chặn tận gốc phải đưa danh sách ví đã xác minh vào hợp đồng mới.
10. Trong MetaMask, chọn lại ví chủ sàn.

## 9. Đối chiếu với yêu cầu của giảng viên

| Slide | Nhóm đã làm | Demo ở mục |
| --- | --- | --- |
| Chính sách bảo mật và nâng cao nhận thức | Trang `/security`: chính sách, quy trình xử lý sự cố, hướng dẫn an toàn cho người dùng, cách báo cáo lỗ hổng; `/.well-known/security.txt` | 2 |
| Tường lửa ứng dụng web (WAF) | WAF tự viết bắt SQLi, XSS, NoSQL Injection, duyệt thư mục, dò file, công cụ quét. Có hai chế độ IDS/IPS, tự chặn IP, chặn IP thủ công, giới hạn tần suất | 4, 5, 6 |
| Phòng chống DDoS | Cloudflare làm proxy, ẩn IP gốc; Nginx chỉ nhận IP Cloudflare và giới hạn 20 yêu cầu/giây mỗi IP; ứng dụng giới hạn tần suất theo từng nhóm API | 6 |
| Quản lý và phân quyền người dùng | Ba vai trò (khách, người dùng, chủ sàn), quyền chủ sàn theo ví on-chain, trang Quản lý người dùng (rà soát, khóa, mở khóa, xóa tài khoản), 2FA cho cả tài khoản mật khẩu và tài khoản ví (kể cả ví chủ sàn), xác minh KYC 18+ trước khi giao dịch, nhật ký thao tác quản trị, khóa đăng nhập, captcha | 3, 7, 8 |
| Sao lưu và phục hồi dữ liệu | Sao lưu tự động hằng ngày, giữ 7 bản trên máy chủ, mã SHA-256, bản mã hóa AES-256 trên Google Drive giữ 30 ngày, bản ngoại tuyến trên laptop, kiểm tra phục hồi hằng tuần từ bản trên Drive | 7 |

## 10. Khi có sự cố trong lúc demo

| Tình huống | Cách xử lý |
| --- | --- |
| Bên trái báo lớp **Cloudflare** chặn | Đây cũng là một lớp phòng thủ (lớp ngoài cùng); giải thích rồi chạy kịch bản khác |
| IP bị chặn ngoài ý muốn | Bấm **Bỏ chặn** ở trang Giám sát an ninh (phiên chủ sàn không bị chặn) |
| Trang giám sát báo quá nhiều yêu cầu (429) | Chờ 1 phút: trình duyệt và công cụ dùng chung giới hạn 120 yêu cầu mỗi phút |
| Đăng nhập báo tên đăng nhập đang bị khóa | Tên đó bị khóa 15 phút; dùng tài khoản khác hoặc chờ |
| Đăng nhập báo gửi quá nhiều yêu cầu | Đã dùng hết 10 lượt trong 15 phút; chờ, hoặc chỉ trình bày bằng lời |
| Đăng nhập mật khẩu hiện ô reCAPTCHA | Bình thường khi IP đã có 3 lần đăng nhập sai: trình duyệt hiện ô "Tôi không phải là người máy" của Google, người dùng thật chỉ cần đánh dấu ô rồi bấm Đăng nhập lại |
| Mạng hoặc web thật không vào được | Chạy bản trên máy (backend, frontend) và đổi đích bảng điều khiển sang **Máy local** |
| Đăng nhập bằng ví chủ sàn đòi mã 2FA mà không có điện thoại | Nhập một trong 8 mã khôi phục đã lưu (mỗi mã chỉ dùng một lần) |
| Phòng tranh không còn tác phẩm **Đang bán**, các tác phẩm ghi **Chờ xác minh** | Ví chủ sàn chưa được duyệt KYC hoặc vừa bị thu hồi. Vào **Tài khoản** gửi lại hồ sơ, rồi **Quản trị → Xác minh KYC** bấm **Duyệt** |
| Băng vàng "chưa được xác minh KYC" hiện ở cửa sổ chủ sàn | MetaMask đang chọn Tài khoản 2; chọn lại ví chủ sàn |
| Gửi hồ sơ KYC báo "Hãy tải ảnh giấy tờ trước khi gửi" | Ảnh đã tải chỉ giữ 30 phút; chọn lại ảnh rồi gửi |

## 11. Sau buổi demo

- Có thể để chế độ **IPS** (an toàn hơn) hoặc chuyển về **IDS** nếu sợ chặn nhầm người dùng thật.
- Tắt bảng điều khiển tấn công: đóng cửa sổ PowerShell của tool, hoặc bấm Ctrl+C trong đó.
- Nếu không cần nữa, xóa tài khoản `demo_2fa` ở trang **Quản lý người dùng** (phải gõ lại tên để xác nhận).
- Nếu muốn, thu hồi xác minh của Tài khoản 2 ở **Quản trị → Xác minh KYC**, thẻ **Đã xác minh**, nút **Thu hồi**. Không thu hồi ví chủ sàn, vì khi đó mọi tác phẩm của ví chủ sàn chuyển sang **Chờ xác minh**.
