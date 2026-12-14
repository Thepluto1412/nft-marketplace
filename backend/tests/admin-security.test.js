'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { createSession } = require('../src/auth/sessions');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const ADMIN_ADDR = '0x1111111111111111111111111111111111111111';

async function startTestApp({ db }) {
  const app = createApp({
    db,
    config: {
      chainId: 11155111,
      trustProxy: false,
      myNftAddress: NFT,
      marketAddress: MARKET,
      publicOrigin: ORIGIN,
      captchaSecret: 'x'.repeat(40),
      captchaDifficulty: 8,
      mode: 'IDS',
    },
    rateLimits: {
      general: { limit: 10_000, windowMs: 60_000 },
      search: { limit: 10_000, windowMs: 60_000 },
    },
  });
  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

describe('API Giám sát & Điều khiển bảo mật (/api/admin/security)', () => {
  let t;
  let server;
  let baseUrl;
  let userCookie;
  let adminCookie;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });

    const now = new Date();
    const consent = { terms: 1, privacy: 1, at: now };
    const usersRes = await t.db.collection(COLLECTIONS.users).insertMany([
      {
        kind: 'password',
        username: 'bob',
        passwordHash: 'scrypt$32768$8$1$00$00',
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
      {
        kind: 'wallet',
        address: ADMIN_ADDR,
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
    ]);

    const [sUser, sAdmin] = await Promise.all([
      createSession(t.db, usersRes.insertedIds[0], 'password'),
      createSession(t.db, usersRes.insertedIds[1], 'wallet'),
    ]);
    userCookie = `atelier_sid=${sUser}`;
    adminCookie = `atelier_sid=${sAdmin}`;

    ({ server, baseUrl } = await startTestApp({ db: t.db }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Chưa đăng nhập → 401 UNAUTHENTICATED; người dùng thường → 403 FORBIDDEN', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const r1 = await fetch(`${baseUrl}/api/admin/security/summary`);
    assert.equal(r1.status, 401);
    assert.equal((await r1.json()).error.code, 'UNAUTHENTICATED');

    const r2 = await fetch(`${baseUrl}/api/admin/security/summary`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(r2.status, 403);
    assert.equal((await r2.json()).error.code, 'FORBIDDEN');
  });

  it('2. GET /alerts hỗ trợ lọc since; GET /summary đếm đúng byType', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const tOld = new Date(Date.now() - 3600_000);
    const tCutoff = new Date(Date.now() - 60_000);
    const tNew = new Date();

    await t.db.collection(COLLECTIONS.alerts).insertMany([
      {
        ts: tOld,
        ip: '10.0.0.1',
        type: 'WAF_SQLI',
        sid: 'WAF-SQLI-1',
        message: 'Cảnh báo cũ',
        evidence: {},
        mode: 'IDS',
        action: 'logged',
      },
      {
        ts: tNew,
        ip: '10.0.0.2',
        type: 'WAF_XSS',
        sid: 'WAF-XSS-1',
        message: 'Cảnh báo mới 1',
        evidence: {},
        mode: 'IPS',
        action: 'blocked',
      },
      {
        ts: tNew,
        ip: '10.0.0.2',
        type: 'WAF_XSS',
        sid: 'WAF-XSS-3',
        message: 'Cảnh báo mới 2',
        evidence: {},
        mode: 'IPS',
        action: 'blocked',
      },
    ]);

    const res = await fetch(
      `${baseUrl}/api/admin/security/alerts?since=${encodeURIComponent(tCutoff.toISOString())}`,
      { headers: { Cookie: adminCookie } },
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.alerts.length, 2);
    assert.ok(body.serverTime);
    assert.ok(body.alerts.every((a) => a.type === 'WAF_XSS'));

    const badSince = await fetch(`${baseUrl}/api/admin/security/alerts?since=khong-hop-le`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(badSince.status, 400);
    assert.equal((await badSince.json()).error.code, 'VALIDATION_ERROR');

    const sumRes = await fetch(`${baseUrl}/api/admin/security/summary`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(sumRes.status, 200);
    const sum = await sumRes.json();
    assert.equal(sum.mode, 'IDS');
    assert.equal(sum.total, 3);
    assert.equal(sum.blocked, 2);
    assert.deepEqual(sum.byType, { WAF_SQLI: 1, WAF_XSS: 2 });
    assert.equal(sum.topIps[0].ip, '10.0.0.2');
    assert.equal(sum.topIps[0].count, 2);
  });

  it('3. Chặn / liệt kê / bỏ chặn IP, kiểm tra IP sai và ghi nhật ký ADMIN_ACTION', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const badIpRes = await fetch(`${baseUrl}/api/admin/security/blocked-ips`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ ip: 'khong-phai-ip', minutes: 15 }),
    });
    assert.equal(badIpRes.status, 400);
    assert.equal((await badIpRes.json()).error.code, 'VALIDATION_ERROR');

    const blockRes = await fetch(`${baseUrl}/api/admin/security/blocked-ips`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ ip: '203.0.113.9', minutes: 30 }),
    });
    assert.equal(blockRes.status, 201);
    const blockBody = await blockRes.json();
    assert.equal(blockBody.item.ip, '203.0.113.9');
    assert.equal(blockBody.item.source, 'manual');

    const listRes = await fetch(`${baseUrl}/api/admin/security/blocked-ips`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.items.some((x) => x.ip === '203.0.113.9'));

    const delRes = await fetch(`${baseUrl}/api/admin/security/blocked-ips/203.0.113.9`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
    assert.deepEqual(await delRes.json(), { ok: true });

    const listAfter = await fetch(`${baseUrl}/api/admin/security/blocked-ips`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal((await listAfter.json()).items.some((x) => x.ip === '203.0.113.9'), false);

    const delAgain = await fetch(`${baseUrl}/api/admin/security/blocked-ips/203.0.113.9`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(delAgain.status, 404);
    assert.equal((await delAgain.json()).error.code, 'IP_NOT_BLOCKED');

    // Chờ nhẹ để audit.log (fire-and-forget) hoàn tất ghi CSDL
    await new Promise((resolve) => setTimeout(resolve, 50));
    const adminAlerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'ADMIN_ACTION' })
      .toArray();
    const sids = adminAlerts.map((a) => a.sid);
    assert.ok(sids.includes('ADM-security.block'));
    assert.ok(sids.includes('ADM-security.unblock'));
  });

  it('4. POST /mode đổi sang IPS có hiệu lực ngay và ghi ADM-security.mode', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const modeRes = await fetch(`${baseUrl}/api/admin/security/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ mode: 'IPS' }),
    });
    assert.equal(modeRes.status, 200);
    assert.deepEqual(await modeRes.json(), { mode: 'IPS' });

    const attackRes = await fetch(`${baseUrl}/api/nfts?q=${encodeURIComponent("' OR 1=1 --")}`);
    assert.equal(attackRes.status, 403);
    assert.equal((await attackRes.json()).error.code, 'WAF_BLOCKED');

    await new Promise((resolve) => setTimeout(resolve, 50));
    const modeAlert = await t.db
      .collection(COLLECTIONS.alerts)
      .findOne({ type: 'ADMIN_ACTION', sid: 'ADM-security.mode' });
    assert.ok(modeAlert);
    assert.equal(modeAlert.evidence.from, 'IDS');
    assert.equal(modeAlert.evidence.to, 'IPS');
  });

  it('5. Thao tác trên /api/admin ghi nhật ký ADM-nft.hide và ADM-nft.unhide', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    await t.db.collection(COLLECTIONS.nfts).insertOne({
      nft: NFT,
      tokenId: 7,
      owner: ADMIN_ADDR,
      ownerPos: 100_000_000,
      tokenUri: 'data:application/json;base64,dG9rZW43',
      name: 'Tác phẩm 7',
      description: 'Mô tả 7',
      mintedBlock: 100,
      mintedTx: '0x' + '1'.repeat(64),
    });

    const hideRes = await fetch(`${baseUrl}/api/admin/hidden`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ tokenId: 7, reason: 'Kiểm thử ghi nhật ký ẩn NFT' }),
    });
    assert.equal(hideRes.status, 201);

    const unhideRes = await fetch(`${baseUrl}/api/admin/hidden/7`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(unhideRes.status, 204);

    await new Promise((resolve) => setTimeout(resolve, 50));
    const hideAlert = await t.db
      .collection(COLLECTIONS.alerts)
      .findOne({ type: 'ADMIN_ACTION', sid: 'ADM-nft.hide' });
    const unhideAlert = await t.db
      .collection(COLLECTIONS.alerts)
      .findOne({ type: 'ADMIN_ACTION', sid: 'ADM-nft.unhide' });
    assert.ok(hideAlert);
    assert.ok(unhideAlert);
  });
});
