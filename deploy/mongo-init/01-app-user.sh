#!/bin/bash
# Được image mongo "source" một lần khi volume dữ liệu còn trống (KHÔNG chmod +x file này).
# Mảng ${mongo[@]} do entrypoint cung cấp: shell (mongo hoặc mongosh) đã đăng nhập bằng root.
# Tạo user riêng cho backend, chỉ có quyền đọc/ghi database nft_marketplace.
# Dùng .sh thay vì .js vì shell "mongo" cũ của MongoDB 4.4 không đọc được biến môi trường.
set -eu
: "${MONGO_APP_USER:?Thiếu MONGO_APP_USER}"
: "${MONGO_APP_PASSWORD:?Thiếu MONGO_APP_PASSWORD}"
APP_DB="${MONGO_INITDB_DATABASE:-nft_marketplace}"

"${mongo[@]}" "$APP_DB" <<JS
db.createUser({
  user: "$MONGO_APP_USER",
  pwd: "$MONGO_APP_PASSWORD",
  roles: [{ role: "readWrite", db: "$APP_DB" }]
});
print("Đã tạo user $MONGO_APP_USER cho database $APP_DB");
JS
