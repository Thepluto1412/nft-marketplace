#!/bin/sh
# Tạo deploy/.env từ .env.example, sinh mật khẩu ngẫu nhiên NGAY TRÊN MÁY CHỦ.
# Mật khẩu không bao giờ rời khỏi máy chủ. Chạy lại khi .env đã có sẽ không ghi đè.
set -eu
cd "$(dirname "$0")"

if [ -f .env ]; then
  echo ".env đã tồn tại, giữ nguyên (xóa file đó nếu muốn tạo lại, nhưng MongoDB vẫn giữ mật khẩu cũ)."
  exit 0
fi

gen() { openssl rand -hex 24; }

umask 077
sed \
  -e "s/^MONGO_ROOT_PASSWORD=.*/MONGO_ROOT_PASSWORD=$(gen)/" \
  -e "s/^MONGO_APP_PASSWORD=.*/MONGO_APP_PASSWORD=$(gen)/" \
  -e "s/^ADMIN_KEY=.*/ADMIN_KEY=$(gen)/" \
  .env.example > .env

echo "Đã tạo deploy/.env (quyền 600) với mật khẩu ngẫu nhiên."
