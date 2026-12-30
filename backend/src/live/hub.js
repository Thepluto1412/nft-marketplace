'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery } = require('../api/validate');
const { toActivityEvent } = require('../api/format');
const { findActivitySince, getLatestEventPos, getSyncedToBlock } = require('../api/queries');

const LAST_EVENT_ID_RE = /^\d{1,16}$/;

/**
 * Tạo trung tâm phát sự kiện trực tiếp (SSE) cho frontend và kết nối với indexer.
 */
function createLiveHub({
  db,
  config,
  logger = console,
  maxClients = 200,
  maxPerIp = 3,
  heartbeatMs = 25000,
  staleProbeMs = 1000,
  maxBufferBytes = 262144,
}) {
  const clients = new Set();
  const ipCounts = new Map();
  // Các yêu cầu đang chờ một IP trả lại chỗ, xem probeStaleStreams()
  const slotWaiters = new Map();

  let lastPos = 0;
  let lastMarket = null;
  let busy = false;
  let pending = false;
  let initPromise = null;

  function ensureInit() {
    if (!initPromise) {
      initPromise = (async () => {
        const [latestPos, marketDoc] = await Promise.all([
          getLatestEventPos(db, config),
          db.collection(COLLECTIONS.chainState).findOne(
            { _id: 'market' },
            { projection: { _id: 0, feeBps: 1, paused: 1 } },
          ),
        ]);
        lastPos = latestPos;
        lastMarket = marketDoc
          ? { feeBps: marketDoc.feeBps ?? null, paused: marketDoc.paused ?? null }
          : null;
      })().catch((err) => {
        // Xóa promise lỗi để lần gọi sau có thể thử khởi tạo lại
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  function frameOf(event, data, id) {
    return (
      (id !== undefined ? `id: ${id}\n` : '') +
      `event: ${event}\n` +
      `data: ${JSON.stringify(data)}\n\n`
    );
  }

  function removeClient(client) {
    if (client.removed) return;
    client.removed = true;
    if (client.timer) {
      clearInterval(client.timer);
      client.timer = null;
    }
    clients.delete(client);
    const count = ipCounts.get(client.ip) || 0;
    if (count <= 1) {
      ipCounts.delete(client.ip);
    } else {
      ipCounts.set(client.ip, count - 1);
    }
    const waiters = slotWaiters.get(client.ip);
    if (waiters) {
      for (const wake of [...waiters]) wake();
    }
  }

  /**
   * Gọi khi một IP đã đủ maxPerIp luồng: ping ngay các luồng của IP đó rồi chờ tối đa staleProbeMs.
   * Khi trình duyệt dùng HTTP/3 tới Cloudflare (Chrome mặc định), tab đóng thì Cloudflare chỉ đóng
   * kết nối tới máy chủ lúc có dữ liệu gửi xuống, nên luồng "ma" đó vẫn được tính tới nhịp ping kế
   * tiếp. Ping sớm làm luồng ma đóng ngay và trả chỗ. Hàm xong khi có một chỗ được trả,
   * khi hết thời gian chờ, hoặc khi chính yêu cầu đang chờ bị đóng.
   */
  function probeStaleStreams(req, ip) {
    return new Promise((resolve) => {
      let waiters = slotWaiters.get(ip);
      if (!waiters) {
        waiters = new Set();
        slotWaiters.set(ip, waiters);
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        req.off('close', finish);
        waiters.delete(finish);
        if (waiters.size === 0 && slotWaiters.get(ip) === waiters) {
          slotWaiters.delete(ip);
        }
        resolve();
      };
      const timer = setTimeout(finish, staleProbeMs);
      timer.unref();
      waiters.add(finish);
      req.once('close', finish);

      for (const client of [...clients]) {
        if (client.ip === ip && !client.removed) {
          client.res.write(': ping\n\n');
        }
      }
    });
  }

  function sendTo(client, item) {
    if (client.removed) return;
    if (client.queue !== null) {
      client.queue.push(item);
      return;
    }
    if (item.id !== undefined && item.id <= client.lastId) {
      return;
    }
    if (client.res.writableLength > maxBufferBytes) {
      removeClient(client);
      client.res.end();
      return;
    }
    client.res.write(frameOf(item.event, item.data, item.id));
    if (item.id !== undefined) {
      client.lastId = item.id;
    }
  }

  function broadcast(item) {
    for (const client of [...clients]) {
      sendTo(client, item);
    }
  }

  async function notify() {
    if (busy) {
      pending = true;
      return;
    }
    busy = true;
    try {
      await ensureInit();
      let docs;
      do {
        pending = false;
        docs = await findActivitySince(db, config, lastPos, 200);
        for (const doc of docs) {
          const ev = toActivityEvent(doc);
          if (ev !== null) {
            broadcast({ event: 'activity', data: ev, id: doc.pos });
          }
          lastPos = doc.pos;
        }

        const chainDoc = await db.collection(COLLECTIONS.chainState).findOne(
          { _id: 'market' },
          { projection: { _id: 0, feeBps: 1, paused: 1 } },
        );
        if (chainDoc) {
          const feeBps = chainDoc.feeBps ?? null;
          const paused = chainDoc.paused ?? null;
          if (!lastMarket || lastMarket.feeBps !== feeBps || lastMarket.paused !== paused) {
            lastMarket = { feeBps, paused };
            broadcast({ event: 'market', data: { feeBps, paused } });
          }
        }
      } while (pending || docs.length === 200);
    } catch (err) {
      logger.error('[live] ' + err.message);
    } finally {
      busy = false;
    }
  }

  const router = express.Router();

  router.get('/', async (req, res) => {
    parseQuery(req.query, {});

    if ((config.disabledFeatures ?? []).includes('liveEvents')) {
      throw new ApiError(404, 'FEATURE_DISABLED', 'Tính năng này đang tắt');
    }

    await ensureInit();

    const ip = req.ip || 'unknown';
    if (clients.size < maxClients && (ipCounts.get(ip) || 0) >= maxPerIp) {
      await probeStaleStreams(req, ip);
    }
    // Yêu cầu đã bị đóng trong lúc chờ: không đăng ký, nếu không chỗ này sẽ bị giữ mãi
    if (req.destroyed) return;
    if (clients.size >= maxClients || (ipCounts.get(ip) || 0) >= maxPerIp) {
      throw new ApiError(
        429,
        'TOO_MANY_STREAMS',
        'Bạn đang mở quá nhiều kết nối trực tiếp. Hãy đóng bớt tab rồi thử lại.',
      );
    }

    // Đăng ký client đồng bộ ngay sau khi kiểm tra giới hạn để tránh vượt ngưỡng khi nhiều kết nối tới cùng lúc
    const rawLastId = req.get('last-event-id');
    let replayFrom = null;
    if (typeof rawLastId === 'string') {
      const trimmed = rawLastId.trim();
      if (LAST_EVENT_ID_RE.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isSafeInteger(parsed)) {
          replayFrom = parsed;
        }
      }
    }

    const client = {
      res,
      ip,
      lastId: replayFrom ?? 0,
      queue: [],
      timer: null,
      removed: false,
    };
    clients.add(client);
    ipCounts.set(ip, (ipCounts.get(ip) || 0) + 1);
    req.on('close', () => removeClient(client));

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write('retry: 10000\n\n');

    client.timer = setInterval(() => {
      if (!client.removed) {
        res.write(': ping\n\n');
      }
    }, heartbeatMs);

    try {
      if (replayFrom !== null) {
        const replayDocs = await findActivitySince(db, config, replayFrom, 100);
        if (client.removed) return;
        for (const doc of replayDocs) {
          const ev = toActivityEvent(doc);
          if (ev !== null && doc.pos > client.lastId) {
            res.write(frameOf('activity', ev, doc.pos));
            client.lastId = doc.pos;
          }
        }
      }

      const syncedToBlock = await getSyncedToBlock(db);
      if (client.removed) return;
      res.write(frameOf('ready', { syncedToBlock }));

      const queued = client.queue;
      client.queue = null;
      for (const item of queued) {
        sendTo(client, item);
      }
    } catch (err) {
      logger.error('[live] ' + err.message);
      removeClient(client);
      res.end();
    }
  });

  function closeAll() {
    for (const client of [...clients]) {
      removeClient(client);
      client.res.end();
    }
    clients.clear();
    ipCounts.clear();
  }

  function clientCount() {
    return clients.size;
  }

  return { router, notify, closeAll, clientCount };
}

module.exports = { createLiveHub };
