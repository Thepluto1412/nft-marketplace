#!/bin/sh
# Kiểm tra bản sao lưu trên Google Drive còn dùng được: tải bản mới nhất về thư mục tạm, giải mã,
# đối chiếu SHA-256 rồi thử phục hồi vào CSDL tạm nft_restore_test bằng restore-test.sh
# (không đụng dữ liệu thật). Tự chạy lúc 04:15 sáng Chủ nhật giờ Việt Nam, hoặc chạy tay: sh offsite-check.sh
set -eu
cd "$(dirname "$0")"

SECRETS_DIR="${OFFSITE_SECRETS_DIR:-/etc/nft-marketplace}"
PASS_FILE="${SECRETS_DIR}/backup-passphrase"
RCLONE_DIR="${SECRETS_DIR}/rclone"
REMOTE="${OFFSITE_REMOTE:-atelier-drive:Atelier-backups}"
RCLONE_IMAGE="${RCLONE_IMAGE:-rclone/rclone:1.76.1}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nft-marketplace}"

if [ ! -f "$PASS_FILE" ] || [ ! -f "${RCLONE_DIR}/rclone.conf" ]; then
  echo "Bỏ qua kiểm tra bản trên Google Drive: chưa cài (xem docs/DEPLOY.md)."
  exit 0
fi

STEP="chuẩn bị"
DONE=0
WORK=""
NAME="khong-co"
umask 077

write_alert() {
  ALERT_JS="db.alerts.insertOne({ ts: new Date(), ip: null, type: 'RESTORE_TEST', sid: 'OPS-offsite-check', message: '$1', evidence: $2, mode: null, action: 'logged' })"
  docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "$1"' _ "$ALERT_JS" </dev/null >/dev/null
}

finish() {
  if [ -n "$WORK" ]; then
    gpgconf --homedir "${WORK}/gnupg" --kill gpg-agent >/dev/null 2>&1 || true
    rm -rf "$WORK"
  fi
  if [ "$DONE" -ne 1 ]; then
    echo "Kiểm tra bản sao lưu trên Google Drive thất bại ở bước: $STEP" >&2
    write_alert "Kiểm tra bản sao lưu trên Google Drive thất bại ở bước: ${STEP}" "{ file: '${NAME}', step: '${STEP}' }" || true
    exit 1
  fi
}
trap finish EXIT

run_rclone() {
  RUN_ID="$(od -An -N4 -tu4 /dev/urandom | tr -d ' ')"
  timeout 900 docker run --rm --name "nft-marketplace-rclone-${RUN_ID}" \
    -v "${RCLONE_DIR}:/config/rclone" \
    -v "${WORK}/in:/data" \
    "$RCLONE_IMAGE" "$@" \
    --retries 3 --low-level-retries 5 --contimeout 20s --timeout 60s --stats 0 -q
}

STEP="tạo thư mục tạm"
WORK="$(mktemp -d "${BACKUP_DIR}/.offsite-check.XXXXXX")"
mkdir -m 700 "${WORK}/in" "${WORK}/gnupg"

STEP="liệt kê bản sao lưu trên Google Drive"
LISTING="$(run_rclone lsf "$REMOTE" --files-only --include 'atelier-*.archive.gz.gpg')"
# Tên file chứa thời điểm UTC nên sắp xếp theo tên là theo thời gian.
NAME="$(printf '%s\n' "$LISTING" | sort | tail -n 1 | tr -cd 'A-Za-z0-9._-')"
if [ -z "$NAME" ]; then
  STEP="tìm bản sao lưu (Google Drive chưa có bản nào)"
  exit 1
fi
BASE="${NAME%.gpg}"

STEP="tải về từ Google Drive"
run_rclone copyto "${REMOTE}/${NAME}" "/data/${NAME}"
run_rclone copyto "${REMOTE}/${BASE}.sha256" "/data/${BASE}.sha256"

STEP="giải mã"
GNUPGHOME="${WORK}/gnupg" gpg --batch --yes --quiet --no-tty --pinentry-mode loopback \
  --passphrase-file "$PASS_FILE" --decrypt --output "${WORK}/in/${BASE}" "${WORK}/in/${NAME}"

STEP="đối chiếu SHA-256"
(cd "${WORK}/in" && sha256sum -c "${BASE}.sha256" >/dev/null)

STEP="thử phục hồi vào CSDL tạm"
sh ./restore-test.sh "${WORK}/in/${BASE}"

DONE=1
echo "Bản trên Google Drive dùng được: ${NAME} giải mã, đúng SHA-256 và phục hồi được."
write_alert \
  "Kiểm tra bản sao lưu trên Google Drive thành công: ${NAME} giải mã và phục hồi được" \
  "{ file: '${NAME}' }" \
  || echo "Cảnh báo: không ghi được dòng RESTORE_TEST vào bảng alerts." >&2
