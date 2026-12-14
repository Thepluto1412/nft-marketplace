#!/bin/sh
# Sao lưu cơ sở dữ liệu MongoDB (nft_marketplace) dưới dạng archive nén gzip.
# Chạy bằng quyền root trên VPS, trong thư mục deploy/ của dự án.
set -eu
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/nft-marketplace}"
KEEP="${KEEP:-7}"
umask 077

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE_NAME="atelier-${STAMP}.archive.gz"
FILE_PATH="${BACKUP_DIR}/${FILE_NAME}"
PART_PATH="${FILE_PATH}.part"

SUCCESS=0

write_alert() {
  # Chỉ truyền chuỗi JS được tạo từ giá trị an toàn trong script.
  ALERT_JS="db.alerts.insertOne({ ts: new Date(), ip: null, type: 'BACKUP', sid: 'OPS-backup', message: '$1', evidence: $2, mode: null, action: 'logged' })"
  docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "$1"' _ "$ALERT_JS" </dev/null >/dev/null
}

cleanup_on_exit() {
  if [ "$SUCCESS" -ne 1 ]; then
    rm -f "$PART_PATH"
    echo "Lỗi: sao lưu dữ liệu thất bại." >&2
    write_alert "Sao lưu dữ liệu thất bại" "{ file: '${FILE_NAME}' }" || true
    exit 1
  fi
}
trap cleanup_on_exit EXIT

# Chạy mongodump bên trong container mongo; bỏ bảng kyc_documents để ảnh giấy tờ chờ duyệt không nằm trong bản sao lưu.
docker compose exec -T mongo sh -c 'exec mongodump --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --db nft_marketplace --excludeCollection=kyc_documents' </dev/null > "$PART_PATH"

if [ ! -s "$PART_PATH" ]; then
  echo "Lỗi: file sao lưu tạm rỗng sau khi chạy mongodump." >&2
  exit 1
fi

mv -f "$PART_PATH" "$FILE_PATH"

# Tạo file kiểm tra SHA-256 với tên file tương đối để kiểm tra thuận tiện trên cả Linux và Windows.
(cd "$BACKUP_DIR" && sha256sum "$FILE_NAME" > "${FILE_NAME}.sha256")

# Xóa các bản sao lưu cũ, chỉ giữ KEEP bản mới nhất cùng file .sha256 đi kèm.
COUNT=0
ls -1t "$BACKUP_DIR"/atelier-*.archive.gz 2>/dev/null | while IFS= read -r OLD_FILE; do
  [ -f "$OLD_FILE" ] || continue
  COUNT=$((COUNT + 1))
  if [ "$COUNT" -gt "$KEEP" ]; then
    rm -f "$OLD_FILE" "${OLD_FILE}.sha256"
  fi
done

KEPT="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'atelier-*.archive.gz' | wc -l | tr -d ' ')"
BYTES="$(wc -c < "$FILE_PATH" | tr -d ' ')"
SHA16="$(awk '{print substr($1, 1, 16)}' "${FILE_PATH}.sha256")"
HUMAN_SIZE="$(awk -v b="$BYTES" 'BEGIN {
  if (b >= 1073741824) printf "%.2f GB", b / 1073741824;
  else if (b >= 1048576) printf "%.2f MB", b / 1048576;
  else if (b >= 1024) printf "%.1f KB", b / 1024;
  else printf "%d B", b;
}')"

echo "Đã sao lưu: $FILE_PATH ($HUMAN_SIZE)"

# File sao lưu đã xong: lỗi ghi cảnh báo phía sau không được biến lần sao lưu thành "thất bại".
SUCCESS=1

write_alert \
  "Sao lưu dữ liệu thành công: ${FILE_NAME} (${HUMAN_SIZE})" \
  "{ file: '${FILE_NAME}', bytes: ${BYTES}, sha256: '${SHA16}', kept: ${KEPT} }" \
  || echo "Cảnh báo: không ghi được dòng BACKUP vào bảng alerts." >&2

# Gửi thêm một bản đã mã hóa lên Google Drive (nếu đã cài, xem docs/DEPLOY.md).
# Lỗi ở bước này tự ghi cảnh báo riêng và không làm hỏng bản sao lưu trên máy chủ.
sh ./backup-offsite.sh "$FILE_PATH" || echo "Cảnh báo: chưa gửi được bản sao lưu lên Google Drive." >&2
