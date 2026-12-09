#!/bin/sh
# Kiểm tra tính toàn vẹn và khả năng phục hồi bản sao lưu vào CSDL riêng (nft_restore_test).
# Tuyệt đối không ghi vào CSDL thật nft_marketplace.
set -eu
cd "$(dirname "$0")"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/nft-marketplace}"
FILE="${1:-}"

if [ -z "$FILE" ]; then
  FILE="$(ls -1t "$BACKUP_DIR"/atelier-*.archive.gz 2>/dev/null | head -n 1 || true)"
fi

FILE_NAME="khong-co"
if [ -n "$FILE" ]; then
  FILE_NAME="$(basename "$FILE" | tr -cd 'A-Za-z0-9._-')"
  [ -n "$FILE_NAME" ] || FILE_NAME="khong-hop-le"
fi

COLLECTIONS_COUNT=0
DOCUMENTS_COUNT=0
TEST_PASSED=0
FAIL_REASON="lỗi không xác định"

cleanup_on_exit() {
  # Luôn xóa CSDL thử nghiệm nft_restore_test khi kết thúc, kể cả khi gặp lỗi.
  docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_restore_test --eval "db.dropDatabase()"' </dev/null >/dev/null 2>&1 || true

  if [ "$TEST_PASSED" -ne 1 ]; then
    echo "Kiểm tra phục hồi thất bại: $FAIL_REASON" >&2
    ALERT_MSG="Kiểm tra phục hồi thất bại: ${FAIL_REASON}"
    ALERT_JS="db.alerts.insertOne({ ts: new Date(), ip: null, type: 'RESTORE_TEST', sid: 'OPS-restore-test', message: '${ALERT_MSG}', evidence: { file: '${FILE_NAME}', collections: ${COLLECTIONS_COUNT}, documents: ${DOCUMENTS_COUNT} }, mode: null, action: 'logged' })"
    docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "$1"' _ "$ALERT_JS" </dev/null >/dev/null 2>&1 || true
    exit 1
  fi
}
trap cleanup_on_exit EXIT

if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  FAIL_REASON="không tìm thấy file sao lưu"
  exit 1
fi

if [ ! -f "${FILE}.sha256" ]; then
  FAIL_REASON="thiếu file kiểm tra .sha256"
  exit 1
fi

if ! (cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256"); then
  FAIL_REASON="sai mã SHA-256"
  exit 1
fi

FAIL_REASON="lỗi mongorestore"
docker compose exec -T mongo sh -c 'exec mongorestore --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --nsInclude "nft_marketplace.*" --nsFrom "nft_marketplace.*" --nsTo "nft_restore_test.*" --drop' < "$FILE"

COMPARE_JS='
const rDb = db.getSiblingDB("nft_restore_test");
const lDb = db.getSiblingDB("nft_marketplace");
const rCols = rDb.getCollectionNames().filter(function (n) { return n.indexOf("system.") !== 0; }).sort();
const lCols = lDb.getCollectionNames().filter(function (n) { return n.indexOf("system.") !== 0; });
const lMap = {};
for (var i = 0; i < lCols.length; i++) { lMap[lCols[i]] = true; }
var totalDocs = 0;
var missing = 0;
for (var j = 0; j < rCols.length; j++) {
  var name = rCols[j];
  var rc = rDb.getCollection(name).countDocuments({});
  var lc = lMap[name] ? lDb.getCollection(name).countDocuments({}) : -1;
  totalDocs += rc;
  if (lc < 0) missing += 1;
  print("ROW\t" + name + "\t" + rc + "\t" + (lc < 0 ? "THIEU" : lc));
}
print("TOTAL\t" + rCols.length + "\t" + totalDocs + "\t" + missing);
'

FAIL_REASON="lỗi đọc số bản ghi để đối chiếu"
RAW_REPORT="$(docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_restore_test --eval "$1"' _ "$COMPARE_JS" </dev/null)"

echo "Đối chiếu số bản ghi (file: $FILE_NAME):"
printf '%-28s %15s %15s\n' "Bảng (collection)" "nft_restore_test" "nft_marketplace"
printf '%-28s %15s %15s\n' "----------------------------" "----------------" "---------------"

MISSING_COUNT=0
while IFS="$(printf '\t')" read -r KIND COL_A COL_B COL_C; do
  if [ "$KIND" = "ROW" ]; then
    printf '%-28s %15s %15s\n' "$COL_A" "$COL_B" "$COL_C"
  elif [ "$KIND" = "TOTAL" ]; then
    COLLECTIONS_COUNT="$COL_A"
    DOCUMENTS_COUNT="$COL_B"
    MISSING_COUNT="$COL_C"
  fi
done <<EOF
$RAW_REPORT
EOF

if [ "$MISSING_COUNT" -gt 0 ]; then
  FAIL_REASON="có bảng trong bản khôi phục không tồn tại ở CSDL thật"
  exit 1
fi

if [ "$DOCUMENTS_COUNT" -le 0 ]; then
  FAIL_REASON="tổng số bản ghi khôi phục bằng 0"
  exit 1
fi

SUCCESS_MSG="Kiểm tra phục hồi thành công: ${COLLECTIONS_COUNT} bảng, ${DOCUMENTS_COUNT} bản ghi từ ${FILE_NAME}"
echo "$SUCCESS_MSG"

ALERT_JS="db.alerts.insertOne({ ts: new Date(), ip: null, type: 'RESTORE_TEST', sid: 'OPS-restore-test', message: '${SUCCESS_MSG}', evidence: { file: '${FILE_NAME}', collections: ${COLLECTIONS_COUNT}, documents: ${DOCUMENTS_COUNT} }, mode: null, action: 'logged' })"
docker compose exec -T mongo sh -c 'exec mongo --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin nft_marketplace --eval "$1"' _ "$ALERT_JS" </dev/null >/dev/null

TEST_PASSED=1
