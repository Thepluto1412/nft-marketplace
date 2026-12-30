# Triển khai lên VPS

Máy chủ: `192.0.2.10`, Ubuntu 22.04, đăng nhập `root` bằng khóa SSH. Máy này **dùng chung**: một số cổng, cơ sở dữ liệu và container trên máy là của người khác. Không được đụng vào chúng.

`192.0.2.10` trong các tài liệu là **địa chỉ mẫu**, không phải máy chủ thật: khi làm theo, thay bằng địa chỉ máy chủ của bạn. Các script chạy trên máy Windows (`deploy/pull-backup.ps1`, `deploy/setup-drive-backup.ps1`, `tools/db-compass`, `tools/attack-demo`) đọc địa chỉ thật từ file `deploy/vps.local`, gồm một dòng dạng `root@địa-chỉ-máy-chủ`. Git bỏ qua file này, nên phải tự tạo nó một lần trên mỗi máy.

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

- `init-env.sh` chỉ thêm vào `.env` cũ những khóa bản mới cần mà còn thiếu (như `CAPTCHA_SECRET`, `TWOFA_ENC_KEY`), không đổi giá trị nào đã có và không in giá trị ra màn hình.
- `TWOFA_ENC_KEY` là khóa mã hóa bí mật 2FA của người dùng (AES-256-GCM). Không đổi và không xóa dòng này: mất khóa thì tài khoản đã bật 2FA không dùng được mã từ ứng dụng nữa, chỉ còn mã khôi phục.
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

## Sao lưu và phục hồi

Chạy trong `/opt/nft-marketplace/deploy`, bằng quyền root.

| Việc | Lệnh |
|---|---|
| Sao lưu ngay | `sh backup.sh` |
| Thử phục hồi (vào CSDL tạm `nft_restore_test`, không đụng dữ liệu thật) | `sh restore-test.sh` |
| Phục hồi thật khi có sự cố (dừng backend, **ghi đè** toàn bộ `nft_marketplace`) | `sh restore.sh /var/backups/nft-marketplace/<file>.archive.gz --yes-overwrite-live` |
| Cài hoặc cài lại lịch tự động | `sh install-backup-cron.sh` |
| Gỡ lịch tự động | `rm /etc/cron.d/nft-marketplace-backup` |

- Bản sao lưu nằm ở `/var/backups/nft-marketplace` (chỉ root đọc được), mỗi file `atelier-<thời điểm UTC>.archive.gz` có kèm file `.sha256`. Giữ 7 bản mới nhất.
- Lịch tự động (cài ngày 9/12/2026): sao lưu lúc 03:15 giờ Việt Nam mỗi ngày, thử phục hồi lúc 03:45 sáng Chủ nhật. Log ghi vào `/var/log/nft-marketplace-backup.log`.
- Mỗi lần sao lưu hay thử phục hồi đều ghi một dòng vào bảng `alerts` (loại `BACKUP`, `RESTORE_TEST`), xem ở trang Giám sát an ninh, bộ lọc **Hệ thống**.
- Kéo bản mới nhất về máy Windows (chạy ở thư mục gốc repo): `.\deploy\pull-backup.ps1`. File lưu ở thư mục `atelier-backups` cạnh thư mục repo (ngoài git), kiểm tra SHA-256 sau khi tải và giữ 14 bản.
- Bản sao lưu không chứa `.env`. Muốn phục hồi sang máy khác thì cần mang theo cả `TWOFA_ENC_KEY` cũ (xem mục trên).

### Sao lưu lên Google Drive (bản nằm ngoài máy chủ)

- Sau mỗi lần `backup.sh` chạy xong, `backup-offsite.sh` mã hóa bản mới bằng gpg (AES-256) rồi gửi lên Google Drive của nhóm, thư mục `Atelier-backups`, kèm file `.sha256` của bản chưa mã hóa. Bản trên Drive giữ 30 ngày, quá hạn thì xóa hẳn (không qua thùng rác). Lỗi ở bước này ghi cảnh báo `BACKUP` có chữ "thất bại" (bot Telegram báo) và không làm hỏng bản trên máy chủ.
- rclone chạy trong container `rclone/rclone:1.76.1` (tên `nft-marketplace-rclone-*`, tự xóa khi xong), chỉ có quyền `drive.file`: thấy và sửa được các file do chính nó tạo, không đọc được file khác trong Drive.
- Bí mật nằm ở `/etc/nft-marketplace/backup-passphrase` (mật khẩu giải mã) và `/etc/nft-marketplace/rclone/rclone.conf` (OAuth client và quyền Drive), chỉ root đọc được. Không đưa hai file này vào git, chat hay email. Thiếu một trong hai file thì hai script tự bỏ qua.
- **Cần OAuth client riêng.** Client dùng chung của rclone hay bị Google chặn với lỗi `403 rate_limit_exceeded`. Trong dự án Google Cloud đang dùng cho đăng nhập Google của Atalier:
  1. Bật **Google Drive API** (APIs & Services → Library → Google Drive API → Enable).
  2. Google Auth Platform → **Clients** → **Create client**: Application type **Desktop app**, tên `Atalier backup`. Chép **Client ID** và **Client secret**.
  3. Nên làm: **Data access** → **Add or remove scopes** → thêm `https://www.googleapis.com/auth/drive.file`. Đây là quyền không nhạy cảm, không cần Google thẩm định.
  4. **Audience** phải ở trạng thái **In production**. Muốn bấm được **Publish app**, trang **Branding** phải có đủ tên ứng dụng `Atalier`, trang chủ `https://atalier.click`, chính sách `https://atalier.click/privacy` và điều khoản `https://atalier.click/terms` (không tải logo, vì có logo thì Google đòi thẩm định).
  5. Dự án này dùng chung cho đăng nhập Google của web, nên tên trên trang Branding hiện ra cho cả hai. **Không bấm Back to testing:** ở trạng thái Testing, Google chặn mọi tài khoản không nằm trong danh sách người dùng thử (cả đăng nhập Google trên web lẫn sao lưu), và quyền Drive hết hạn sau 7 ngày.
- **Cài một lần** trên máy Windows, ở thư mục gốc repo: `winget install --id Rclone.Rclone -e`, rồi `.\deploy\setup-drive-backup.ps1`. Script hỏi Client ID và Client secret (secret không hiện ra màn hình), mở trình duyệt để cấp quyền Google Drive, hiện mật khẩu giải mã **một lần** (lưu vào trình quản lý mật khẩu hoặc giấy), rồi ghi hai file bí mật lên VPS qua ssh. Cài lại hoặc đổi tài khoản Google: chạy lại với `-Force` (các bản cũ trên Drive vẫn cần mật khẩu cũ).
- **Đã cài ngày 14/12/2026:** lần chạy thử đầu tiên gửi được bản mã hóa lên Drive rồi tải về, giải mã, đúng SHA-256 và phục hồi thử được (25 bảng, 625 bản ghi).
- **Kiểm tra:** `sh offsite-check.sh` (tự chạy lúc 04:15 sáng Chủ nhật giờ Việt Nam) tải bản mới nhất trên Drive về thư mục tạm, giải mã, đối chiếu SHA-256 rồi thử phục hồi vào `nft_restore_test`. Kết quả ghi vào bảng `alerts` (loại `RESTORE_TEST`).
- **Phục hồi khi mất máy chủ:**
  1. Vào drive.google.com, thư mục `Atelier-backups`, tải file `atelier-<thời điểm UTC>.archive.gz.gpg` mới nhất và file `.sha256` cùng tên.
  2. Giải mã (Git Bash trên Windows và Ubuntu đều có sẵn gpg), nhập mật khẩu khi được hỏi: `gpg --pinentry-mode loopback --output atelier-<thời điểm>.archive.gz --decrypt atelier-<thời điểm>.archive.gz.gpg`
  3. Kiểm tra: `sha256sum -c atelier-<thời điểm>.archive.gz.sha256`
  4. Chép file lên máy chủ mới rồi chạy `sh restore.sh <file> --yes-overwrite-live`. Nhớ mang theo `TWOFA_ENC_KEY` cũ.
- **Thu hồi quyền Google Drive:** xóa client `Atalier backup` trong Google Auth Platform → Clients. rclone không làm mới được quyền nữa, quyền đang dùng hết hạn trong vòng 1 giờ. Đăng nhập Google của web không bị ảnh hưởng vì dùng client khác. **Tắt hẳn:** xóa hai file bí mật ở trên.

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
- Tấn công thử chỉ nhắm vào web của nhóm (`https://atalier.click`, hoặc cổng 8443 của nhóm cho bài "đánh thẳng vào máy chủ gốc"), không DoS, và không đụng dịch vụ của người khác trên máy. Dùng bảng điều khiển `tools/attack-demo` (gửi tuần tự, tối đa 45 yêu cầu mỗi lượt); kịch bản demo ở `docs/SECURITY_DEMO.md`.
- Không đưa `/etc/nft-marketplace/tls/origin.key` vào git, chat hay email.

## Còn thiếu

- **Lớp bảo vệ.**
  - Đã có: giới hạn tốc độ theo từng nhóm đường dẫn (cảnh báo `RATE_LIMIT`), phát hiện dò mật khẩu (`BRUTE_FORCE`), kiểm tra `Origin` chống CSRF, header bảo mật, báo cáo vi phạm CSP (`CSP_VIOLATION`), WAF tự viết (SQLi, XSS, NoSQL Injection, duyệt thư mục, dò file, công cụ quét), chế độ IDS/IPS đổi ngay trên trang Giám sát an ninh, IPS tự chặn IP 10 phút sau 5 yêu cầu tấn công trong 10 phút, chặn và bỏ chặn IP thủ công, nhật ký thao tác quản trị, xác thực hai lớp, sao lưu tự động. Chi tiết ở `docs/API.md`.
  - `MODE` trong `.env` chỉ là chế độ lúc khởi động lần đầu; sau đó chế độ lưu trong bảng `settings` và đổi trên trang Giám sát an ninh.
  - Chưa có: ghi log từng request (collection `request_logs` đã tạo nhưng chưa có gì ghi vào).
  - `TRUST_PROXY=uniquelocal`: backend đọc đúng IP thật của người truy cập sau Cloudflare và Nginx (đã kiểm tra trên web thật ngày 9/12/2026: IP giả trong `X-Forwarded-For` không được tin).
