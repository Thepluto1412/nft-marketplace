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

const db = openDb({ dbPath: config.dbPath, mode: config.mode });
const app = createApp({ db, config });

const server = app.listen(config.port, () => {
  console.log(`Backend chạy tại http://localhost:${config.port}`);
});

let shuttingDown = false;

// Đóng HTTP server và kết nối CSDL an toàn khi nhận tín hiệu dừng
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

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
