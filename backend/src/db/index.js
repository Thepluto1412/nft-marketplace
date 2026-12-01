'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Mở kết nối SQLite, khởi tạo lược đồ và ghi chế độ bảo vệ mặc định nếu chưa có.
 */
function openDb({ dbPath, mode = 'IDS' }) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);

  // Chỉ chèn mode ban đầu nếu chưa tồn tại để không ghi đè cấu hình đã đổi khi chạy
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('mode', ?)").run(mode);

  return db;
}

/**
 * Thực thi hàm fn trong một transaction SQLite (thay cho .transaction() không có ở node:sqlite).
 */
function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Bỏ qua lỗi rollback để giữ nguyên lỗi gốc
    }
    throw err;
  }
}

module.exports = { openDb, transaction };
