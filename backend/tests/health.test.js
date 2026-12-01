'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

describe('API /api/health và lược đồ CSDL', () => {
  let db;
  let server;
  let baseUrl;

  before(async () => {
    db = openDb({ dbPath: ':memory:', mode: 'IDS' });
    const config = { chainId: 11155111, trustProxy: false };
    const app = createApp({ db, config });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (db) {
      db.close();
    }
  });

  it('GET /api/health trả 200 và thông tin trạng thái hợp lệ', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.mode, 'IDS');
    assert.equal(body.lastSyncedBlock, null);
    assert.equal(body.chainId, 11155111);
  });

  it('GET /api/khong-ton-tai trả 404 với mã lỗi NOT_FOUND', async () => {
    const res = await fetch(`${baseUrl}/api/khong-ton-tai`);
    assert.equal(res.status, 404);

    const body = await res.json();
    assert.equal(body.error.code, 'NOT_FOUND');
  });

  it('JSON hỏng trả 400, body quá lớn trả 413, không trả 500', async () => {
    const bad = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":',
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'BAD_REQUEST');

    const big = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x: 'a'.repeat(20 * 1024) }),
    });
    assert.equal(big.status, 413);
    assert.equal((await big.json()).error.code, 'PAYLOAD_TOO_LARGE');
  });

  it('chạy schema.sql lần thứ hai trên cùng CSDL không ném lỗi', () => {
    const schemaPath = path.join(__dirname, '..', 'src', 'db', 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    assert.doesNotThrow(() => {
      db.exec(schemaSql);
    });
  });
});
