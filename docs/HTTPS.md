# Chế độ HTTPS qua Cloudflare cho Atelier

Web có hai chế độ: HTTP (`http://192.0.2.10:8080`) và HTTPS qua Cloudflare với tên miền `atalier.click`. Từ ngày 09/12/2026, VPS chạy chế độ HTTPS: web ở `https://atalier.click`, còn cổng 8080 chỉ chuyển hướng sang đó. Tài liệu này ghi cách bật chế độ HTTPS, cách kiểm tra và cách quay lại chế độ HTTP.

`192.0.2.10` trong tài liệu này là địa chỉ mẫu của VPS; thay bằng địa chỉ máy chủ của bạn (xem `docs/DEPLOY.md`).

## Sơ đồ

```
Người xem ──HTTPS──► Cloudflare (atalier.click, chứng chỉ của Cloudflare)
                          │  HTTPS tới cổng 8443, chứng chỉ Cloudflare Origin CA, chế độ Full (strict)
                          ▼
                     VPS 192.0.2.10:8443  web (Nginx) ──► backend ──► mongo
http://192.0.2.10:8080 ──► chuyển hướng 301 sang https://atalier.click
```

## Vì sao làm như vậy

- **Vì sao nên có HTTPS:**
  - Mật khẩu, cookie phiên và chữ ký SIWE đi qua mạng dưới dạng rõ trên HTTP. Người cùng mạng Wi-Fi có thể đọc hoặc sửa nội dung trang.
  - Trình duyệt chỉ bật một số tính năng trong "ngữ cảnh an toàn" (HTTPS hoặc `localhost`). Trên HTTP:
    - Nút sao chép dùng cách dự phòng, vì không có `navigator.clipboard`.
    - Nút "Chia sẻ" chỉ sao chép link, vì không có bảng chia sẻ của hệ điều hành (`navigator.share`).
    - Cookie không gắn được cờ `Secure`, và không dùng được HSTS.
    - Trình duyệt bỏ qua header COOP trên HTTP và báo lỗi trong Console.
  - Một số mạng xã hội có thể không tải ảnh xem trước từ địa chỉ HTTP hay cổng lạ như 8080.
- **Ràng buộc của VPS:** cổng 80 và 81 là của người khác, cổng 443 phải hỏi chủ máy, và chủ máy không chạy reverse proxy. Nếu trỏ thẳng tên miền về VPS, người gõ tên miền không có `https://` sẽ vào cổng 80 của người khác.
- **Vì sao dùng Cloudflare:** Cloudflare gói **Free** (miễn phí) đứng giữa: tự chuyển `http` sang `https` ở phía Cloudflare, và dùng **Origin Rules** (quy tắc máy chủ gốc) đổi cổng đích sang `8443`.
- **Vì sao không dùng OneShield:** OneShield của iNET (nơi mua tên miền) cũng là dịch vụ đứng giữa, nhưng tài liệu của OneShield không nói cách gọi về cổng khác 80/443, nên không dùng.
- **Vì sao dùng chế độ Full (strict):** cả hai chặng đều mã hóa và Cloudflare kiểm tra chứng chỉ của máy chủ. Chế độ **Flexible** bỏ mã hóa chặng Cloudflare tới VPS, nên không dùng.

## Bước 1: Đưa tên miền vào Cloudflare

1. Trên Cloudflare: vào **Domains** (tên miền) → **Onboard a domain** (thêm tên miền), nhập `atalier.click`, chọn gói **Free** (miễn phí). Cloudflare cấp 2 địa chỉ máy chủ tên dạng `<tên>.ns.cloudflare.com`.
2. Trên iNET (`portal.inet.vn`):
   1. Vào **Tên miền** → **Danh sách** → nút ba chấm ở dòng `atalier.click` → **Cập nhật DNS**.
   2. **Bỏ tích** "Tự động bật OneShield".
   3. Xóa các dòng `...vclouddns.com`.
   4. Nhập 2 địa chỉ máy chủ tên của Cloudflare, mỗi dòng một địa chỉ.
   5. Bấm **Cập nhật DNS**.
3. Chờ vài phút đến 24 giờ cho đến khi Cloudflare báo **Active** (đang hoạt động). Kiểm tra từ máy cá nhân:

```sh
nslookup -type=NS atalier.click
```

## Bước 2: Chứng chỉ cho VPS

Khóa bí mật tạo ngay trên VPS và không rời máy. Cloudflare chỉ nhận "đơn xin cấp chứng chỉ" (CSR, công khai).

Trên VPS, chạy:

```sh
install -d -m 700 /etc/nft-marketplace /etc/nft-marketplace/tls
cd /etc/nft-marketplace/tls
(umask 077; openssl req -new -newkey rsa:2048 -nodes -keyout origin.key -out origin.csr \
  -subj "/CN=atalier.click" -addext "subjectAltName=DNS:atalier.click,DNS:*.atalier.click")
cat origin.csr
```

Trên Cloudflare:

1. Vào **SSL/TLS** → **Origin Server** (máy chủ gốc) → **Create Certificate** (tạo chứng chỉ).
2. Chọn **Use my private key and CSR** (dùng khóa và CSR của tôi), rồi dán nội dung `origin.csr`.
3. Giữ hai tên `atalier.click` và `*.atalier.click`, chọn thời hạn, rồi bấm **Create** (tạo).
4. Chép nội dung khung **Origin Certificate** (chứng chỉ gốc).

Lưu chứng chỉ lên VPS rồi kiểm tra khớp với khóa bí mật:

```sh
cat > /etc/nft-marketplace/tls/origin.pem    # dán chứng chỉ, Enter, rồi Ctrl-D
chmod 644 /etc/nft-marketplace/tls/origin.pem
cd /etc/nft-marketplace/tls
openssl x509 -in origin.pem -noout -subject -issuer -enddate
[ "$(openssl x509 -in origin.pem -noout -pubkey)" = "$(openssl pkey -in origin.key -pubout)" ] && echo "Chứng chỉ khớp với khóa"
```

Ghi lại ngày hết hạn (`notAfter`). Cloudflare không gửi email nhắc khi chứng chỉ Origin CA sắp hết hạn.

## Bước 3: Cấu hình trên Cloudflare

- **DNS** → **Records** (bản ghi):
  - Bản ghi `A`, tên `@`, nội dung `192.0.2.10`, bật **Proxied** (đám mây màu cam).
  - Bản ghi `CNAME`, tên `www`, nội dung `atalier.click`, bật **Proxied** (đám mây màu cam).
- **Rules** (quy tắc) → **Origin Rules** (quy tắc máy chủ gốc): tạo quy tắc áp dụng cho mọi yêu cầu (hoặc lọc theo **Hostname** (tên máy) là `atalier.click` và `www.atalier.click`). Đặt **Destination Port** (cổng đích) là `8443`, rồi bấm **Deploy** (triển khai).
- **SSL/TLS** → **Overview** (tổng quan) → **Configure** (cấu hình) → **Custom SSL/TLS** (SSL/TLS tùy chỉnh) → **Full (strict)**.
- **SSL/TLS** → **Edge Certificates** (chứng chỉ biên) → bật **Always Use HTTPS** (luôn dùng HTTPS).
- Trang HTML gửi header `Cache-Control: no-transform` (`deploy/nginx/site.conf`). Theo tài liệu Cloudflare, header này tắt việc chèn script JavaScript detections (đi kèm Bot Fight Mode).
  - Ngày bật HTTPS, trước khi có header này, Cloudflare đã chèn script đó vào trang dưới dạng script nội tuyến. CSP `script-src 'self'` không cho script nội tuyến chạy, nên mỗi lượt mở trang sẽ sinh một báo cáo vi phạm (cảnh báo `CSP_VIOLATION`).
  - Đổi lại, Cloudflare không nén trang HTML (khoảng 2 KB). File trong `/assets/` vẫn được nén.
- Giữ tắt Rocket Loader và Web Analytics loại tự chèn script. Tài liệu Cloudflare không khẳng định `no-transform` chặn được cả hai tính năng này.
- Nên tắt Bot Fight Mode (**Security** → **Settings**, lọc **Bot traffic**). Tính năng này thách thức các request giống bot ngay tại Cloudflare, nên IDS của backend không thấy chúng.
  - Khi còn bật, Bot Fight Mode đã chặn webhook của SePay (máy chủ Amazon, không gửi User-Agent) bằng Managed Challenge, nên SePay nhận lỗi 403. Gói miễn phí không cho bỏ qua Bot Fight Mode theo đường dẫn, nên đã tắt hẳn ngày 14/12/2026.
- Quy tắc tùy chỉnh **SePay webhook - bo qua kiem tra trinh duyet** (**Security** → **Security rules** → **Custom rules**, hành động **Skip**) cho các yêu cầu tới `/api/payments/sepay/webhook` từ IP của SePay bỏ qua **Browser Integrity Check** và **Security Level**. Lý do: SePay gửi yêu cầu không có User-Agent, mà Browser Integrity Check chặn loại yêu cầu này.
  - Danh sách IP lấy từ trang [địa chỉ IP của SePay](https://developer.sepay.vn/en/dia-chi-ip) ngày 14/12/2026: 7 IPv4 và 2 IPv6. SePay đổi IP thì phải sửa quy tắc này.
  - Kiểm tra: trong SePay, mở webhook → **Thao tác** → **Gửi thử**. Kết quả đúng là HTTP 200; HTTP 401 nghĩa là khóa API trong SePay khác `SEPAY_WEBHOOK_API_KEY` trên máy chủ.

## Bước 4: Bật chế độ HTTPS trên VPS

Làm bước này sau khi đã có `/etc/nft-marketplace/tls/origin.pem` và đã cấu hình xong Cloudflare:

```sh
cd /opt/nft-marketplace/deploy
sed -i '/^PUBLIC_ORIGIN=/d; /^COMPOSE_FILE=/d' .env
printf '%s\n' 'PUBLIC_ORIGIN=https://atalier.click' 'COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml' >> .env
docker compose build
docker compose run --rm --no-deps web nginx -t
docker compose up -d
docker compose restart web
```

- Lệnh `sed` xóa dòng `PUBLIC_ORIGIN` và `COMPOSE_FILE` cũ (nếu có), rồi `printf` ghi hai dòng mới vào cuối `.env`. Không sửa tại chỗ được, vì `.env` tạo từ bản cũ có thể chưa có dòng `PUBLIC_ORIGIN`. Cả hai lệnh đều không in nội dung `.env`.
- Ở chế độ HTTPS mà `.env` thiếu dòng `PUBLIC_ORIGIN`, mọi lệnh `docker compose` báo lỗi và dừng. Không có chốt chặn này thì web lặng lẽ dùng địa chỉ IP mặc định: đăng nhập hỏng, còn cổng 8080 chuyển hướng về chính nó mãi không dừng.
- Khi có `COMPOSE_FILE` trong `.env`, mọi lệnh `docker compose` trong thư mục này tự dùng thêm `docker-compose.https.yml`. Các bước "Cập nhật code" trong `docs/DEPLOY.md` giữ nguyên.
- Image `web` nhúng `PUBLIC_ORIGIN` lúc build, nên đổi tên miền thì phải build lại.
- Nếu `nginx -t` báo lỗi (thường do thiếu `origin.pem`) thì dừng lại, không chạy `up -d`.

## Kiểm tra

- Kiểm tra header bảo mật HTTPS:

  ```sh
  curl -sI https://atalier.click/
  ```

  Kết quả mong đợi: có `Strict-Transport-Security` và `Reporting-Endpoints`. Header `Content-Security-Policy` kết thúc bằng `report-to csp; upgrade-insecure-requests`.

- Kiểm tra Cloudflare không chèn script vào trang:

  ```sh
  curl -s https://atalier.click/ | grep -c challenge-platform
  ```

  Kết quả mong đợi: `0`. Nếu lớn hơn 0, xem lại header `Cache-Control: no-transform` của `location /` trong `deploy/nginx/site.conf`.

- Kiểm tra chuyển hướng từ cổng 8080:

  ```sh
  curl -sI http://192.0.2.10:8080/item/5
  ```

  Kết quả mong đợi: mã `301`, `Location: https://atalier.click/item/5`.

- Kiểm tra API và thẻ Open Graph:

  ```sh
  curl -s https://atalier.click/api/health
  curl -s https://atalier.click/item/5 | grep og:image
  ```

  Kết quả mong đợi: `/api/health` có `"status":"ok"`; URL ảnh `og:image` bắt đầu bằng `https://atalier.click/og/`.

- Kiểm tra chặn gọi thẳng cổng 8443 trên VPS:

  ```sh
  curl -sk --max-time 5 https://127.0.0.1:8443/; echo "mã thoát $?"
  ```

  Kết quả mong đợi: lỗi với mã thoát khác 0, vì kết nối không đến từ Cloudflare nên bị đóng.

- Kiểm tra cổng 8443 từ bên trong container `web`:

  ```sh
  docker compose exec web curl -sk -o /dev/null -w '%{http_code}\n' -H 'Host: atalier.click' https://127.0.0.1:8443/
  ```

  Kết quả mong đợi: trả `200`.

- Kiểm tra trên trình duyệt:
  - Sau khi đăng nhập, mở DevTools → Application → Cookies: cookie phiên có cờ `Secure`.
  - Console không còn lỗi COOP.
  - Trên điện thoại, nút "Chia sẻ" mở bảng chia sẻ của hệ điều hành.
- Cập nhật trực tiếp (SSE): mở trang và để yên vài phút vẫn nhận được sự kiện. Cloudflare cắt kết nối im lặng quá 125 giây; backend gửi nhịp tim mỗi 25 giây.
- Trong MongoDB, cảnh báo mới có trường `ip` là IP thật của máy thử, không phải IP của Cloudflare.

## Quay lại chế độ HTTP

Chạy trên VPS:

```sh
cd /opt/nft-marketplace/deploy
sed -i '/^PUBLIC_ORIGIN=/d; /^COMPOSE_FILE=/d' .env
echo 'PUBLIC_ORIGIN=http://192.0.2.10:8080' >> .env
docker compose build
docker compose run --rm --no-deps web nginx -t
docker compose up -d
docker compose restart web
```

Nếu tên miền vẫn trỏ về Cloudflare, `https://atalier.click` sẽ báo lỗi kết nối của Cloudflare vì không còn dịch vụ nào nghe ở cổng 8443.

## Bảo trì

- Vài tháng một lần, so `deploy/nginx/cloudflare.conf` với hai trang `ips-v4` và `ips-v6` của Cloudflare. Nếu thiếu dải mới, kết nối của Cloudflare từ dải đó sẽ bị đóng.
- Chứng chỉ Origin CA đang dùng hết hạn ngày 05/12/2041. Tạo lại trước ngày đó (làm lại Bước 2; dùng lại được `origin.csr`).
- Không đưa `origin.key` vào git, không gửi qua chat hay email.
