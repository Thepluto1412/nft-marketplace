'use strict';

// Mỗi bộ kiểm thử dùng một database riêng, tên ngẫu nhiên, xóa sau khi chạy.
// Không đụng tới database thật (nft_marketplace). Máy không có MongoDB thì bỏ qua kiểm thử.

const crypto = require('node:crypto');
const { connectDb } = require('../../src/db');

const TEST_URL = process.env.TEST_MONGO_URL || 'mongodb://127.0.0.1:27017';

async function openTestDb() {
  const dbName = `nft_test_${crypto.randomBytes(4).toString('hex')}`;
  try {
    const { client, db } = await connectDb({ url: TEST_URL, dbName, mode: 'IDS', serverSelectionTimeoutMS: 2000 });
    return {
      client,
      db,
      async drop() {
        await db.dropDatabase();
        await client.close();
      },
    };
  } catch (err) {
    return { unavailable: `Không kết nối được MongoDB kiểm thử (${err.message}); đặt TEST_MONGO_URL hoặc bật MongoDB` };
  }
}

module.exports = { openTestDb };
