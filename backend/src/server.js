'use strict';

let config;
try {
  config = require('./config');
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { openDb } = require('./db');
const { createApp } = require('./app');
const { createProvider } = require('./chain/provider');
const { createIndexer } = require('./indexer/indexer');

const db = openDb({ dbPath: config.dbPath, mode: config.mode });

// Indexer chạy nền trong cùng tiến trình: API đọc từ CSDL, indexer ghi vào CSDL.
const provider = createProvider(config);
const indexer = createIndexer({ db, provider, config, confirmations: config.confirmations });

const app = createApp({ db, config, getIndexerStatus: indexer.getStatus });

const server = app.listen(config.port, () => {
  console.log(`Backend chạy tại http://localhost:${config.port}`);
  if (config.indexerEnabled) {
    console.log(`Indexer đồng bộ mỗi ${config.indexerIntervalMs / 1000} giây`);
    indexer.start(config.indexerIntervalMs);
  } else {
    console.log('Indexer chạy nền đang tắt (INDEXER_ENABLED=false); đồng bộ bằng npm run sync');
  }
});

let shuttingDown = false;

// Đóng indexer, HTTP server và kết nối CSDL an toàn khi nhận tín hiệu dừng
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  indexer.stop();
  provider.destroy();

  server.close((err) => {
    if (err) {
      console.error('Lỗi khi đóng server:', err.message);
    }
    try {
      db.close();
    } catch (dbErr) {
      console.error('Lỗi khi đóng CSDL:', dbErr.message);
    }
    process.exit(err ? 1 : 0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
