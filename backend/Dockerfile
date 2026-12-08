# Image chạy backend (Express + indexer Sepolia) trong production.
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Cài thư viện trước để Docker tái sử dụng lớp cache khi chỉ sửa code
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Không chạy bằng root
USER node
EXPOSE 4000

CMD ["node", "src/server.js"]
