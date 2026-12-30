# Bảng điều khiển demo tấn công Atelier

## Mục đích

Công cụ chạy trên máy người demo để gửi các yêu cầu tấn công thật (mức nhẹ, không gây quá tải) tới web Atelier nhằm minh họa các lớp phòng thủ (Cloudflare, Nginx, tường lửa ứng dụng WAF, giới hạn tần suất, chống CSRF, captcha, khóa đăng nhập, CSP, kiểm tra dữ liệu đầu vào) và kích hoạt cảnh báo hiển thị trên trang Giám sát an ninh.

## Cách chạy

Yêu cầu Node.js 20 trở lên (không cần cài thêm thư viện ngoài).

```sh
node tools/attack-demo/server.js
```

Sau đó mở trình duyệt tại `http://127.0.0.1:7070`.

### Mở nhanh bằng lối tắt (Windows)

- Nhấp đúp lối tắt **"Demo tấn công Atalier"** ngoài Desktop, hoặc bấm **Ctrl+Alt+T**. Tool tự khởi động rồi mở trang trong trình duyệt; bấm lại khi tool đang chạy thì chỉ mở lại trang.
- Đóng cửa sổ PowerShell của tool (hoặc bấm Ctrl+C trong đó) để tắt tool.
- Lối tắt gọi `start-demo.ps1`. Tạo lại lối tắt (ví dụ trên máy khác hoặc sau khi chuyển thư mục dự án):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\attack-demo\start-demo.ps1 -CreateShortcut
```

- Mặc định có hai đích cố định: **Web thật (`https://atalier.click`)** và **Máy local (`http://localhost:5173`)**.
- Đổi địa chỉ đích local bằng biến môi trường `ATTACK_LOCAL_BASE`, ví dụ:

```sh
ATTACK_LOCAL_BASE=http://127.0.0.1:8080 node tools/attack-demo/server.js
```

## Danh sách 12 kịch bản

| STT | Kịch bản | Yêu cầu gửi đi | Lớp bảo vệ chính |
| --- | --- | --- | --- |
| 1 | Header bảo mật | `GET /` kiểm tra 6 header bảo vệ trình duyệt | Header bảo mật (HSTS, CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy) |
| 2 | SQL Injection | `GET /api/nfts?q=...` và `POST /api/auth/login` chứa mẫu `' OR 1=1 --`, `UNION SELECT`, `admin' --` | WAF (chế độ IPS) / ghi nhận ở chế độ IDS và truy vấn tham số hóa trên MongoDB |
| 3 | XSS (chèn mã script) | `GET /api/nfts?q=...` chứa `<script>...`, `<img src=x onerror=...>`, kiểm tra `Content-Security-Policy` ở `GET /` | WAF (IPS) + Trình duyệt (CSP `script-src 'self'`, React thoát chuỗi, cookie `HttpOnly`) |
| 4 | NoSQL Injection | `POST /api/auth/login` gửi JSON `{ "$ne": null }` và `GET /api/nfts?owner[$ne]=0x...` | WAF (IPS) + Kiểm tra dữ liệu đầu vào (chỉ nhận chuỗi, từ chối object) |
| 5 | Dò file nhạy cảm | `GET /.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `../../../../etc/passwd` | Nginx chuyển dò file cho backend ghi cảnh báo, trả `404`/`403`, không lộ file tĩnh |
| 6 | Công cụ quét tự động | `GET /api/stats` với User-Agent `sqlmap/...`, `GET /api/nfts` với User-Agent `Nikto/...` | WAF (IPS chặn, IDS ghi cảnh báo) |
| 7 | Dò mật khẩu | Tối đa 6 lần `POST /api/auth/login` thử mật khẩu phổ biến cho `nan_nhan_demo` | Captcha sau 3 lần sai (dừng ngay), khóa đăng nhập 15 phút sau 5 lần sai |
| 8 | Spam yêu cầu | Gửi tối đa 35 lượt `GET /api/nfts?q=spam<n>` (cách nhau 60 ms), dừng sau 2 lượt tiếp theo kể từ 429 đầu tiên | Giới hạn tần suất backend (`RATE_LIMITED`, 30 lượt tìm kiếm/phút), Nginx, Cloudflare |
| 9 | Giả mạo yêu cầu (CSRF) | `POST /api/auth/logout` và `POST /api/support` với `Origin` khác tên miền hoặc bỏ `Origin` | Chống CSRF (`CSRF_REJECTED`) + cookie `SameSite=Strict` |
| 10 | Nhúng trang (clickjacking) | `GET /` kiểm tra `X-Frame-Options` và `frame-ancestors`, thử nhúng trong `<iframe>` | Trình duyệt (`X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`) |
| 11 | Đánh thẳng vào máy chủ gốc | Kết nối HTTPS thẳng IP máy chủ cổng `8443` với `Host: atalier.click` (chỉ áp dụng web thật) | Nginx đóng kết nối ngay (mã 444) với mọi kết nối không đến từ dải IP Cloudflare |
| 12 | Giả mạo địa chỉ IP | `GET /api/nfts?q=...` kèm header `X-Forwarded-For` và `X-Real-IP` giả (`203.0.113.66`) | Nginx chỉ tin IP từ Cloudflare và ghi đè `X-Forwarded-For` bằng IP thật |

Kịch bản 11 cần địa chỉ máy chủ gốc, vốn không nằm trong kho mã: đặt biến môi trường `ORIGIN_IP`, hoặc tạo file `deploy/vps.local` ghi một dòng dạng `root@địa-chỉ-máy-chủ`. Chưa có địa chỉ thì kịch bản báo lỗi và không gửi yêu cầu nào.

## Giới hạn an toàn

- Chỉ gửi tới 2 đích cố định (`https://atalier.click` hoặc đích local cấu hình sẵn), không nhận URL tùy ý.
- Chỉ cho phép chạy 1 kịch bản tại một thời điểm trên máy chủ demo.
- Tối đa 45 yêu cầu mỗi lượt chạy; gửi tuần tự, cách nhau ít nhất 150 ms (riêng kịch bản spam yêu cầu là 60 ms), hết giờ mỗi yêu cầu sau 8 giây, không theo chuyển hướng.
- Tự động dừng khi gặp captcha và không giải captcha.

## Lưu ý khi demo ở chế độ IPS

Ở chế độ **IPS**, sau một số lượt tấn công liên tiếp, IP của máy đang chạy demo có thể bị hệ thống tự động chặn trong **10 phút** (`IP_BLOCKED`). Để bỏ chặn nhanh trong lúc trình diễn, mở trang **Giám sát an ninh** trên web để gỡ chặn IP đó (phiên đăng nhập của chủ sàn vẫn hoạt động bình thường).
