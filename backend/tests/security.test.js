'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { parsePublicOrigin, parseDisabledFeatures } = require('../src/security/parseEnv');
const { openTestDb } = require('./helpers/mongo');

const NFT_MIXED = '0x2062f74F44642FF8C363cCcF502472B9B6a64EB2';
const MARKET_MIXED = '0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e';

async function startTestApp({ db, config, rateLimits }) {
  const app = createApp({ db, config, rateLimits });
  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

describe('Bảo mật: Header phản hồi (/api/*)', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({
      db: t.db,
      config: { chainId: 11155111, trustProxy: false },
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. GET /api/health gắn đủ header bảo mật và không có HSTS hay X-Powered-By', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.ok((res.headers.get('content-security-policy') || '').includes("default-src 'none'"));
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(res.headers.get('strict-transport-security'), null);
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('Bảo mật: Header HSTS khi bật', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({
      db: t.db,
      config: { chainId: 11155111, trustProxy: false, hsts: true },
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('2. Dựng app với hsts = true thì có header strict-transport-security', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('strict-transport-security'));
  });
});

describe('Bảo mật: Giới hạn tốc độ nhóm general', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({
      db: t.db,
      config: { chainId: 11155111, trustProxy: false, mode: 'IDS' },
      rateLimits: { general: { limit: 3, windowMs: 60_000 } },
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('3. Chặn ở request thứ 4 và chỉ ghi 1 cảnh báo RATE_LIMIT vào alerts', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      assert.ok((res.headers.get('ratelimit-policy') || '').includes('"general"'));
    }

    const r4 = await fetch(`${baseUrl}/api/health`);
    assert.equal(r4.status, 429);
    assert.ok(r4.headers.get('retry-after'));
    const body4 = await r4.json();
    assert.equal(body4.error.code, 'RATE_LIMITED');
    assert.equal(body4.error.details[0].message, 'general');

    const r5 = await fetch(`${baseUrl}/api/health`);
    assert.equal(r5.status, 429);

    // Chờ tối đa 1 giây để thao tác ghi alert không await hoàn tất
    let alerts = [];
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline) {
      alerts = await t.db
        .collection(COLLECTIONS.alerts)
        .find({ type: 'RATE_LIMIT', sid: 'RL-general' })
        .toArray();
      if (alerts.length >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    // Đợi thêm một nhịp ngắn để chắc chắn request thứ 5 không ghi thêm bản ghi
    await new Promise((resolve) => setTimeout(resolve, 50));
    alerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'RATE_LIMIT', sid: 'RL-general' })
      .toArray();

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].type, 'RATE_LIMIT');
    assert.equal(alerts[0].sid, 'RL-general');
  });
});

describe('Bảo mật: Giới hạn tốc độ nhóm search', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        myNftAddress: NFT_MIXED.toLowerCase(),
        marketAddress: MARKET_MIXED.toLowerCase(),
      },
      rateLimits: { search: { limit: 2, windowMs: 60_000 } },
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('4. GET /api/nfts không có q không tính hạn mức search; có q bị chặn ở lần thứ 3', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    for (let i = 0; i < 4; i += 1) {
      const res = await fetch(`${baseUrl}/api/nfts?status=all`);
      assert.equal(res.status, 200);
    }

    for (let i = 0; i < 2; i += 1) {
      const res = await fetch(`${baseUrl}/api/nfts?q=a`);
      assert.equal(res.status, 200);
    }

    const r3 = await fetch(`${baseUrl}/api/nfts?q=a`);
    assert.equal(r3.status, 429);
    const body3 = await r3.json();
    assert.equal(body3.error.code, 'RATE_LIMITED');
    assert.equal(body3.error.details[0].message, 'search');
  });
});

describe('Endpoint GET /api/config', () => {
  let t;
  let server;
  let baseUrl;

  const SECRET_MONGO = 'mongodb://secret-host';
  const SECRET_RPC = 'https://rpc.secret.example';
  const SECRET_ADMIN = 'khoa-quan-tri-bi-mat-123';

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await t.db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      paused: false,
      feeBps: 1000,
    });
    await t.db.collection(COLLECTIONS.syncState).insertOne({
      _id: 'main',
      lastBlock: 12253671,
    });

    ({ server, baseUrl } = await startTestApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        myNftAddress: NFT_MIXED,
        marketAddress: MARKET_MIXED,
        startBlock: 12162692,
        contractsVerified: false,
        publicOrigin: 'http://192.0.2.10:8080',
        disabledFeatures: ['support'],
        mode: 'IDS',
        mongoUrl: SECRET_MONGO,
        rpcUrl: SECRET_RPC,
        adminKey: SECRET_ADMIN,
        email: { provider: 'resend', from: 'Atalier <no-reply@example.com>', resendApiKey: 're_secret_123456' },
        oauth: {
          google: { clientId: 'gid', clientSecret: 'gsecret_123' },
          github: { clientId: 'ghid', clientSecret: 'ghsecret_456' },
        },
        fiat: {
          vnpay: { tmnCode: 'TMN1', hashSecret: 'vnp_secret_789', paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html' },
          momo: { partnerCode: 'MOMO1', accessKey: 'momo_acc_123', secretKey: 'momo_sec_456', endpoint: 'https://test-payment.momo.vn/v2/gateway/api/create' },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('5-6. Trả đúng shape docs/API.md, không rò bí mật, disabledFeatures không lỗi', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/api/config`);
    assert.equal(res.status, 200);
    const raw = await res.text();
    assert.ok(!raw.includes(SECRET_MONGO));
    assert.ok(!raw.includes(SECRET_RPC));
    assert.ok(!raw.includes(SECRET_ADMIN));
    assert.ok(!raw.includes('re_secret_123456'));
    assert.ok(!raw.includes('gsecret_123'));
    assert.ok(!raw.includes('ghsecret_456'));
    assert.ok(!raw.includes('vnp_secret_789'));
    assert.ok(!raw.includes('momo_acc_123'));
    assert.ok(!raw.includes('momo_sec_456'));

    const body = JSON.parse(raw);
    assert.equal(body.chainId, 11155111);
    assert.equal(body.network, 'sepolia');
    assert.deepEqual(body.contracts, {
      myNft: NFT_MIXED.toLowerCase(),
      marketplace: MARKET_MIXED.toLowerCase(),
    });
    assert.equal(body.startBlock, 12162692);
    assert.equal(body.contractsVerified, false);
    assert.deepEqual(body.market, { paused: false, feeBps: 1000 });
    assert.deepEqual(body.protection, { mode: 'IDS' });
    assert.equal(body.faucets.length, 2);
    assert.deepEqual(body.features, {
      liveEvents: true,
      walletLogin: true,
      passwordLogin: true,
      support: false,
      reports: true,
      kyc: true,
      email: true,
      oauthLogin: true,
      fiatSandbox: true,
    });
    assert.deepEqual(body.email, { mode: 'resend', simulated: false });
    assert.deepEqual(body.oauth, { google: true, github: true });
    assert.deepEqual(body.fiatSandbox, {
      vnpay: true,
      momo: true,
      bankTransfer: false,
      vndPerEth: 80_000_000,
      fulfillmentMode: 'sandbox_hold',
    });
    assert.equal(body.publicOrigin, 'http://192.0.2.10:8080');
    assert.equal(body.syncedToBlock, 12253671);
  });

  it('7. GET /api/config?x=1 trả 400 VALIDATION_ERROR', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/config?x=1`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });
});

describe('Hàm thuần security/parseEnv.js', () => {
  it('8. Kiểm tra parsePublicOrigin và parseDisabledFeatures', () => {
    const okErrors = [];
    assert.equal(parsePublicOrigin('http://192.0.2.10:8080', okErrors), 'http://192.0.2.10:8080');
    assert.equal(parsePublicOrigin('https://atelier.example', okErrors), 'https://atelier.example');
    assert.equal(okErrors.length, 0);

    for (const bad of ['ftp://x', 'http://x/duong-dan', 'http://x?a=1', 'http://user:pw@x']) {
      const errs = [];
      const out = parsePublicOrigin(bad, errs);
      assert.equal(out, '');
      assert.equal(errs.length, 1, `Origin "${bad}" phải có đúng 1 lỗi`);
    }

    const featErrs = [];
    assert.deepEqual(parseDisabledFeatures('support, reports', featErrs), ['support', 'reports']);
    assert.equal(featErrs.length, 0);

    const hackErrs = [];
    parseDisabledFeatures('hack', hackErrs);
    assert.ok(hackErrs.length > 0);

    const emptyErrs = [];
    assert.deepEqual(parseDisabledFeatures('', emptyErrs), []);
    assert.equal(emptyErrs.length, 0);
  });
});
