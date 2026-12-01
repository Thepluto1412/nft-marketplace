'use strict';

// Kết nối MongoDB và tạo index. Mô tả từng collection nằm trong collections.js.

const { MongoClient } = require('mongodb');
const { COLLECTIONS, ensureIndexes } = require('./collections');

/**
 * Mở kết nối, tạo index (lệnh createIndexes chạy lại nhiều lần không sao),
 * và ghi chế độ bảo vệ ban đầu nếu chưa có.
 * Trả về { client, db }; nhớ gọi client.close() khi tắt.
 */
async function connectDb({ url, dbName, mode = 'IDS', serverSelectionTimeoutMS = 5000 }) {
  const client = new MongoClient(url, { serverSelectionTimeoutMS });
  await client.connect();
  const db = client.db(dbName);
  await ensureIndexes(db);

  // $setOnInsert: chỉ ghi khi chưa có, để không ghi đè chế độ quản trị đã đổi lúc chạy.
  await db.collection(COLLECTIONS.settings).updateOne(
    { _id: 'mode' },
    { $setOnInsert: { value: mode } },
    { upsert: true },
  );
  return { client, db };
}

// Mã lỗi 11000 = trùng khóa của unique index.
const isDuplicateKey = (err) => err && (err.code === 11000 || err.code === 11001);

module.exports = { connectDb, isDuplicateKey, COLLECTIONS };
