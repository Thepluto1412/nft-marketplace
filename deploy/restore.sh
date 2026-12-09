#!/bin/sh
# Phục hồi thật vào CSDL nft_marketplace (chỉ dùng khi xảy ra sự cố).
# Bắt buộc truyền đường dẫn file sao lưu và cờ --yes-overwrite-live để tránh ghi đè nhầm.
set -eu
cd "$(dirname "$0")"

if [ "$#" -ne 2 ] || [ "$2" != "--yes-overwrite-live" ]; then
  echo "Cách dùng: sh restore.sh <đường_dẫn_file.archive.gz> --yes-overwrite-live" >&2
  echo "Cảnh báo: thao tác này sẽ GHI ĐÈ toàn bộ dữ liệu hiện tại của nft_marketplace." >&2
  exit 1
fi

FILE="$1"

if [ ! -f "$FILE" ]; then
  echo "Lỗi: không tìm thấy file sao lưu '$FILE'." >&2
  exit 1
fi

if [ ! -f "${FILE}.sha256" ]; then
  echo "Lỗi: thiếu file kiểm tra '${FILE}.sha256'." >&2
  exit 1
fi

echo "Đang kiểm tra mã SHA-256 của bản sao lưu..."
(cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256")

BACKEND_STOPPED=0
ensure_backend_started() {
  if [ "$BACKEND_STOPPED" -eq 1 ]; then
    echo "Đang khởi động lại container backend..."
    docker compose start backend </dev/null || true
    BACKEND_STOPPED=0
  fi
}
trap ensure_backend_started EXIT

echo "Đang tạm dừng container backend trước khi ghi đè dữ liệu..."
docker compose stop backend </dev/null
BACKEND_STOPPED=1

echo "Đang phục hồi dữ liệu vào nft_marketplace từ $(basename "$FILE")..."
docker compose exec -T mongo sh -c 'exec mongorestore -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --nsInclude "nft_marketplace.*" --drop' < "$FILE"

ensure_backend_started
echo "Phục hồi dữ liệu thành công và đã khởi động lại backend."
