# Bật HTTPS cho Atelier

Web hiện chạy HTTP tại `http://192.0.2.10:8080`. Code đã sẵn sàng cho HTTPS: chỉ cần chứng chỉ, rồi bật vài công tắc cấu hình. Tài liệu này ghi các bước để làm khi nhóm có tên miền.

## Vì sao nên có HTTPS

- Mật khẩu, cookie phiên và chữ ký SIWE đang đi qua mạng dưới dạng rõ. Người cùng mạng Wi-Fi có thể đọc hoặc sửa nội dung trang.
- Trình duyệt chỉ bật một số tính năng trong "ngữ cảnh an toàn" (HTTPS hoặc `localhost`). Trên HTTP:
  - Nút sao chép dùng cách dự phòng, vì không có `navigator.clipboard`.
  - Nút "Chia sẻ" chỉ sao chép link, vì không có bảng chia sẻ của hệ điều hành (`navigator.share`).
  - Cookie không gắn được cờ `Secure`, và không dùng được HSTS.
- Một số mạng xã hội có thể không tải ảnh xem trước từ địa chỉ HTTP hay cổng lạ như 8080. Điều này chưa được kiểm chứng với từng nền tảng.

## Ràng buộc của máy chủ dùng chung

- Cổng 80 và 81 là của người khác. Cổng 81 thường là trang quản trị của Nginx Proxy Manager, nên có thể chủ máy đã chạy một reverse proxy ở 80/443. **Hỏi chủ máy trước**, không tự cài gì lên cổng 80/443.
- Cần một tên miền (ví dụ `atelier.<tên-miền-của-nhóm>`) có bản ghi `A` trỏ về `192.0.2.10`.

## Cách 1 (nên dùng): nhờ reverse proxy của chủ máy

1. Nhờ chủ máy thêm một proxy host cho tên miền của nhóm, chuyển tới `http://127.0.0.1:8080`, xin chứng chỉ Let's Encrypt và bật "Force SSL".
2. Proxy đó phải gửi IP thật của người dùng trong `X-Forwarded-For` hoặc `X-Real-IP`. Nginx của nhóm hiện **ghi đè** `X-Forwarded-For` bằng `$remote_addr`. Đằng sau một proxy, giá trị này là IP của proxy, nên giới hạn tốc độ và cảnh báo sẽ gộp mọi người dùng thành một IP. Thêm vào đầu khối `server` trong `deploy/nginx/default.conf`, với IP mà proxy dùng để gọi tới cổng 8080:

   ```nginx
   set_real_ip_from 172.16.0.0/12;   # thay bằng IP hoặc dải IP thật của proxy, hỏi chủ máy
   real_ip_header X-Forwarded-For;
   real_ip_recursive on;
   ```

   Không đặt `set_real_ip_from 0.0.0.0/0`: làm vậy thì ai cũng giả được IP bằng header.
3. Làm tiếp phần "Bật các công tắc" bên dưới.

## Cách 2: nhóm tự giữ chứng chỉ

Dùng khi chủ máy không có reverse proxy và đồng ý cho nhóm dùng cổng 443.

1. Xin chứng chỉ bằng thử thách **DNS-01** (acme.sh, lego hoặc certbot kèm plugin của nhà cung cấp DNS). Cách này không cần cổng 80, vốn đang là của người khác.
2. Thêm `listen 443 ssl;`, `ssl_certificate` và `ssl_certificate_key` vào `server` trong `deploy/nginx/default.conf`, mount thư mục chứng chỉ vào container `web` ở chế độ chỉ đọc, và mở cổng `443:443` trong `docker-compose.yml`.
3. Lên lịch gia hạn chứng chỉ (Let's Encrypt hết hạn sau 90 ngày), rồi `docker compose exec web nginx -s reload`.
4. Làm tiếp phần "Bật các công tắc".

## Bật các công tắc

Trong `deploy/.env` trên VPS:

| Biến | Giá trị mới | Tác dụng |
|---|---|---|
| `PUBLIC_ORIGIN` | `https://<tên-miền>` | Kiểm tra `Origin` (chống CSRF), URL trong `robots.txt`, `sitemap.xml` và thẻ `og:*` |
| `COOKIE_SECURE` | `true` | Cookie phiên chỉ gửi qua HTTPS |
| `HSTS` | `true` | Backend gửi `Strict-Transport-Security` cho phản hồi API |

Trong `deploy/nginx/security-headers.conf`:

- Thêm `add_header Strict-Transport-Security "max-age=15552000" always;` cho các trang tĩnh. Nếu reverse proxy của chủ máy đã gửi header này thì bỏ qua.
- Thêm `upgrade-insecure-requests` vào cuối CSP.
- Thêm Reporting API bên cạnh `report-uri` (trình duyệt chỉ gửi kiểu báo cáo này tới địa chỉ HTTPS). Thêm dòng `add_header Reporting-Endpoints 'csp="https://<tên-miền>/api/csp-report"' always;` và thêm `report-to csp` vào cuối CSP. Backend đã nhận cả hai dạng báo cáo (xem `docs/API.md`, mục "Báo cáo vi phạm CSP").

Khi HTTPS đã chạy ổn, bàn với chủ máy việc chỉ cho proxy gọi cổng 8080, để người dùng không vào bản HTTP nữa. Cách làm tùy cách proxy của chủ máy kết nối tới cổng này.

Sau đó, trên VPS:

```sh
cd /opt/nft-marketplace/deploy
docker compose build
docker compose run --rm --no-deps web nginx -t
docker compose up -d
```

## Kiểm tra

- `curl -sI https://<tên-miền>/`:
  - có `Strict-Transport-Security`;
  - CSP có `upgrade-insecure-requests`;
  - không còn lỗi chứng chỉ.
- `curl -sI http://<tên-miền>/` chuyển hướng sang `https://` (nếu dùng Cách 1, do "Force SSL").
- Đăng nhập rồi mở DevTools, tab Application, mục Cookies: cookie phiên có cờ `Secure`.
- Trên điện thoại, nút "Chia sẻ" mở bảng chia sẻ của hệ điều hành.
- `curl -s https://<tên-miền>/item/5 | grep og:image` trả URL `https://`.
- Trong MongoDB, các cảnh báo mới có `ip` là IP thật của máy thử, không phải IP của proxy.
