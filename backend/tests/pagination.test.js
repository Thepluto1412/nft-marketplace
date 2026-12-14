'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { createSession } = require('../src/auth/sessions');
const { COLLECTIONS } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const ADMIN_ADDR = '0x4444444444444444444444444444444444444444';

describe('Phân trang API (alerts, kyc, shop/orders, support/tickets, admin/shop-orders)', () => {
  let t;
  let server;
  let baseUrl;
  let userId;
  let userCookie;
  let adminCookie;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });

    const nowDate = new Date();
    const consent = { terms: 1, privacy: 1, at: nowDate };
    const ins = await t.db.collection(COLLECTIONS.users).insertMany([
      {
        kind: 'password',
        username: 'user_paging',
        passwordHash: 'scrypt$32768$8$1$00$00',
        createdAt: nowDate,
        lastLoginAt: nowDate,
        consent,
      },
      {
        kind: 'wallet',
        address: ADMIN_ADDR,
        createdAt: nowDate,
        lastLoginAt: nowDate,
        consent,
      },
    ]);
    userId = ins.insertedIds[0];
    userCookie = `atelier_sid=${await createSession(t.db, userId, 'password')}`;
    adminCookie = `atelier_sid=${await createSession(t.db, ins.insertedIds[1], 'wallet')}`;

    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'pagination-test-secret-with-at-least-32-chars-01',
        captchaDifficulty: 8,
        mode: 'IDS',
      },
      rateLimits: {
        general: { limit: 10_000, windowMs: 60_000 },
        write: { limit: 1000, windowMs: 60_000 },
      },
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. GET /api/admin/security/alerts phân trang đúng, giữ since, trang vượt trả [], limit > 200 trả 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const baseMs = Date.now() - 120_000;
    const docs = Array.from({ length: 7 }, (_, i) => ({
      ts: new Date(baseMs + i * 1000),
      ip: '198.51.100.1',
      type: 'WAF_SQLI',
      sid: `PG-ALERT-${i}`,
      message: `Cảnh báo ${i}`,
      evidence: {},
      mode: 'IDS',
      action: 'logged',
    }));
    await t.db.collection(COLLECTIONS.alerts).insertMany(docs);

    const p1 = await (
      await fetch(`${baseUrl}/api/admin/security/alerts?page=1&limit=3`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(p1.page, 1);
    assert.equal(p1.limit, 3);
    assert.equal(p1.total, 7);
    assert.equal(p1.totalPages, 3);
    assert.equal(p1.items.length, 3);
    assert.equal(p1.alerts.length, 3);

    const p3 = await (
      await fetch(`${baseUrl}/api/admin/security/alerts?page=3&limit=3`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(p3.items.length, 1);

    const oob = await (
      await fetch(`${baseUrl}/api/admin/security/alerts?page=9&limit=3`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.deepEqual(oob.items, []);
    assert.deepEqual(oob.alerts, []);

    const withSince = await (
      await fetch(
        `${baseUrl}/api/admin/security/alerts?since=${encodeURIComponent(new Date(baseMs + 5000).toISOString())}&page=1&limit=10`,
        { headers: { Cookie: adminCookie } },
      )
    ).json();
    assert.equal(withSince.total, 2);
    assert.equal(withSince.items.length, 2);

    const badLimit = await fetch(`${baseUrl}/api/admin/security/alerts?limit=201`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(badLimit.status, 400);
  });

  it('2. GET /api/admin/kyc phân trang đúng, giữ bộ lọc status, trang vượt trả [], limit > 50 trả 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const nowDate = new Date();
    const consent = { terms: 1, privacy: 1, at: nowDate };
    const kycUsers = Array.from({ length: 5 }, (_, i) => ({
      kind: 'wallet',
      address: `0x000000000000000000000000000000000000010${i}`,
      createdAt: nowDate,
      lastLoginAt: nowDate,
      consent,
      kyc: {
        status: i < 4 ? 'approved' : 'pending',
        submittedAt: new Date(nowDate.getTime() + i * 1000),
        reviewedAt: i < 4 ? new Date(nowDate.getTime() + i * 1000) : undefined,
        reviewedBy: i < 4 ? ADMIN_ADDR : undefined,
      },
    }));
    await t.db.collection(COLLECTIONS.users).insertMany(kycUsers);

    const p1 = await (
      await fetch(`${baseUrl}/api/admin/kyc?status=approved&page=1&limit=2`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(p1.page, 1);
    assert.equal(p1.limit, 2);
    assert.equal(p1.total, 4);
    assert.equal(p1.totalPages, 2);
    assert.equal(p1.items.length, 2);

    const oob = await (
      await fetch(`${baseUrl}/api/admin/kyc?status=approved&page=5&limit=2`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.deepEqual(oob.items, []);

    const badLimit = await fetch(`${baseUrl}/api/admin/kyc?status=approved&limit=51`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(badLimit.status, 400);
  });

  it('3. GET /api/shop/orders và /api/admin/shop-orders phân trang đúng, trang vượt trả [], limit > 50 trả 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const baseMs = Date.now() - 60_000;
    const orders = Array.from({ length: 13 }, (_, i) => ({
      _id: `ATS202612140100${String(i).padStart(2, '0')}AABBCCDD`,
      userId,
      itemId: 'vnd-vinh-da-voi',
      itemName: 'Vịnh đá vôi — Ấn bản số',
      art: { kind: 'motif', motifId: 'vinh', seed: 1201 },
      provider: 'bank_transfer',
      amountVnd: 25_000,
      status: i < 5 ? 'completed' : 'pending',
      createdAt: new Date(baseMs + i * 1000),
      updatedAt: new Date(baseMs + i * 1000),
      expiresAt: new Date(baseMs + 900_000),
    }));
    await t.db.collection(COLLECTIONS.vndOrders).insertMany(orders);

    // Mặc định limit=10
    const p1 = await (
      await fetch(`${baseUrl}/api/shop/orders`, { headers: { Cookie: userCookie } })
    ).json();
    assert.equal(p1.page, 1);
    assert.equal(p1.limit, 10);
    assert.equal(p1.total, 13);
    assert.equal(p1.totalPages, 2);
    assert.equal(p1.items.length, 10);
    assert.equal(p1.counts.completed, 5);
    assert.equal(p1.counts.pending, 8);

    const p2 = await (
      await fetch(`${baseUrl}/api/shop/orders?page=2&limit=10`, { headers: { Cookie: userCookie } })
    ).json();
    assert.equal(p2.items.length, 3);

    const oob = await (
      await fetch(`${baseUrl}/api/shop/orders?page=5&limit=10`, { headers: { Cookie: userCookie } })
    ).json();
    assert.deepEqual(oob.items, []);

    const badLimit = await fetch(`${baseUrl}/api/shop/orders?limit=51`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(badLimit.status, 400);

    // Admin shop-orders out-of-range và limit > 50
    const adminOob = await (
      await fetch(`${baseUrl}/api/admin/shop-orders?page=99&limit=20`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.deepEqual(adminOob.items, []);

    const adminBadLimit = await fetch(`${baseUrl}/api/admin/shop-orders?limit=51`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminBadLimit.status, 400);
  });

  it('4. GET /api/support/tickets phân trang đúng, mặc định 10/trang, trang vượt trả [], limit > 50 trả 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const baseMs = Date.now() - 60_000;
    const tickets = Array.from({ length: 12 }, (_, i) => ({
      userId,
      category: 'other',
      subject: `Yêu cầu hỗ trợ số ${i + 1}`,
      status: 'closed',
      createdAt: new Date(baseMs + i * 1000),
      updatedAt: new Date(baseMs + i * 1000),
      messages: [{ from: 'user', body: 'Nội dung kiểm thử phân trang yêu cầu hỗ trợ', at: new Date(baseMs + i * 1000) }],
    }));
    await t.db.collection(COLLECTIONS.tickets).insertMany(tickets);

    const p1 = await (
      await fetch(`${baseUrl}/api/support/tickets`, { headers: { Cookie: userCookie } })
    ).json();
    assert.equal(p1.page, 1);
    assert.equal(p1.limit, 10);
    assert.equal(p1.total, 12);
    assert.equal(p1.totalPages, 2);
    assert.equal(p1.items.length, 10);

    const p2 = await (
      await fetch(`${baseUrl}/api/support/tickets?page=2&limit=10`, {
        headers: { Cookie: userCookie },
      })
    ).json();
    assert.equal(p2.items.length, 2);

    const oob = await (
      await fetch(`${baseUrl}/api/support/tickets?page=10&limit=10`, {
        headers: { Cookie: userCookie },
      })
    ).json();
    assert.deepEqual(oob.items, []);

    const badLimit = await fetch(`${baseUrl}/api/support/tickets?limit=51`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(badLimit.status, 400);
  });
});
