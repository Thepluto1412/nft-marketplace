# Triển khai lên VPS

Máy chủ: `192.0.2.10`, Ubuntu 22.04, đăng nhập `root` bằng khóa SSH. Máy này **dùng chung**: một số cổng, cơ sở dữ liệu và container trên máy là của người khác. Không được đụng vào chúng.

Web có hai chế độ (xem `docs/HTTPS.md`):

- **HTTP:** `http://192.0.2.10:8080`. Đây là chế độ mặc định khi `deploy/.env` không có dòng `COMPOSE_FILE`.
- **HTTPS qua Cloudflare:** `https://atalier.click`. Khi đó cổng 8080 chỉ còn chuyển hướng sang tên miền.

Từ ngày 09/12/2026, VPS chạy chế độ HTTPS: web của nhóm ở **https://atalier.click**.

## Kiến trúc

```
HTTP:   Internet ──► :8080 ──────────────► web      Nginx: frontend tĩnh, header bảo mật (CSP), chèn thẻ meta chia sẻ (SSI);
HTTPS:  Internet ──► Cloudflare ──► :8443 web       chuyển /api/, /og/, /robots.txt, /sitemap.xml sang backend
                                           │
                                           ▼
                                          backend  Node 24: REST API, indexer Sepolia, vẽ ảnh chia sẻ (không mở cổng ra ngoài)
                                           │
                                           ▼
                                          mongo    MongoDB 4.4, có mật khẩu (không mở cổng ra ngoài)
```

Ba container nằm trong mạng Docker riêng của dự án `nft-marketplace`. Ở chế độ HTTP chỉ mở cổng 8080; chế độ HTTPS mở thêm cổng 8443, và cổng này chỉ nhận IP của Cloudflare.

MongoDB dùng bản 4.4 vì CPU của VPS không hỗ trợ AVX. Từ bản 5.0, `mongod` cần AVX và dừng ngay với mã thoát 132.

| File | Vai trò |
|---|---|
| `deploy/docker-compose.yml` | Khai báo 3 container, giới hạn RAM và log |
| `deploy/docker-compose.https.yml` | File compose phụ cho chế độ HTTPS qua Cloudflare: đặt `COOKIE_SECURE=true`, `HSTS=true`, mở cổng 8443 và gắn cấu hình HTTPS cùng thư mục chứng chỉ |
| `deploy/nginx/common.conf` | Cấu hình Nginx cấp `http` dùng chung cho hai chế độ: giới hạn tốc độ, tách mã NFT cho SSI và các biến bật HSTS, `report-to`, `upgrade-insecure-requests` khi chạy HTTPS |
| `deploy/nginx/default.conf` | Chế độ HTTP: server cổng 80 phục vụ web |
| `deploy/nginx/https.conf` | Chế độ HTTPS: cổng 80 chuyển hướng 301 sang `PUBLIC_ORIGIN`, cổng 8443 dùng chứng chỉ Origin CA và chỉ nhận Cloudflare |
| `deploy/nginx/cloudflare.conf` | Dải IP Cloudflare để chặn kết nối gọi thẳng cổng 8443 và lấy IP thật của người xem từ `CF-Connecting-IP` |
| `deploy/nginx/site.conf` | Chuyển `/api/`, `/og/`, `/robots.txt`, `/sitemap.xml` sang backend và ghi IP thật vào `X-Forwarded-For`. Giới hạn 20 req/s cho trang và `/api/`, 2 req/s cho ảnh `/og/`. Trả `index.html` cho mọi URL trang (`/item/5`, `/account`...) và dùng SSI chèn thẻ meta chia sẻ của đúng NFT. Cache dài cho `/assets/` |
| `deploy/nginx/security-headers.conf` | Header bảo mật dùng chung cho trang và `/assets/`: CSP chặt (không script hay style nội tuyến, chỉ kết nối tới chính trang và nút RPC), COOP, CORP; trình duyệt báo vi phạm CSP về `/api/csp-report`; HSTS, `report-to`, `upgrade-insecure-requests` chỉ gửi qua HTTPS. Header của `/api/`, `/og/`, robots.txt và sitemap.xml do backend gắn |
| `deploy/mongo-init/01-app-user.sh` | Tạo user `nft_app` chỉ có quyền đọc/ghi `nft_marketplace` |
| `deploy/.env.example` | Mẫu cấu hình; file `.env` thật chỉ nằm trên máy chủ |
| `deploy/init-env.sh` | Tạo `.env` với mật khẩu ngẫu nhiên ngay trên máy chủ |
| `deploy/pack.ps1` | Đóng gói mã nguồn trên Windows (bỏ `node_modules`, `dist`, `.env`) |
| `backend/Dockerfile`, `frontend/Dockerfile` | Build image backend và frontend. `frontend/Dockerfile` còn ghi địa chỉ nút RPC (`VITE_PUBLIC_RPC`, bắt buộc `https://`) vào CSP và ghi `PUBLIC_ORIGIN` vào `00-public-origin.conf`; địa chỉ sai thì build dừng với thông báo lỗi |
| `docs/HTTPS.md` | Cấu hình và các bước bật chế độ HTTPS qua Cloudflare, cũng như cách quay lại chế độ HTTP |

## Lần đầu triển khai

### Trên máy Windows (PowerShell, ở thư mục gốc dự án)

```powershell
.\deploy\pack.ps1
```

```powershell
scp deploy\nft-marketplace.tgz root@192.0.2.10:/root/
```

### Trên VPS (cửa sổ SSH)

```sh
docker compose version
mkdir -p /opt/nft-marketplace
tar -xzf /root/nft-marketplace.tgz -C /opt/nft-marketplace
cd /opt/nft-marketplace/deploy
sh init-env.sh
docker compose up -d --build
```

Lần build đầu mất vài phút. Sau đó kiểm tra:

```sh
docker compose ps
docker compose logs --tail 30 backend
curl -s http://127.0.0.1:8080/api/health
```

Cả 3 container phải ở trạng thái `running` (`mongo` và `backend` có thêm `healthy`). Log backend phải có dòng `Backend chạy tại ...`, và `/api/health` trả `"status":"ok"`. Lần chạy đầu, indexer đọc lại toàn bộ sự kiện từ block 12162692, nên cần chờ khoảng 15 đến 30 giây để có đủ dữ liệu.

Cuối cùng, mở http://192.0.2.10:8080 trên trình duyệt.

## Cập nhật code

Trên Windows, chạy lại `pack.ps1` và `scp` như trên. Sau đó, trên VPS:

```sh
tar -xzf /root/nft-marketplace.tgz -C /opt/nft-marketplace
cd /opt/nft-marketplace/deploy
sh init-env.sh
docker compose build
docker compose run --rm --no-deps web nginx -t
docker compose up -d
docker compose restart web
```

- `init-env.sh` chỉ thêm vào `.env` cũ những khóa bản mới cần mà còn thiếu (như `CAPTCHA_SECRET`), không đổi giá trị nào đã có và không in giá trị ra màn hình.
- Ở chế độ HTTPS (có `COMPOSE_FILE` trong `.env`), các lệnh cập nhật trên giữ nguyên.
- Lệnh `nginx -t` kiểm tra cấu hình Nginx mới trong một container tạm, trước khi thay container web đang chạy. Nếu nó báo lỗi thì **dừng lại, không chạy `up -d`**: web cũ vẫn chạy bình thường trong lúc sửa.
- `restart web` cần cho lần cập nhật chỉ đổi cấu hình Nginx. `tar` xóa rồi tạo lại từng file, còn container web gắn từng file cấu hình riêng lẻ, nên nếu image web không đổi thì `up -d` giữ nguyên container và Nginx vẫn đọc bản cũ.

Gói mã nguồn không chứa `.env`, nên mật khẩu trên máy chủ được giữ nguyên.

Sau `up -d`, kiểm tra nhanh (ở chế độ HTTPS, cổng 8080 chỉ trả `301`, nên thay `http://127.0.0.1:8080` bằng `https://atalier.click` trong ba lệnh `curl` dưới đây):

```sh
curl -sI http://127.0.0.1:8080/ | grep -i content-security-policy
curl -s http://127.0.0.1:8080/robots.txt | head -3
curl -s http://127.0.0.1:8080/item/5 | grep og:title
```

- Lệnh đầu phải in header `Content-Security-Policy`.
- Lệnh hai phải in đầu file robots.txt, bắt đầu bằng `# Atelier: website đồ án`.
- Lệnh ba phải in thẻ `og:title` có tên tranh (với `/item/5` là `Cửu Long · Lot 006 — Atelier`). Nếu không in gì thì Nginx không lấy được thẻ meta từ backend: xem `docker compose logs --tail 30 backend`. Trong lúc đó trang vẫn chạy bình thường, chỉ thiếu ảnh và chữ xem trước khi chia sẻ link.

Link cũ dạng `http://192.0.2.10:8080/#/item/5` vẫn mở được: trang tự chuyển sang `/item/5`.

## Lệnh hay dùng (chạy trong `/opt/nft-marketplace/deploy`)

| Việc | Lệnh |
|---|---|
| Xem log trực tiếp | `docker compose logs -f backend` (Ctrl-C để thoát) |
| Log truy cập Nginx | `docker compose logs -f web` |
| Khởi động lại backend | `docker compose restart backend` |
| Dừng web (giữ dữ liệu) | `docker compose down` |
| Vào MongoDB | `docker compose exec mongo mongo -u root -p --authenticationDatabase admin` (bản 4.4 dùng shell `mongo`; mật khẩu ở dòng `MONGO_ROOT_PASSWORD` trong `.env`) |

## Những việc KHÔNG được làm trên máy này

- Không chạy `docker system prune`, `docker volume prune`, `docker stop $(docker ps -q)` hay bất kỳ lệnh nào tác động lên mọi container.
- Không chạy `docker compose down -v` trừ khi muốn xóa sạch dữ liệu MongoDB của nhóm.
- Không bật `ufw`: bật lên có thể khóa SSH và làm hỏng mạng Docker của người khác.
- Không chạy `apt upgrade`, `do-release-upgrade` hay khởi động lại máy khi chưa hỏi chủ máy.
- Không đổi cấu hình các dịch vụ khác đang cài trên máy.
- Tấn công thử chỉ nhắm vào cổng 8080, không DoS, và chỉ khi chủ máy đã đồng ý.
  - Ở chế độ HTTPS, cổng 8080 chỉ trả `301`, nên request tấn công thử không tới được backend. Trước khi chạy bài tấn công thử, hỏi lại chủ máy: quay tạm về chế độ HTTP, hay được nhắm vào `https://atalier.click`.
- Không đưa `/etc/nft-marketplace/tls/origin.key` vào git, chat hay email.

## Còn thiếu

- **Lớp bảo vệ mới làm một phần.**
  - Đã có: giới hạn tốc độ theo từng nhóm đường dẫn (cảnh báo `RATE_LIMIT`), phát hiện dò mật khẩu (`BRUTE_FORCE`), kiểm tra `Origin` chống CSRF, header bảo mật, và báo cáo vi phạm CSP từ trình duyệt (`CSP_VIOLATION`).
  - Chưa có: ghi log từng request (collection `request_logs` đã tạo nhưng chưa có gì ghi vào), phát hiện mẫu SQLi/XSS, tự chặn IP (`blocked_ips` chưa dùng).
  - Chế độ IPS chưa có tác dụng: `MODE=IPS` được chấp nhận nhưng hiện chỉ được ghi vào từng cảnh báo, chưa đổi cách xử lý request.
  - `TRUST_PROXY=uniquelocal` đã đặt sẵn để backend đọc đúng IP thật của người truy cập.
