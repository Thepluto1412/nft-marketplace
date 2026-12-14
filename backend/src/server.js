'use strict';

// Đặt trước mọi kết nối ra ngoài (RPC, email, Telegram). Lý do: xem src/net/outbound.js.
require('./net/outbound').configureOutboundNetwork();

let config;
try {
  config = require('./config');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { connectDb } = require('./db');
const { createApp } = require('./app');
const { createProvider } = require('./chain/provider');
const { createIndexer } = require('./indexer/indexer');
const { createLiveHub } = require('./live/hub');
const { createOgRenderer } = require('./og/renderer');

async function main() {
  let client;
  let db;
  try {
    ({ client, db } = await connectDb({ url: config.mongoUrl, dbName: config.mongoDb, mode: config.mode }));
  } catch (err) {
    // Không in chuỗi kết nối: có thể chứa mật khẩu.
    console.error(`Không kết nối được MongoDB (${err.message}). Kiểm tra dịch vụ MongoDB và MONGO_URL.`);
    process.exit(1);
  }

  // Indexer chạy nền trong cùng tiến trình: API đọc từ CSDL, indexer ghi vào CSDL.
  const provider = createProvider(config);
  const liveHub = createLiveHub({ db, config });
  const ogRenderer = createOgRenderer();
  const indexer = createIndexer({
    db,
    provider,
    config,
    confirmations: config.confirmations,
    onCommit: liveHub.notify,
  });
  const app = createApp({ db, config, getIndexerStatus: indexer.getStatus, liveHub, ogRenderer });

  const server = app.listen(config.port, () => {
    console.log(`Backend chạy tại http://localhost:${config.port} (MongoDB: ${config.mongoDb})`);
    if (config.indexerEnabled) {
      console.log(`Indexer đồng bộ mỗi ${config.indexerIntervalMs / 1000} giây`);
      indexer.start(config.indexerIntervalMs);
    } else {
      console.log('Indexer chạy nền đang tắt (INDEXER_ENABLED=false); đồng bộ bằng npm run sync');
    }
  });

  let shuttingDown = false;

  // Dừng indexer (chờ vòng đang chạy xong), đóng HTTP server rồi mới đóng MongoDB.
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    await indexer.stop();
    liveHub.closeAll();
    await ogRenderer.close();
    provider.destroy();
    server.close(async (err) => {
      if (err) console.error('Lỗi khi đóng server:', err.message);
      try {
        await client.close();
      } catch (dbErr) {
        console.error('Lỗi khi đóng MongoDB:', dbErr.message);
      }
      process.exit(err ? 1 : 0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
