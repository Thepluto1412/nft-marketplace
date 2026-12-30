# Xem database bằng MongoDB Compass

Mở database MongoDB của atalier.click (database `nft_marketplace`) trong MongoDB Compass, ở chế độ chỉ đọc.

## Cách mở

- Nhấp đúp lối tắt **Database Atalier (Compass)** ngoài Desktop.
- Một cửa sổ PowerShell mở đường hầm SSH tới VPS, rồi Compass tự kết nối.
- Giữ cửa sổ PowerShell đó mở trong lúc xem. Đóng cửa sổ (hoặc bấm Ctrl+C trong đó) là ngắt kết nối.
- Cửa sổ PowerShell có thể hiện vài dòng tiếng Anh do Compass in ra (ví dụ "deprecated"). Các dòng này vô hại.

Không có lối tắt thì chạy tại thư mục repo:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\db-compass\start-compass.ps1
```

## Cách hoạt động

- MongoDB chạy trong container `mongo` của Docker Compose trên VPS và không mở cổng ra Internet.
- [start-compass.ps1](start-compass.ps1) SSH vào VPS để lấy IP nội bộ của container và mật khẩu user chỉ đọc, mở đường hầm `127.0.0.1:27018` → `mongo:27017`, rồi mở Compass với:
  - `--readOnly`: ẩn mọi nút thêm, sửa, xóa;
  - `--protectConnectionStrings`: che mật khẩu trong chuỗi kết nối;
  - tắt gửi thống kê sử dụng, khung góp ý và tự cập nhật.
- User `compass_readonly` chỉ có quyền `read` trên `nft_marketplace`: bấm nhầm cũng không ghi được, và không thấy database nào khác.
- Mật khẩu chỉ nằm ở `/etc/nft-marketplace/compass-readonly-password` trên VPS (chỉ root đọc được). Script không in ra màn hình và không ghi ra laptop.
- Tên đăng nhập và mật khẩu được đưa vào chuỗi kết nối, vì Compass 1.53 tự tắt ngay khi nhận tham số `--username`/`--password`.

## Lưu ý khi chiếu lên lớp

User này xem được **mọi bảng**, kể cả các bảng có dữ liệu cá nhân:

| Bảng | Có gì |
| --- | --- |
| `users` | Email, mã băm mật khẩu, ví, liên kết Google/GitHub, 2FA |
| `vnd_orders`, `payment_webhooks` | Đơn hàng, thông tin chuyển khoản, mã sở hữu |
| `alerts`, `blocked_ips`, `login_attempts` | Địa chỉ IP người truy cập |
| `tickets` | Tin nhắn hỗ trợ |
| `kyc_documents` | Ảnh giấy tờ khi có hồ sơ chờ duyệt |

- Bảng nên mở khi chiếu: `nfts`, `listings`, `events`, `chain_state`, `sync_state`, `vnd_items`.
- Cần mở `users` thì bấm **Options** trên thanh truy vấn, điền ô **Project** chỉ các trường muốn hiện, ví dụ `{ username: 1, kind: 1, createdAt: 1 }`, rồi bấm **Find**.

## Cài đặt lần đầu (đã làm ngày 15/12/2026)

Máy phải có file `deploy/vps.local` ghi một dòng dạng `root@địa-chỉ-VPS` (file này không nằm trong git). `192.0.2.10` trong các lệnh dưới là địa chỉ mẫu, thay bằng địa chỉ thật.

1. Cài Compass:

   ```powershell
   winget install --id MongoDB.Compass.Full -e
   ```

2. Tạo user chỉ đọc trên VPS (chạy lại được; chạy lại sau khi khôi phục MongoDB lên máy chủ mới, vì user không nằm trong bản sao lưu):

   ```powershell
   scp deploy/compass-user.sh root@192.0.2.10:/tmp/compass-user.sh
   ```

   ```powershell
   ssh root@192.0.2.10 'sh /tmp/compass-user.sh; rm -f /tmp/compass-user.sh'
   ```

3. Tạo lối tắt ngoài Desktop:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\db-compass\start-compass.ps1 -CreateShortcut
   ```

## Khi có sự cố

| Tình huống | Cách xử lý |
| --- | --- |
| Cửa sổ báo chưa có địa chỉ VPS | Tạo file `deploy/vps.local` như mục trên |
| Cửa sổ báo không lấy được thông tin kết nối từ VPS | Thử `ssh root@192.0.2.10 hostname`. SSH chạy được mà vẫn lỗi thì làm lại bước 2 |
| Cổng 27018 bị chương trình khác dùng | Tắt chương trình đó rồi bấm lại lối tắt |
| Compass báo sai tên đăng nhập hoặc mật khẩu | Làm lại bước 2 (đặt lại mật khẩu theo file trên VPS) |
| Đường hầm đóng giữa chừng | Bấm lại lối tắt |
| Compass đã mở sẵn từ trước nên không thấy kết nối Atalier | Tắt hết cửa sổ Compass rồi bấm lại lối tắt |
| Cửa sổ báo Compass tắt ngay sau khi mở | Mở Compass từ menu Start xem có báo lỗi không, rồi bấm lại lối tắt |

## Gỡ bỏ

SSH vào VPS (`ssh root@192.0.2.10`), rồi chạy:

```sh
cd /opt/nft-marketplace/deploy
docker compose exec mongo sh -c 'mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "db.dropUser(\"compass_readonly\")"'
rm -f /etc/nft-marketplace/compass-readonly-password
```

Sau đó xóa lối tắt ngoài Desktop. Gỡ Compass trong **Cài đặt → Ứng dụng** của Windows.
