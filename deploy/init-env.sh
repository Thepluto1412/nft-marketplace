#!/bin/sh
# Tạo deploy/.env từ .env.example, sinh mật khẩu ngẫu nhiên NGAY TRÊN MÁY CHỦ.
# Mật khẩu không bao giờ rời khỏi máy chủ. Chạy lại khi .env đã có sẽ không ghi đè.
set -eu
cd "$(dirname "$0")"

gen() { openssl rand -hex 24; }
gen32() { openssl rand -hex 32; }

if [ -f .env ]; then
  # .env tạo từ bản cũ chưa có CAPTCHA_SECRET: thêm khóa ngẫu nhiên, không đổi giá trị nào khác.
  if ! grep -q '^CAPTCHA_SECRET=.' .env; then
    sed -i '/^CAPTCHA_SECRET=$/d' .env
    printf 'CAPTCHA_SECRET=%s\n' "$(gen)" >> .env
    echo "Đã thêm CAPTCHA_SECRET ngẫu nhiên vào .env."
  fi
  if ! grep -q '^TWOFA_ENC_KEY=.' .env; then
    sed -i '/^TWOFA_ENC_KEY=$/d' .env
    printf 'TWOFA_ENC_KEY=%s\n' "$(gen32)" >> .env
    echo "Đã thêm TWOFA_ENC_KEY ngẫu nhiên vào .env."
  fi
  echo ".env đã tồn tại, giữ nguyên các giá trị đã có (xóa file đó nếu muốn tạo lại, nhưng MongoDB vẫn giữ mật khẩu cũ)."
  exit 0
fi

umask 077
sed \
  -e "s/^MONGO_ROOT_PASSWORD=.*/MONGO_ROOT_PASSWORD=$(gen)/" \
  -e "s/^MONGO_APP_PASSWORD=.*/MONGO_APP_PASSWORD=$(gen)/" \
  -e "s/^ADMIN_KEY=.*/ADMIN_KEY=$(gen)/" \
  -e "s/^CAPTCHA_SECRET=.*/CAPTCHA_SECRET=$(gen)/" \
  -e "s/^TWOFA_ENC_KEY=.*/TWOFA_ENC_KEY=$(gen32)/" \
  .env.example > .env

echo "Đã tạo deploy/.env (quyền 600) với mật khẩu ngẫu nhiên."
