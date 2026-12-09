'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { ensureIndexes } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

describe('API /api/health và CSDL', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    const config = { chainId: 11155111, trustProxy: false };
    const app = createApp({ db: t.db, config });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('GET /api/health trả 200 và thông tin trạng thái hợp lệ', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.mode, 'IDS');
    assert.equal(body.lastSyncedBlock, null);
    assert.equal(body.chainId, 11155111);
  });

  it('GET /api/khong-ton-tai trả 404 với mã lỗi NOT_FOUND', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/khong-ton-tai`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'NOT_FOUND');
  });

  it('JSON hỏng trả 400, body quá lớn trả 413, không trả 500', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const bad = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: '{"a":',
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'BAD_REQUEST');

    const big = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({ x: 'a'.repeat(20 * 1024) }),
    });
    assert.equal(big.status, 413);
    assert.equal((await big.json()).error.code, 'PAYLOAD_TOO_LARGE');
  });

  it('tạo index lần thứ hai không lỗi, có đủ unique index chống trùng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    await assert.doesNotReject(ensureIndexes(t.db));
    const names = (await t.db.collection('events').indexes()).map((i) => i.name);
    assert.ok(names.includes('uniq_tx_log'));
    const ttl = (await t.db.collection('blocked_ips').indexes()).find((i) => i.name === 'ttl_expires');
    assert.equal(ttl.expireAfterSeconds, 0);
  });
});
