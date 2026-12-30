'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');

const { createApp } = require('../src/app');
const { createLiveHub } = require('../src/live/hub');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

const NFT = '0x1111111111111111111111111111111111111111';
const MARKET = '0x3333333333333333333333333333333333333333';
const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const C = '0xcccccccccccccccccccccccccccccccccccccccc';

const posOf = (blockNumber, logIndex) => blockNumber * 1_000_000 + logIndex;
const tx = (n) => `0x${String(n).padStart(64, '0')}`;

/**
 * Mở kết nối SSE bằng fetch và tạo trình đọc tích lũy dữ liệu tới khi thỏa điều kiện.
 */
async function openSse(url, headers = {}) {
  const res = await fetch(url, { headers });
  const reader = res.body ? res.body.getReader() : null;
  const decoder = new TextDecoder();
  let buffer = '';

  async function readUntil(predicate, timeoutMs = 3000) {
    if (predicate(buffer)) return buffer;
    if (!reader) throw new Error('Phản hồi không có stream body');

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(1, deadline - Date.now());
      let timer;
      const result = await Promise.race([
        reader.read(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Hết thời gian chờ SSE (${timeoutMs}ms): ${buffer}`)), remaining);
        }),
      ]).finally(() => clearTimeout(timer));

      if (result.done) {
        if (predicate(buffer)) return buffer;
        throw new Error(`Stream đóng sớm trước khi thỏa điều kiện: ${buffer}`);
      }
      buffer += decoder.decode(result.value, { stream: true });
      if (predicate(buffer)) return buffer;
    }
    throw new Error(`Hết thời gian chờ SSE (${timeoutMs}ms): ${buffer}`);
  }

  async function waitForEnd(timeoutMs = 2000) {
    if (!reader) return true;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(1, deadline - Date.now());
      let timer;
      const result = await Promise.race([
        reader.read(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Stream không kết thúc đúng hạn')), remaining);
        }),
      ]).finally(() => clearTimeout(timer));
      if (result.done) return true;
      buffer += decoder.decode(result.value, { stream: true });
    }
    throw new Error('Stream không kết thúc đúng hạn');
  }

  async function close() {
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // Bỏ qua nếu stream đã đóng
      }
    }
  }

  return { res, reader, getBuffer: () => buffer, readUntil, waitForEnd, close };
}

function parseSseFrames(raw) {
  const frames = [];
  const blocks = raw.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    if (!block.trim()) continue;
    const lines = block.split(/\r?\n/);
    let id;
    let event;
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith(':') || line.startsWith('retry:')) continue;
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (event || dataLines.length > 0) {
      frames.push({
        id,
        event,
        data: dataLines.length > 0 ? JSON.parse(dataLines.join('\n')) : null,
      });
    }
  }
  return frames;
}

/**
 * Proxy TCP mô phỏng Cloudflare khi trình duyệt dùng HTTP/3: phía trình duyệt đóng thì proxy vẫn
 * giữ kết nối tới máy chủ, chỉ đóng khi máy chủ gửi thêm dữ liệu xuống.
 */
async function startGhostProxy(targetPort) {
  const sockets = new Set();
  const proxy = net.createServer((down) => {
    const up = net.connect(targetPort, '127.0.0.1');
    sockets.add(down);
    sockets.add(up);
    let downGone = false;
    down.on('data', (chunk) => up.write(chunk));
    down.on('close', () => {
      downGone = true;
    });
    up.on('data', (chunk) => {
      if (downGone) {
        up.destroy();
      } else {
        down.write(chunk);
      }
    });
    up.on('close', () => down.destroy());
    down.on('error', () => {});
    up.on('error', () => {});
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  return {
    port: proxy.address().port,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        proxy.close(resolve);
      }),
  };
}

/**
 * Mở luồng bằng socket HTTP/1.1 thô và chờ tới event: ready; trả về socket để test tự đóng.
 */
function openRawSse(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    let buffer = '';
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error(`Hết thời gian chờ luồng qua proxy: ${buffer}`));
    }, 3000);
    sock.setEncoding('utf8');
    sock.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.includes('event: ready')) {
        clearTimeout(timer);
        resolve(sock);
      }
    });
    sock.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    sock.write('GET /api/stream HTTP/1.1\r\nHost: 127.0.0.1\r\nAccept: text/event-stream\r\n\r\n');
  });
}

describe('Luồng sự kiện trực tiếp GET /api/stream (SSE)', () => {
  let t;
  let hub;
  let server;
  let baseUrl;
  let config;
  const silent = { log() {}, warn() {}, error() {} };

  let firstEventPos;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);
    await t.db.collection(COLLECTIONS.syncState).insertOne({
      _id: 'main',
      lastBlock: 100,
    });
    await t.db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      feeBps: 1000,
      paused: false,
      owner: A,
      accumulatedFeesWei: '0',
    });

    config = {
      chainId: 11155111,
      trustProxy: false,
      myNftAddress: NFT,
      marketAddress: MARKET,
    };

    hub = createLiveHub({
      db: t.db,
      config,
      logger: silent,
      heartbeatMs: 200,
      maxPerIp: 2,
      staleProbeMs: 300,
    });
    const app = createApp({
      db: t.db,
      config,
      liveHub: hub,
      rateLimits: { stream: { limit: 100, windowMs: 60_000 } },
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (hub) hub.closeAll();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Kết nối trả header SSE đúng và nhận event: ready với syncedToBlock', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      assert.equal(stream.res.status, 200);
      assert.ok((stream.res.headers.get('content-type') || '').startsWith('text/event-stream'));
      assert.ok((stream.res.headers.get('cache-control') || '').includes('no-cache'));
      assert.equal(stream.res.headers.get('x-accel-buffering'), 'no');

      const raw = await stream.readUntil((buf) => buf.includes('event: ready') && buf.includes('\n\n'));
      const frames = parseSseFrames(raw);
      const ready = frames.find((f) => f.event === 'ready');
      assert.ok(ready);
      assert.equal(ready.id, undefined);
      assert.deepEqual(ready.data, { syncedToBlock: 100 });
    } finally {
      await stream.close();
    }
  });

  it('2. Chèn ItemListed mới rồi notify() → nhận event: activity có id và priceWei chuỗi', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));

      firstEventPos = posOf(101, 0);
      await t.db.collection(COLLECTIONS.events).insertOne({
        blockNumber: 101,
        blockTime: new Date(1_700_000_101 * 1000),
        txHash: tx(1),
        logIndex: 0,
        pos: firstEventPos,
        contract: MARKET,
        event: 'ItemListed',
        nft: NFT,
        tokenId: 1,
        from: A,
        to: null,
        priceWei: '500000000000000',
        priceGwei: 500_000,
        args: { seller: A, nft: NFT, tokenId: '1', price: '500000000000000' },
      });

      await hub.notify();

      const raw = await stream.readUntil((buf) => buf.includes(`id: ${firstEventPos}`));
      const frames = parseSseFrames(raw);
      const act = frames.find((f) => f.event === 'activity' && f.id === String(firstEventPos));
      assert.ok(act);
      assert.equal(act.data.type, 'list');
      assert.equal(typeof act.data.priceWei, 'string');
      assert.equal(act.data.priceWei, '500000000000000');
    } finally {
      await stream.close();
    }
  });

  it('3. Chèn Transfer và ItemSold cùng txHash rồi notify() → chỉ nhận một sale, không có transfer', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));

      const salePos = posOf(102, 2);
      await t.db.collection(COLLECTIONS.events).insertMany([
        {
          blockNumber: 102,
          blockTime: new Date(1_700_000_102 * 1000),
          txHash: tx(2),
          logIndex: 1,
          pos: posOf(102, 1),
          contract: NFT,
          event: 'Transfer',
          nft: NFT,
          tokenId: 1,
          from: A,
          to: C,
          priceWei: null,
          priceGwei: null,
          args: { from: A, to: C, tokenId: '1' },
        },
        {
          blockNumber: 102,
          blockTime: new Date(1_700_000_102 * 1000),
          txHash: tx(2),
          logIndex: 2,
          pos: salePos,
          contract: MARKET,
          event: 'ItemSold',
          nft: NFT,
          tokenId: 1,
          from: A,
          to: C,
          priceWei: '500000000000000',
          priceGwei: 500_000,
          args: { buyer: C, nft: NFT, tokenId: '1', seller: A, price: '500000000000000' },
        },
      ]);

      await hub.notify();

      const raw = await stream.readUntil((buf) => buf.includes(`id: ${salePos}`));
      const frames = parseSseFrames(raw).filter((f) => f.event === 'activity');
      assert.equal(frames.length, 1);
      assert.equal(frames[0].data.type, 'sale');
      assert.equal(frames[0].data.txHash, tx(2));
      assert.ok(!frames.some((f) => f.data.type === 'transfer'));
    } finally {
      await stream.close();
    }
  });

  it('4. Đổi feeBps trong chain_state rồi notify() → nhận event: market với feeBps mới', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));

      await t.db.collection(COLLECTIONS.chainState).updateOne(
        { _id: 'market' },
        { $set: { feeBps: 750 } },
      );
      await hub.notify();

      const raw = await stream.readUntil((buf) => buf.includes('event: market'));
      const frames = parseSseFrames(raw);
      const market = frames.find((f) => f.event === 'market');
      assert.ok(market);
      assert.deepEqual(market.data, { feeBps: 750, paused: false });
    } finally {
      await stream.close();
    }
  });

  it('5. Gọi notify() hai lần liên tiếp không await → mỗi sự kiện chỉ gửi một lần', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));

      const p5 = posOf(103, 0);
      await t.db.collection(COLLECTIONS.events).insertOne({
        blockNumber: 103,
        blockTime: new Date(1_700_000_103 * 1000),
        txHash: tx(3),
        logIndex: 0,
        pos: p5,
        contract: MARKET,
        event: 'ListingCancelled',
        nft: NFT,
        tokenId: 2,
        from: A,
        to: null,
        priceWei: null,
        priceGwei: null,
        args: { seller: A, nft: NFT, tokenId: '2' },
      });

      const p1 = hub.notify();
      const p2 = hub.notify();
      await Promise.all([p1, p2]);

      const raw = await stream.readUntil((buf) => buf.includes(`id: ${p5}`));
      // Chờ thêm một nhịp heartbeat để chắc chắn không có bản gửi trùng nối theo
      await stream.readUntil((buf) => buf.split(': ping').length >= 2);
      const matches = stream.getBuffer().match(new RegExp(`id: ${p5}`, 'g')) || [];
      assert.equal(matches.length, 1);
      assert.ok(raw.includes(`id: ${p5}`));
    } finally {
      await stream.close();
    }
  });

  it('6. Last-Event-ID phát lại các sự kiện có pos lớn hơn trước event: ready', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const stream = await openSse(`${baseUrl}/api/stream`, {
      'Last-Event-ID': String(firstEventPos),
    });
    try {
      const raw = await stream.readUntil((buf) => buf.includes('event: ready'));
      const frames = parseSseFrames(raw);
      const readyIdx = frames.findIndex((f) => f.event === 'ready');
      assert.ok(readyIdx >= 1);

      const replayed = frames.slice(0, readyIdx);
      assert.ok(replayed.every((f) => f.event === 'activity' && Number(f.id) > firstEventPos));
      assert.deepEqual(
        replayed.map((f) => Number(f.id)),
        [posOf(102, 2), posOf(103, 0)],
      );
    } finally {
      await stream.close();
    }
  });

  it('7. Sự kiện đã phát lại qua Last-Event-ID không bị gửi trùng khi gọi notify()', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const replayFrom = posOf(103, 0);
    const ev1Pos = posOf(104, 0);
    const ev2Pos = posOf(105, 0);

    await t.db.collection(COLLECTIONS.events).insertMany([
      {
        blockNumber: 104,
        blockTime: new Date(1_700_000_104 * 1000),
        txHash: tx(4),
        logIndex: 0,
        pos: ev1Pos,
        contract: MARKET,
        event: 'ItemListed',
        nft: NFT,
        tokenId: 3,
        from: A,
        to: null,
        priceWei: '700000000000000',
        priceGwei: 700_000,
        args: { seller: A, nft: NFT, tokenId: '3', price: '700000000000000' },
      },
      {
        blockNumber: 105,
        blockTime: new Date(1_700_000_105 * 1000),
        txHash: tx(5),
        logIndex: 0,
        pos: ev2Pos,
        contract: MARKET,
        event: 'ListingCancelled',
        nft: NFT,
        tokenId: 3,
        from: A,
        to: null,
        priceWei: null,
        priceGwei: null,
        args: { seller: A, nft: NFT, tokenId: '3' },
      },
    ]);

    const stream = await openSse(`${baseUrl}/api/stream`, {
      'Last-Event-ID': String(replayFrom),
    });
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));
      await hub.notify();
      await stream.readUntil((buf) => buf.includes(': ping'));

      const full = stream.getBuffer();
      assert.equal((full.match(new RegExp(`id: ${ev1Pos}\\b`, 'g')) || []).length, 1);
      assert.equal((full.match(new RegExp(`id: ${ev2Pos}\\b`, 'g')) || []).length, 1);
    } finally {
      await stream.close();
    }
  });

  it('8. Giới hạn maxPerIp = 2: luồng thứ 3 cùng IP trả 429 TOO_MANY_STREAMS', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const deadline = Date.now() + 2000;
    while (hub.clientCount() > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(hub.clientCount(), 0);

    const s1 = await openSse(`${baseUrl}/api/stream`);
    const s2 = await openSse(`${baseUrl}/api/stream`);
    try {
      await s1.readUntil((buf) => buf.includes('event: ready'));
      await s2.readUntil((buf) => buf.includes('event: ready'));

      const r3 = await fetch(`${baseUrl}/api/stream`);
      assert.equal(r3.status, 429);
      const body3 = await r3.json();
      assert.equal(body3.error.code, 'TOO_MANY_STREAMS');
    } finally {
      await s1.close();
      await s2.close();
    }
  });

  it('9. disabledFeatures có liveEvents → GET /api/stream trả 404 FEATURE_DISABLED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const disabledCfg = { ...config, disabledFeatures: ['liveEvents'] };
    const disabledHub = createLiveHub({ db: t.db, config: disabledCfg, logger: silent });
    const disabledApp = createApp({
      db: t.db,
      config: disabledCfg,
      liveHub: disabledHub,
      rateLimits: { stream: { limit: 100, windowMs: 60_000 } },
    });

    let srv;
    await new Promise((resolve) => {
      srv = disabledApp.listen(0, '127.0.0.1', resolve);
    });
    try {
      const res = await fetch(`http://127.0.0.1:${srv.address().port}/api/stream`);
      assert.equal(res.status, 404);
      const body = await res.json();
      assert.equal(body.error.code, 'FEATURE_DISABLED');
    } finally {
      disabledHub.closeAll();
      await new Promise((resolve) => srv.close(resolve));
    }
  });

  it('10. Trong vòng 1 giây nhận được dòng nhịp tim : ping', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const deadline = Date.now() + 2000;
    while (hub.clientCount() > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      const raw = await stream.readUntil((buf) => buf.includes(': ping'), 1000);
      assert.ok(raw.includes(': ping'));
    } finally {
      await stream.close();
    }
  });

  it('11. hub.closeAll() làm luồng đang mở kết thúc (done: true) và clientCount() === 0', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const deadline = Date.now() + 2000;
    while (hub.clientCount() > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const stream = await openSse(`${baseUrl}/api/stream`);
    try {
      await stream.readUntil((buf) => buf.includes('event: ready'));
      assert.equal(hub.clientCount(), 1);
      hub.closeAll();
      assert.equal(hub.clientCount(), 0);
      const ended = await stream.waitForEnd(1500);
      assert.equal(ended, true);
    } finally {
      await stream.close();
    }
  });

  it('12. Luồng "ma" của tab đã đóng được ping lộ ra và trả chỗ, yêu cầu mới không bị 429', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // Nhịp tim dài để chỉ lần thăm dò khi đủ giới hạn mới làm luồng ma lộ ra
    const ghostHub = createLiveHub({
      db: t.db,
      config,
      logger: silent,
      heartbeatMs: 60_000,
      maxPerIp: 2,
      staleProbeMs: 1000,
    });
    const ghostApp = createApp({
      db: t.db,
      config,
      liveHub: ghostHub,
      rateLimits: { stream: { limit: 100, windowMs: 60_000 } },
    });
    let srv;
    await new Promise((resolve) => {
      srv = ghostApp.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${srv.address().port}/api/stream`;
    const proxy = await startGhostProxy(srv.address().port);
    const live = await openSse(url);
    let third = null;
    try {
      await live.readUntil((buf) => buf.includes('event: ready'));
      const ghostSock = await openRawSse(proxy.port);
      ghostSock.destroy();
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(ghostHub.clientCount(), 2, 'luồng ma vẫn được tính khi chưa có dữ liệu gửi xuống');

      third = await openSse(url);
      assert.equal(third.res.status, 200);
      await third.readUntil((buf) => buf.includes('event: ready'));
      assert.equal(ghostHub.clientCount(), 2);

      // Hai luồng còn lại đều đang mở thật: thăm dò không trả được chỗ nào, vẫn 429
      const r4 = await fetch(url);
      assert.equal(r4.status, 429);
      const body4 = await r4.json();
      assert.equal(body4.error.code, 'TOO_MANY_STREAMS');
    } finally {
      await live.close();
      if (third) await third.close();
      ghostHub.closeAll();
      await proxy.close();
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
