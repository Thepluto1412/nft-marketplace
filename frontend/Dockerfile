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
COPY --from=build /app/dist /usr/share/nginx/html
