#!/bin/sh
# Tạo hoặc cập nhật tài khoản MongoDB CHỈ ĐỌC để xem database bằng MongoDB Compass.
# Chạy từ laptop, tại thư mục repo (PowerShell hoặc Git Bash):
#   scp deploy/compass-user.sh root@192.0.2.10:/tmp/compass-user.sh
#   ssh root@192.0.2.10 'sh /tmp/compass-user.sh; rm -f /tmp/compass-user.sh'
#
# - User "compass_readonly" của database nft_marketplace, quyền "read": đọc được mọi bảng của
#   database này, không thêm/sửa/xóa được, không thấy database khác trên máy chủ.
# - Mật khẩu ngẫu nhiên nằm ở /etc/nft-marketplace/compass-readonly-password (chỉ root đọc được).
#   tools/db-compass/start-compass.ps1 đọc file này qua SSH mỗi lần mở Compass, không in ra màn hình.
# - Chạy lại an toàn: user đã có thì chỉ đặt lại quyền và mật khẩu theo file.
# - User này không nằm trong bản sao lưu (mongodump chỉ chép database nft_marketplace):
#   khôi phục MongoDB lên máy chủ mới thì chạy lại script này.
# - Gỡ: mở mongo bằng user root trong container mongo, chạy
#   db.getSiblingDB('nft_marketplace').dropUser('compass_readonly'), rồi xóa file mật khẩu.
set -eu

DEPLOY_DIR=/opt/nft-marketplace/deploy
PW_FILE=/etc/nft-marketplace/compass-readonly-password
DB_USER=compass_readonly

cd "$DEPLOY_DIR"
umask 077
mkdir -p "$(dirname "$PW_FILE")"
if [ ! -s "$PW_FILE" ]; then
  openssl rand -hex 24 > "$PW_FILE.tmp"
  mv "$PW_FILE.tmp" "$PW_FILE"
  echo "Đã tạo mật khẩu mới ở $PW_FILE"
fi
chmod 600 "$PW_FILE"
PW=$(tr -d '\r\n' < "$PW_FILE")
case "$PW" in
  '' | *[!0-9a-f]*) echo "Lỗi: mật khẩu trong $PW_FILE không phải chuỗi hex." >&2; exit 1 ;;
esac

# Lệnh cho mongo đi qua stdin để mật khẩu không nằm trên dòng lệnh của tiến trình.
{
  printf 'var dbUser = "%s", pw = "%s";\n' "$DB_USER" "$PW"
  cat <<'JS'
var roles = [{ role: 'read', db: 'nft_marketplace' }];
if (db.getUser(dbUser)) { db.updateUser(dbUser, { pwd: pw, roles: roles }); print('Đã cập nhật user ' + dbUser + ': quyền read trên nft_marketplace.'); } else { db.createUser({ user: dbUser, pwd: pw, roles: roles }); print('Đã tạo user ' + dbUser + ': quyền read trên nft_marketplace.'); }
JS
} | docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace'

echo "== Kiểm tra bằng chính tài khoản mới:"
{
  printf 'var dbUser = "%s", pw = "%s";\n' "$DB_USER" "$PW"
  cat <<'JS'
if (!db.auth(dbUser, pw)) { print('LỖI: không đăng nhập được bằng ' + dbUser); quit(1); }
print('Đăng nhập được. Đọc thử: ' + db.getCollectionNames().length + ' bảng, ' + db.nfts.countDocuments({}) + ' NFT.');
try { db.compass_write_check.insertOne({ t: new Date() }); print('LỖI: tài khoản vẫn ghi được!'); db.compass_write_check.drop(); quit(2); } catch (e) { print('Ghi bị chặn đúng như mong đợi (' + (e.codeName || e.code || e) + ').'); }
JS
} | docker compose exec -T mongo sh -c 'exec mongo --quiet nft_marketplace'
