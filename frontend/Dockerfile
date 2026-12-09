# Bước 1: build giao diện React bằng Vite
FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Biến VITE_* được nhúng vào bundle lúc build, nên phải truyền qua build args.
ARG VITE_PUBLIC_RPC=https://ethereum-sepolia-rpc.publicnode.com
ARG VITE_DATA_SOURCE=chain
ARG VITE_CONTRACTS_VERIFIED=false
ENV VITE_PUBLIC_RPC=$VITE_PUBLIC_RPC \
    VITE_DATA_SOURCE=$VITE_DATA_SOURCE \
    VITE_CONTRACTS_VERIFIED=$VITE_CONTRACTS_VERIFIED

RUN npm run build

# Bước 2: chỉ giữ file tĩnh, phục vụ bằng Nginx
FROM nginx:1.27-alpine

# CSP connect-src phải cho phép đúng origin của nút RPC đã nhúng vào bundle ở bước 1, nên sinh
# biến $csp_rpc_origin (deploy/nginx/security-headers.conf dùng) từ cùng build arg. Chỉ nhận
# URL https:// có tên máy gồm chữ, số, dấu chấm, gạch ngang (và cổng): không chèn được ký tự
# lạ vào cấu hình Nginx. Sai dạng thì dừng build.
ARG VITE_PUBLIC_RPC=https://ethereum-sepolia-rpc.publicnode.com
RUN set -eu; \
    origin="$(printf '%s' "$VITE_PUBLIC_RPC" | sed -nE 's#^(https://[A-Za-z0-9.-]+(:[0-9]{1,5})?)(/[^[:space:]"]*)?$#\1#p')"; \
    if [ -z "$origin" ]; then echo "VITE_PUBLIC_RPC phải là URL https:// hợp lệ" >&2; exit 1; fi; \
    printf 'map $host $csp_rpc_origin {\n    default "%s";\n}\n' "$origin" > /etc/nginx/conf.d/00-csp-rpc.conf; \
    cat /etc/nginx/conf.d/00-csp-rpc.conf

# Địa chỉ công khai của web (PUBLIC_ORIGIN, cùng giá trị với backend). Chế độ HTTPS cần nó để chuyển
# cổng 8080 và www.<tên-miền> về đúng tên miền (deploy/nginx/https.conf). Chỉ nhận http(s)://tên-máy[:cổng],
# không có đường dẫn: không chèn được ký tự lạ vào cấu hình Nginx. Sai dạng thì dừng build.
ARG PUBLIC_ORIGIN=http://localhost:8080
RUN set -eu; \
    origin="$(printf '%s' "$PUBLIC_ORIGIN" | tr 'A-Z' 'a-z' | sed -nE 's#^(https?://[a-z0-9.-]+(:[0-9]{1,5})?)/?$#\1#p')"; \
    if [ -z "$origin" ]; then echo "PUBLIC_ORIGIN phải có dạng http(s)://tên-máy[:cổng]" >&2; exit 1; fi; \
    host="${origin#*://}"; host="${host%%:*}"; \
    printf 'map $host $public_origin {\n    default "%s";\n}\nmap $host $is_public_host {\n    default 0;\n    "%s" 1;\n}\n' "$origin" "$host" > /etc/nginx/conf.d/00-public-origin.conf; \
    cat /etc/nginx/conf.d/00-public-origin.conf

COPY --from=build /app/dist /usr/share/nginx/html
