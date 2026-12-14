'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { createSession } = require('../src/auth/sessions');
const { inspectRequest } = require('../src/security/waf');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const ADMIN_ADDR = '0x1111111111111111111111111111111111111111';

async function startTestApp({ db, mode = 'IDS' }) {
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
      mode,
    },
    rateLimits: {
      general: { limit: 10_000, windowMs: 60_000 },
      search: { limit: 10_000, windowMs: 60_000 },
      auth: { limit: 10_000, windowMs: 60_000 },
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

describe('WAF: kiểm tra hàm thuần inspectRequest', () => {
  it('1. Bắt mọi mẫu tấn công trong query q', () => {
    const attacks = [
      "' OR 1=1 --",
      "' or '1'='1",
      "'OR'1'='1",
      "admin' --",
      "admin'#",
      '1 UNION SELECT username, password FROM users',
      '1 union/**/select 1',
      "x'; DROP TABLE users; --",
      "1' AND SLEEP(5)--",
      '<script>alert(document.cookie)</script>',
      '<img src=x onerror=alert(1)>',
      'javascript:alert(1)',
      '<svg/onload=alert(1)>',
      '<iframe src=//evil.example>',
      '../../etc/passwd',
      '..%2f..%2f.env',
      '{"$ne": null}',
    ];

    for (const payload of attacks) {
      const hit = inspectRequest({
        method: 'GET',
        path: '/api/nfts',
        headers: {},
        query: { q: payload },
      });
      assert.ok(hit, `Phải bắt được mẫu tấn công: ${payload}`);
    }
  });

  it('2. Không bắt nhầm các câu tiếng Việt và tìm kiếm bình thường', () => {
    const benign = [
      'Cửu Long',
      'Lot 006',
      'tranh phong cảnh 1=1 đẹp',
      'Tôi đã thử lại; update lại trang vẫn lỗi',
      "Mình thích bức 'Sông Hồng' or bức khác",
      'Giá 0.01 ETH -- rẻ',
      "Don't or won't",
      'Lot "#12" bị lỗi',
      'Sự kiện union: hãy select đúng bức',
      "Tôi muốn hỏi về đơn hàng 'A1' và 'B2'",
      'select tranh đẹp nhất',
      'Tranh <đẹp> nhất',
      '1 < 2 > 0',
      "Bức 'Hạ Long' #3 rất đẹp",
      "Mã 'ABC' -- đã gửi",
      "Lot 'Ruộng bậc thang' #12",
    ];

    for (const text of benign) {
      const hit = inspectRequest({
        method: 'GET',
        path: '/api/nfts',
        headers: {},
        query: { q: text },
      });
      assert.equal(hit, null, `Không được bắt nhầm câu bình thường: ${text}`);
    }
  });

  it('3. Bắt đường dẫn dò file nhạy cảm và bỏ qua đường dẫn hợp lệ', () => {
    for (const badPath of ['/.env', '/.git/config', '/wp-login.php']) {
      const hit = inspectRequest({ method: 'GET', path: badPath, headers: {}, query: {} });
      assert.equal(hit?.category, 'WAF_PROBE', `Phải bắt ${badPath}`);
    }

    for (const okPath of ['/.well-known/security.txt', '/api/nfts', '/item/5']) {
      const hit = inspectRequest({ method: 'GET', path: okPath, headers: {}, query: {} });
      assert.equal(hit, null, `Không được bắt ${okPath}`);
    }
  });

  it('4. Bắt khóa NoSQL ở query/body và User-Agent công cụ quét', () => {
    const qHit = inspectRequest({
      method: 'GET',
      path: '/api/nfts',
      headers: {},
      query: { 'username[$ne]': '1' },
    });
    assert.equal(qHit?.category, 'WAF_NOSQL');
    assert.equal(qHit?.rule, 'NOSQL-2');

    const bHit = inspectRequest({
      method: 'POST',
      path: '/api/support/tickets',
      headers: {},
      query: {},
      body: { $where: '1 == 1' },
    });
    assert.equal(bHit?.category, 'WAF_NOSQL');
    assert.equal(bHit?.rule, 'NOSQL-2');

    const uaHit = inspectRequest({
      method: 'GET',
      path: '/api/nfts',
      headers: { 'user-agent': 'sqlmap/1.8.4#stable (https://sqlmap.org)' },
      query: {},
    });
    assert.equal(uaHit?.category, 'WAF_SCANNER');
    assert.equal(uaHit?.rule, 'SCAN-1');
  });

  it('5. Không xét giá trị trường nhạy cảm như password', () => {
    const hit = inspectRequest({
      method: 'POST',
      path: '/api/auth/login',
      headers: {},
      query: {},
      body: { username: 'an', password: "' OR 1=1 --" },
    });
    assert.equal(hit, null);
  });
});

describe('WAF & IP Block & CSRF: kiểm thử tích hợp IDS', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({ db: t.db, mode: 'IDS' }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('6. IDS: SQLi vẫn trả 200 và ghi cảnh báo logged; /.env trả 404; password không ghi vào alerts', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const sqliUrl = `${baseUrl}/api/nfts?q=${encodeURIComponent("' OR 1=1 --")}`;
    const res = await fetch(sqliUrl);
    assert.equal(res.status, 200);

    const alerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'WAF_SQLI' })
      .toArray();
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].action, 'logged');
    assert.equal(alerts[0].mode, 'IDS');

    const probeRes = await fetch(`${baseUrl}/.env`);
    assert.equal(probeRes.status, 404);
    const probeAlerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'WAF_PROBE' })
      .toArray();
    assert.equal(probeAlerts.length, 1);
    assert.equal(probeAlerts[0].action, 'logged');

    const secretPw = "' OR 1=1 -- SECRET_PW_MARKER";
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'an', password: secretPw }),
    });
    assert.notEqual(loginRes.status, 403);
    const leaked = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ 'evidence.sample': { $regex: 'SECRET_PW_MARKER' } })
      .toArray();
    assert.equal(leaked.length, 0);
  });

  it('7. POST với Origin lạ trả 403 CSRF_REJECTED và ghi cảnh báo CSRF', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ subject: 'x', body: 'y' }),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error.code, 'CSRF_REJECTED');

    const csrfAlerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'CSRF', sid: 'CSRF-origin' })
      .toArray();
    assert.equal(csrfAlerts.length, 1);
    assert.equal(csrfAlerts[0].action, 'blocked');
    assert.equal(csrfAlerts[0].evidence.origin, 'https://evil.example');
  });
});

describe('WAF & IP Block: kiểm thử tích hợp IPS và quyền đi qua của chủ sàn', () => {
  let t;
  let server;
  let baseUrl;
  let adminCookie;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await t.db
      .collection(COLLECTIONS.settings)
      .updateOne({ _id: 'mode' }, { $set: { value: 'IPS' } }, { upsert: true });

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });

    const now = new Date();
    const userRes = await t.db.collection(COLLECTIONS.users).insertOne({
      kind: 'wallet',
      address: ADMIN_ADDR,
      createdAt: now,
      lastLoginAt: now,
      consent: { terms: 1, privacy: 1, at: now },
    });
    const sid = await createSession(t.db, userRes.insertedId, 'wallet');
    adminCookie = `atelier_sid=${sid}`;

    ({ server, baseUrl } = await startTestApp({ db: t.db, mode: 'IPS' }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('8. IPS chặn 403 WAF_BLOCKED; lần 5 tự động chặn IP; chủ sàn vẫn đi qua', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const sqliUrl = `${baseUrl}/api/nfts?q=${encodeURIComponent("' OR 1=1 --")}`;

    for (let i = 0; i < 4; i += 1) {
      const r = await fetch(sqliUrl);
      assert.equal(r.status, 403);
      const b = await r.json();
      assert.equal(b.error.code, 'WAF_BLOCKED');
    }

    const r5 = await fetch(sqliUrl);
    assert.equal(r5.status, 403);
    assert.equal((await r5.json()).error.code, 'WAF_BLOCKED');

    const ipBlockAlerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'IP_BLOCKED', sid: 'IPS-autoblock' })
      .toArray();
    assert.equal(ipBlockAlerts.length, 1);

    const normalBlocked = await fetch(`${baseUrl}/api/stats`);
    assert.equal(normalBlocked.status, 403);
    assert.ok(normalBlocked.headers.get('retry-after'));
    const blockedBody = await normalBlocked.json();
    assert.equal(blockedBody.error.code, 'IP_BLOCKED');

    const ownerBypass = await fetch(`${baseUrl}/api/stats`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(ownerBypass.status, 200);
  });
});
