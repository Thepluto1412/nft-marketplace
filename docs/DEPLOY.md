# Triển khai lên VPS

Máy chủ: `192.0.2.10`, Ubuntu 22.04, đăng nhập `root` bằng khóa SSH. Máy này **dùng chung**: một số cổng, cơ sở dữ liệu và container trên máy là của người khác. Không được đụng vào chúng.

Web của nhóm chạy ở **http://192.0.2.10:8080**.

## Kiến trúc

```
Internet ──► :8080  web      Nginx: frontend tĩnh + chuyển /api/ sang backend
                     │
                     ▼
                    backend  Node 24: REST API + indexer Sepolia (không mở cổng ra ngoài)
                     │
                     ▼
                    mongo    MongoDB 4.4, có mật khẩu (không mở cổng ra ngoài)
```

Ba container nằm trong mạng Docker riêng của dự án `nft-marketplace`. Chỉ cổng 8080 được mở ra Internet.

MongoDB dùng bản 4.4 vì CPU của VPS không hỗ trợ AVX. Từ bản 5.0, `mongod` cần AVX và dừng ngay với mã thoát 132.

| File | Vai trò |
|---|---|
| `deploy/docker-compose.yml` | Khai báo 3 container, giới hạn RAM và log |
| `deploy/nginx/default.conf` | Giới hạn 20 req/s cho `/api/`, ghi IP thật vào `X-Forwarded-For`, `noindex` và `Cache-Control: no-cache` cho `/api/`, cache dài cho `/assets/` |
| `deploy/nginx/security-headers.conf` | Header bảo mật và CSP dùng chung, được include vào từng location |
| `deploy/mongo-init/01-app-user.sh` | Tạo user `nft_app` chỉ có quyền đọc/ghi `nft_marketplace` |
| `frontend/public/robots.txt` | Không cho máy tìm kiếm lập chỉ mục `/api/` |
| `deploy/.env.example` | Mẫu cấu hình; file `.env` thật chỉ nằm trên máy chủ |
| `deploy/init-env.sh` | Tạo `.env` với mật khẩu ngẫu nhiên ngay trên máy chủ |
| `deploy/pack.ps1` | Đóng gói mã nguồn trên Windows (bỏ `node_modules`, `dist`, `.env`) |
| `backend/Dockerfile`, `frontend/Dockerfile` | Build image backend và frontend |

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
docker compose build
docker compose run --rm --no-deps web nginx -t
docker compose up -d
```

Lệnh `nginx -t` kiểm tra cấu hình Nginx mới trong một container tạm, trước khi thay container web đang chạy. Nếu nó báo lỗi thì **dừng lại, không chạy `up -d`**: web cũ vẫn chạy bình thường trong lúc sửa.

Gói mã nguồn không chứa `.env`, nên mật khẩu trên máy chủ được giữ nguyên.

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

## Còn thiếu

- **HTTPS.** Cần một tên miền trỏ về IP này. Hiện chạy HTTP; MetaMask vẫn kết nối được trên HTTP.
- **Frontend đọc dữ liệu trực tiếp từ chuỗi** (`VITE_DATA_SOURCE=chain`). `ApiDataSource` của frontend đang gọi các đường dẫn chưa có trong backend (`/api/listings`, `/api/proceeds`, `/api/admin/events`), nên chưa bật chế độ `api` được. Cần sửa cho khớp với `docs/API.md` trước.
- **Lớp bảo vệ** (ghi log request, rate limit trong app, phát hiện SQLi/XSS, chế độ IDS/IPS) chưa làm. `TRUST_PROXY=uniquelocal` đã đặt sẵn để backend đọc đúng IP thật của người truy cập.
