#!/bin/sh
# Gửi thêm một bản sao lưu ra ngoài máy chủ: mã hóa bằng gpg (AES-256) rồi chép lên Google Drive
# bằng rclone chạy trong container Docker (không cài gì vào hệ thống của VPS dùng chung).
# Cách dùng: sh backup-offsite.sh /var/backups/nft-marketplace/atelier-<thời điểm UTC>.archive.gz
# backup.sh tự gọi script này sau mỗi lần sao lưu thành công.
# Chưa cài (thiếu file mật khẩu hoặc cấu hình rclone, xem docs/DEPLOY.md) thì bỏ qua và thoát 0.
set -eu
cd "$(dirname "$0")"

FILE_PATH="${1:-}"
SECRETS_DIR="${OFFSITE_SECRETS_DIR:-/etc/nft-marketplace}"
PASS_FILE="${SECRETS_DIR}/backup-passphrase"
RCLONE_DIR="${SECRETS_DIR}/rclone"
REMOTE="${OFFSITE_REMOTE:-atelier-drive:Atelier-backups}"
KEEP_DAYS="${OFFSITE_KEEP_DAYS:-30}"
RCLONE_IMAGE="${RCLONE_IMAGE:-rclone/rclone:1.76.1}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nft-marketplace}"

if [ ! -f "$PASS_FILE" ] || [ ! -f "${RCLONE_DIR}/rclone.conf" ]; then
  echo "Bỏ qua gửi lên Google Drive: chưa cài (xem mục Sao lưu lên Google Drive trong docs/DEPLOY.md)."
  exit 0
fi

FILE_NAME="khong-co"
if [ -n "$FILE_PATH" ]; then
  FILE_NAME="$(basename "$FILE_PATH" | tr -cd 'A-Za-z0-9._-')"
fi

STEP="kiểm tra file sao lưu"
DONE=0
WORK=""
umask 077

write_alert() {
  # Giống backup.sh: ghi một dòng BACKUP vào bảng alerts. Telegram báo khi nội dung có chữ "thất bại".
  ALERT_JS="db.alerts.insertOne({ ts: new Date(), ip: null, type: 'BACKUP', sid: 'OPS-backup-offsite', message: '$1', evidence: $2, mode: null, action: 'logged' })"
  docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "$1"' _ "$ALERT_JS" </dev/null >/dev/null
}

finish() {
  if [ -n "$WORK" ]; then
    gpgconf --homedir "${WORK}/gnupg" --kill gpg-agent >/dev/null 2>&1 || true
    rm -rf "$WORK"
  fi
  if [ "$DONE" -ne 1 ]; then
    echo "Lỗi: gửi bản sao lưu lên Google Drive thất bại ở bước: $STEP" >&2
    write_alert "Gửi bản sao lưu lên Google Drive thất bại ở bước: ${STEP}" "{ file: '${FILE_NAME}', step: '${STEP}' }" || true
    exit 1
  fi
}
trap finish EXIT

if [ -z "$FILE_PATH" ] || [ ! -s "$FILE_PATH" ] || [ ! -f "${FILE_PATH}.sha256" ]; then
  echo "Lỗi: cần đường dẫn tới file .archive.gz có kèm file .sha256." >&2
  exit 1
fi

run_rclone() {
  # Container riêng của dự án (tên nft-marketplace-rclone-*), tự xóa khi xong, không mở cổng nào.
  RUN_ID="$(od -An -N4 -tu4 /dev/urandom | tr -d ' ')"
  timeout 900 docker run --rm --name "nft-marketplace-rclone-${RUN_ID}" \
    -v "${RCLONE_DIR}:/config/rclone" \
    -v "${WORK}/out:/data:ro" \
    "$RCLONE_IMAGE" "$@" \
    --retries 3 --low-level-retries 5 --contimeout 20s --timeout 60s --stats 0 -q
}

STEP="tạo thư mục tạm"
WORK="$(mktemp -d "${BACKUP_DIR}/.offsite.XXXXXX")"
mkdir -m 700 "${WORK}/out" "${WORK}/gnupg"

STEP="mã hóa"
# Thư mục khóa gpg tạm: không tạo hay sửa /root/.gnupg trên máy dùng chung.
GNUPGHOME="${WORK}/gnupg" gpg --batch --yes --quiet --no-tty --pinentry-mode loopback \
  --passphrase-file "$PASS_FILE" --symmetric --cipher-algo AES256 \
  --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 \
  --output "${WORK}/out/${FILE_NAME}.gpg" "$FILE_PATH"
# File .sha256 là mã băm của bản chưa mã hóa: dùng để kiểm tra sau khi giải mã, không chứa dữ liệu.
cp "${FILE_PATH}.sha256" "${WORK}/out/${FILE_NAME}.sha256"

STEP="gửi lên Google Drive"
run_rclone copy /data "$REMOTE"

STEP="xóa bản cũ hơn ${KEEP_DAYS} ngày trên Google Drive"
# Xóa hẳn (không qua thùng rác) để dữ liệu trên Drive không ở lại quá ${KEEP_DAYS} ngày.
run_rclone delete "$REMOTE" --min-age "${KEEP_DAYS}d" --include 'atelier-*' --drive-use-trash=false

SIZE="$(wc -c < "${WORK}/out/${FILE_NAME}.gpg" | tr -d ' ')"
DONE=1
echo "Đã gửi lên Google Drive: ${FILE_NAME}.gpg (${SIZE} byte, đã mã hóa AES-256)"
write_alert \
  "Đã gửi bản sao lưu đã mã hóa lên Google Drive: ${FILE_NAME}.gpg" \
  "{ file: '${FILE_NAME}.gpg', bytes: ${SIZE}, keepDays: ${KEEP_DAYS} }" \
  || echo "Cảnh báo: không ghi được dòng BACKUP vào bảng alerts." >&2
