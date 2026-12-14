#!/bin/sh
# Cài đặt lịch cron sao lưu hằng ngày và kiểm tra phục hồi hằng tuần vào /etc/cron.d/nft-marketplace-backup.
# Script có thể chạy lại nhiều lần (idempotent) và không đụng tới các file cron khác.
set -eu
cd "$(dirname "$0")"

DEPLOY_DIR="$(pwd -P)"
CRON_FILE="/etc/cron.d/nft-marketplace-backup"

cat > "$CRON_FILE" <<EOF
# Atelier: sao lưu MongoDB lúc 03:15 giờ Việt Nam (20:15 UTC) mỗi ngày (kèm bản mã hóa lên Google Drive nếu đã cài),
# kiểm tra phục hồi lúc 03:45 sáng Chủ nhật giờ Việt Nam (20:45 UTC thứ Bảy),
# kiểm tra bản trên Google Drive lúc 04:15 sáng Chủ nhật giờ Việt Nam (21:15 UTC thứ Bảy).
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 20 * * * root /bin/sh ${DEPLOY_DIR}/backup.sh >> /var/log/nft-marketplace-backup.log 2>&1
45 20 * * 6 root /bin/sh ${DEPLOY_DIR}/restore-test.sh >> /var/log/nft-marketplace-backup.log 2>&1
15 21 * * 6 root /bin/sh ${DEPLOY_DIR}/offsite-check.sh >> /var/log/nft-marketplace-backup.log 2>&1
EOF

chmod 644 "$CRON_FILE"
cat "$CRON_FILE"
