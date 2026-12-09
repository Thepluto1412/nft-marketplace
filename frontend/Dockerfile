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

COPY --from=build /app/dist /usr/share/nginx/html
