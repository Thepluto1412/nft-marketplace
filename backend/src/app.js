'use strict';

const express = require('express');
const { COLLECTIONS } = require('./db');

/**
 * Khởi tạo ứng dụng Express (chưa gọi listen để tái sử dụng trong kiểm thử).
 */
function createApp({ db, config, getIndexerStatus = null }) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', async (req, res) => {
    const ix = getIndexerStatus ? getIndexerStatus() : null;
    let syncDoc;
    let modeDoc;
    try {
      [syncDoc, modeDoc] = await Promise.all([
        db.collection(COLLECTIONS.syncState).findOne({ _id: 'main' }, { projection: { lastBlock: 1 } }),
        db.collection(COLLECTIONS.settings).findOne({ _id: 'mode' }),
      ]);
    } catch {
      // Mất kết nối MongoDB: báo 503 để công cụ giám sát (hoặc Nginx) biết dịch vụ đang hỏng.
      return res.status(503).json({ status: 'degraded', error: { code: 'DB_UNAVAILABLE', message: 'Không kết nối được CSDL' } });
    }

    res.json({
      status: 'ok',
      chainId: config.chainId,
      lastSyncedBlock: syncDoc?.lastBlock ?? null,
      mode: modeDoc?.value ?? config.mode ?? null,
      // Trạng thái vòng đồng bộ (null khi app chạy không kèm indexer, ví dụ trong kiểm thử)
      indexer: ix && {
        running: ix.running,
        headBlock: ix.headBlock,
        lastSuccessAt: ix.lastSuccessAt,
        lastError: ix.lastError,
      },
      uptimeSec: Math.floor(process.uptime()),
      time: new Date().toISOString(),
    });
  });

  // Bắt mọi đường dẫn /api/... chưa được định nghĩa
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đường dẫn',
      },
    });
  });

  // Bộ xử lý lỗi tập trung: chỉ ghi stack ra log máy chủ, không gửi về client
  app.use((err, req, res, _next) => {
    // Lỗi do client (JSON hỏng → 400, body quá 10kb → 413): trả đúng mã 4xx,
    // không coi là lỗi máy chủ. Đây là dạng request mà các bài tấn công hay gửi.
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
      const code = err.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
      return res.status(err.status).json({
        error: { code, message: 'Yêu cầu không hợp lệ' },
      });
    }
    console.error(err.stack || err);
    res.status(500).json({
      error: {
        code: 'INTERNAL',
        message: 'Lỗi máy chủ',
      },
    });
  });

  return app;
}

module.exports = { createApp };
