'use strict';

const crypto = require('node:crypto');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { createSession } = require('../src/auth/sessions');
const { solveChallenge } = require('../src/auth/captcha');
const { base32Decode, totpAt } = require('../src/auth/totp');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const ADMIN_ADDR = '0x1111111111111111111111111111111111111111';
const CAPTCHA_SECRET = 'z'.repeat(40);

async function startTestApp({ db }) {
  const app = createApp({
    db,
    config: {
      chainId: 11155111,
      trustProxy: false,
      myNftAddress: NFT,
      marketAddress: MARKET,
      publicOrigin: ORIGIN,
      captchaSecret: CAPTCHA_SECRET,
      captchaDifficulty: 8,
      mode: 'IDS',
      disabledFeatures: [],
    },
    rateLimits: {
      auth: { limit: 1000, windowMs: 60_000 },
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

function extractSidCookie(res) {
  const cookies = res.headers.getSetCookie();
  const line = cookies.find((c) => c.startsWith('atelier_sid='));
  assert.ok(line, 'Phải có cookie atelier_sid');
  const token = line.split(';')[0].slice('atelier_sid='.length);
  return { line, token };
}

async function getSolvedCaptcha(baseUrl, purpose) {
  const res = await fetch(`${baseUrl}/api/auth/captcha?purpose=${purpose}`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const nonce = solveChallenge(data.challenge, data.difficulty);
  assert.ok(nonce !== null, 'Phải tìm được nonce hợp lệ');
  return { challenge: data.challenge, nonce };
}

async function registerPasswordUser(baseUrl, username, password) {
  const captcha = await getSolvedCaptcha(baseUrl, 'register');
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({
      username,
      password,
      consentTerms: true,
      consentPrivacy: true,
      captcha,
    }),
  });
  assert.equal(res.status, 201);
  const { token } = extractSidCookie(res);
  const body = await res.json();
  return { cookie: `atelier_sid=${token}`, user: body.user };
}

async function loginWalletUser(baseUrl, wallet, withConsent = true) {
  const nonceRes = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ address: wallet.address }),
  });
  assert.equal(nonceRes.status, 200);
  const nonceBody = await nonceRes.json();
  const signature = await wallet.signMessage(nonceBody.message);
  const payload = { nonce: nonceBody.nonce, signature };
  if (withConsent) {
    payload.consentTerms = true;
    payload.consentPrivacy = true;
  }
  const verifyRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify(payload),
  });
  return verifyRes;
}

async function waitForAlert(db, filter, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const doc = await db.collection(COLLECTIONS.alerts).findOne(filter);
    if (doc) return doc;
    await new Promise((r) => setTimeout(r, 25));
  }
  return db.collection(COLLECTIONS.alerts).findOne(filter);
}

describe('API Quản lý người dùng (/api/admin/users)', () => {
  let t;
  let server;
  let baseUrl;
  let adminUserId;
  let adminCookie;
  let alicePass;
  let aliceUserId;
  let aliceCookie;
  let bobPass;
  let bobUserId;
  let bobSecretBuf;
  let walletUser;
  let walletUserId;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });

    const now = new Date();
    const consent = { terms: 1, privacy: 1, at: now };
    const adminInsert = await t.db.collection(COLLECTIONS.users).insertOne({
      kind: 'wallet',
      address: ADMIN_ADDR,
      createdAt: now,
      lastLoginAt: now,
      consent,
    });
    adminUserId = adminInsert.insertedId.toHexString();
    const sAdmin = await createSession(t.db, adminInsert.insertedId, 'wallet');
    adminCookie = `atelier_sid=${sAdmin}`;

    ({ server, baseUrl } = await startTestApp({ db: t.db }));

    // Tạo tài khoản mật khẩu thường (alice)
    alicePass = 'AliceMatKhau!2026';
    const aliceReg = await registerPasswordUser(baseUrl, 'alice_user', alicePass);
    aliceUserId = aliceReg.user.id;
    aliceCookie = aliceReg.cookie;

    // Tạo tài khoản mật khẩu có bật 2FA (bob)
    bobPass = 'BobMatKhau!2026';
    const bobReg = await registerPasswordUser(baseUrl, 'bob_2fa', bobPass);
    bobUserId = bobReg.user.id;
    const setupRes = await fetch(`${baseUrl}/api/me/2fa/setup`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: bobReg.cookie },
    });
    assert.equal(setupRes.status, 200);
    const { secret } = await setupRes.json();
    bobSecretBuf = base32Decode(secret);
    const enableCode = totpAt(bobSecretBuf, Math.floor(Date.now() / 1000 / 30) - 1);
    const enableRes = await fetch(`${baseUrl}/api/me/2fa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: bobReg.cookie,
      },
      body: JSON.stringify({ code: enableCode }),
    });
    assert.equal(enableRes.status, 200);

    // Tạo tài khoản ví thường (walletUser)
    walletUser = Wallet.createRandom();
    const wRes = await loginWalletUser(baseUrl, walletUser, true);
    assert.equal(wRes.status, 200);
    walletUserId = (await wRes.json()).user.id;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Không đăng nhập → 401; phiên người dùng thường → 403 với cả 4 endpoint', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const endpoints = [
      { method: 'GET', path: '/api/admin/users' },
      {
        method: 'POST',
        path: `/api/admin/users/${aliceUserId}/lock`,
        body: { reason: 'Vi phạm quy định' },
      },
      { method: 'POST', path: `/api/admin/users/${aliceUserId}/unlock` },
      {
        method: 'DELETE',
        path: `/api/admin/users/${aliceUserId}`,
        body: { confirm: 'alice_user' },
      },
    ];

    for (const ep of endpoints) {
      const headers = ep.method === 'GET' ? {} : { Origin: ORIGIN, 'Content-Type': 'application/json' };
      const initBase = {
        method: ep.method,
        headers,
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      };

      const rAnon = await fetch(`${baseUrl}${ep.path}`, initBase);
      assert.equal(rAnon.status, 401, `${ep.method} ${ep.path} không đăng nhập phải 401`);
      assert.equal((await rAnon.json()).error.code, 'UNAUTHENTICATED');

      const rUser = await fetch(`${baseUrl}${ep.path}`, {
        ...initBase,
        headers: { ...headers, Cookie: aliceCookie },
      });
      assert.equal(rUser.status, 403, `${ep.method} ${ep.path} người dùng thường phải 403`);
      assert.equal((await rUser.json()).error.code, 'FORBIDDEN');
    }
  });

  it('2. Danh sách: isAdmin đúng, không lộ trường nhạy cảm, counts, lọc status/kind và phân trang đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(res.status, 200);
    const rawText = await res.text();
    for (const secretField of ['passwordHash', 'secretEnc', 'recoveryHashes', 'pendingEnc']) {
      assert.equal(rawText.includes(secretField), false, `Không được chứa ${secretField}`);
    }

    const body = JSON.parse(rawText);
    assert.equal(body.total, 4);
    assert.deepEqual(body.counts, { all: 4, active: 4, locked: 0 });
    const adminItem = body.items.find((u) => u.id === adminUserId);
    assert.ok(adminItem);
    assert.equal(adminItem.isAdmin, true);
    const bobItem = body.items.find((u) => u.id === bobUserId);
    assert.ok(bobItem);
    assert.equal(bobItem.twoFactorEnabled, true);

    // Lọc kind=wallet
    const walletOnly = await (
      await fetch(`${baseUrl}/api/admin/users?kind=wallet`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(walletOnly.total, 2);
    assert.ok(walletOnly.items.every((u) => u.kind === 'wallet'));
    assert.deepEqual(walletOnly.counts, { all: 4, active: 4, locked: 0 });

    // Lọc status=active và status=locked
    const activeOnly = await (
      await fetch(`${baseUrl}/api/admin/users?status=active`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(activeOnly.total, 4);

    const lockedOnly = await (
      await fetch(`${baseUrl}/api/admin/users?status=locked`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(lockedOnly.total, 0);

    // Phân trang
    const p1 = await (
      await fetch(`${baseUrl}/api/admin/users?page=1&limit=2`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    const p2 = await (
      await fetch(`${baseUrl}/api/admin/users?page=2&limit=2`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(p1.items.length, 2);
    assert.equal(p2.items.length, 2);
    assert.equal(p1.page, 1);
    assert.equal(p2.page, 2);
    assert.equal(p1.limit, 2);
    const ids1 = new Set(p1.items.map((u) => u.id));
    for (const u of p2.items) {
      assert.equal(ids1.has(u.id), false);
    }
  });

  it('3. Tìm kiếm q thoát ký tự regex (.*, a(b) → total 0); q dài 65 ký tự → 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const r1 = await fetch(`${baseUrl}/api/admin/users?q=${encodeURIComponent('.*')}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).total, 0);

    const r2 = await fetch(`${baseUrl}/api/admin/users?q=${encodeURIComponent('a(b')}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).total, 0);

    const rLong = await fetch(`${baseUrl}/api/admin/users?q=${'a'.repeat(65)}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(rLong.status, 400);
    assert.equal((await rLong.json()).error.code, 'VALIDATION_ERROR');
  });

  it('4. Khóa: kiểm tra reason, chặn khóa admin, khóa user xóa phiên/vé, khóa lại → 409, ghi alert ADM-user.lock', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noReason = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({}),
    });
    assert.equal(noReason.status, 400);
    assert.equal((await noReason.json()).error.code, 'VALIDATION_ERROR');

    const shortReason = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: 'ab' }),
    });
    assert.equal(shortReason.status, 400);
    assert.equal((await shortReason.json()).error.code, 'VALIDATION_ERROR');

    const lockAdmin = await fetch(`${baseUrl}/api/admin/users/${adminUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Thử khóa quản trị viên' }),
    });
    assert.equal(lockAdmin.status, 400);
    assert.equal((await lockAdmin.json()).error.code, 'CANNOT_MODIFY_ADMIN');

    // Chèn thêm 1 vé bước 2 để xác nhận bị xóa khi khóa
    const aliceOid = new ObjectId(aliceUserId);
    await t.db.collection(COLLECTIONS.loginTickets).insertOne({
      _id: crypto.randomBytes(32).toString('hex'),
      userId: aliceOid,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 300_000),
      attempts: 0,
    });

    const lockReason = 'Spam báo cáo vi phạm';
    const lockRes = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: lockReason }),
    });
    assert.equal(lockRes.status, 200);
    const lockBody = await lockRes.json();
    assert.equal(lockBody.user.locked.reason, lockReason);
    assert.equal('by' in lockBody.user.locked, false);

    // Phiên cũ gọi GET /api/me → 401
    const meAfterLock = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(meAfterLock.status, 401);

    // CSDL không còn phiên và vé của người đó
    const sessLeft = await t.db.collection(COLLECTIONS.sessions).countDocuments({ userId: aliceOid });
    const ticketsLeft = await t.db
      .collection(COLLECTIONS.loginTickets)
      .countDocuments({ userId: aliceOid });
    assert.equal(sessLeft, 0);
    assert.equal(ticketsLeft, 0);

    // Lọc status=locked và active sau khi khóa 1 tài khoản
    const lockedList = await (
      await fetch(`${baseUrl}/api/admin/users?status=locked`, {
        headers: { Cookie: adminCookie },
      })
    ).json();
    assert.equal(lockedList.total, 1);
    assert.deepEqual(lockedList.counts, { all: 4, active: 3, locked: 1 });

    // Khóa lần nữa → 409 ALREADY_LOCKED
    const lockAgain = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Khóa lại lần hai' }),
    });
    assert.equal(lockAgain.status, 409);
    assert.equal((await lockAgain.json()).error.code, 'ALREADY_LOCKED');

    // Kiểm tra alert ADM-user.lock
    const lockAlert = await waitForAlert(t.db, {
      type: 'ADMIN_ACTION',
      sid: 'ADM-user.lock',
      'evidence.userId': aliceUserId,
    });
    assert.ok(lockAlert);
  });

  it('5. Tài khoản mật khẩu bị khóa: sai mật khẩu → 401; đúng mật khẩu → 403 ACCOUNT_LOCKED kèm lý do và không tạo phiên', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const aliceOid = new ObjectId(aliceUserId);

    const wrongPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_user', password: 'SaiMatKhau!999' }),
    });
    assert.equal(wrongPass.status, 401);
    assert.equal((await wrongPass.json()).error.code, 'INVALID_CREDENTIALS');

    const rightPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_user', password: alicePass }),
    });
    assert.equal(rightPass.status, 403);
    const body = await rightPass.json();
    assert.equal(body.error.code, 'ACCOUNT_LOCKED');
    assert.ok(body.error.message.includes('Spam báo cáo vi phạm'));

    const sessCount = await t.db
      .collection(COLLECTIONS.sessions)
      .countDocuments({ userId: aliceOid });
    assert.equal(sessCount, 0);
  });

  it('6. Tài khoản bật 2FA: xong bước 1, bị khóa, gửi bước 2 với mã đúng → lỗi và không tạo phiên mới', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const bobOid = new ObjectId(bobUserId);
    const step1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'bob_2fa', password: bobPass }),
    });
    assert.equal(step1.status, 200);
    const step1Body = await step1.json();
    assert.equal(step1Body.twoFactorRequired, true);
    assert.ok(step1Body.ticket);

    // Quản trị viên khóa bob_2fa
    const lockBob = await fetch(`${baseUrl}/api/admin/users/${bobUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Tạm khóa kiểm tra 2FA' }),
    });
    assert.equal(lockBob.status, 200);

    // Gửi bước 2 với mã đúng → phải trả lỗi (không phải 200) và không tạo phiên mới
    const validCode = totpAt(bobSecretBuf, Math.floor(Date.now() / 1000 / 30));
    const step2 = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: step1Body.ticket, code: validCode }),
    });
    assert.notEqual(step2.status, 200);
    assert.equal(step2.status >= 400, true);

    const sessCount = await t.db.collection(COLLECTIONS.sessions).countDocuments({ userId: bobOid });
    assert.equal(sessCount, 0);
  });

  it('7. Tài khoản ví bị khóa: POST /api/auth/siwe/verify với chữ ký hợp lệ → 403 ACCOUNT_LOCKED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const lockWallet = await fetch(`${baseUrl}/api/admin/users/${walletUserId}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Khóa ví vi phạm' }),
    });
    assert.equal(lockWallet.status, 200);

    const verifyRes = await loginWalletUser(baseUrl, walletUser, false);
    assert.equal(verifyRes.status, 403);
    const body = await verifyRes.json();
    assert.equal(body.error.code, 'ACCOUNT_LOCKED');
    assert.ok(body.error.message.includes('Khóa ví vi phạm'));
  });

  it('8. Mở khóa: 200, đăng nhập lại được (200), mở lại lần nữa → 409 NOT_LOCKED, có alert ADM-user.unlock', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const unlockRes = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/unlock`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(unlockRes.status, 200);
    const unlockBody = await unlockRes.json();
    assert.equal(unlockBody.user.locked, null);

    // Đăng nhập lại được
    const loginAgain = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_user', password: alicePass }),
    });
    assert.equal(loginAgain.status, 200);
    aliceCookie = `atelier_sid=${extractSidCookie(loginAgain).token}`;

    // Mở khóa lần nữa → 409 NOT_LOCKED
    const unlockAgain = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}/unlock`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(unlockAgain.status, 409);
    assert.equal((await unlockAgain.json()).error.code, 'NOT_LOCKED');

    // Alert ADM-user.unlock
    const unlockAlert = await waitForAlert(t.db, {
      type: 'ADMIN_ACTION',
      sid: 'ADM-user.unlock',
      'evidence.userId': aliceUserId,
    });
    assert.ok(unlockAlert);
  });

  it('9. Xóa: confirm sai → 400; xóa admin → 400; xóa user kèm ticket & report → 204 và sạch CSDL; ghi ADM-user.delete; xóa lại → 404; id sai → 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const aliceOid = new ObjectId(aliceUserId);
    const now = new Date();
    await t.db.collection(COLLECTIONS.tickets).insertOne({
      userId: aliceOid,
      category: 'account',
      subject: 'Yêu cầu thử nghiệm xóa',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      messages: [{ from: 'user', body: 'Nội dung yêu cầu thử nghiệm xóa tài khoản', at: now }],
    });
    await t.db.collection(COLLECTIONS.reports).insertOne({
      userId: aliceOid,
      nft: NFT,
      tokenId: 1,
      reason: 'scam',
      status: 'open',
      createdAt: now,
    });

    // confirm sai → 400
    const badConfirm = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ confirm: 'sai_ten' }),
    });
    assert.equal(badConfirm.status, 400);
    assert.equal((await badConfirm.json()).error.code, 'VALIDATION_ERROR');

    // xóa admin → 400
    const delAdmin = await fetch(`${baseUrl}/api/admin/users/${adminUserId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ confirm: ADMIN_ADDR }),
    });
    assert.equal(delAdmin.status, 400);
    assert.equal((await delAdmin.json()).error.code, 'CANNOT_MODIFY_ADMIN');

    // xóa alice → 204
    const delOk = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ confirm: 'ALICE_USER' }),
    });
    assert.equal(delOk.status, 204);

    // CSDL không còn tài khoản, phiên, yêu cầu hỗ trợ, báo cáo của người đó
    const [uDoc, sCount, tCount, rCount] = await Promise.all([
      t.db.collection(COLLECTIONS.users).findOne({ _id: aliceOid }),
      t.db.collection(COLLECTIONS.sessions).countDocuments({ userId: aliceOid }),
      t.db.collection(COLLECTIONS.tickets).countDocuments({ userId: aliceOid }),
      t.db.collection(COLLECTIONS.reports).countDocuments({ userId: aliceOid }),
    ]);
    assert.equal(uDoc, null);
    assert.equal(sCount, 0);
    assert.equal(tCount, 0);
    assert.equal(rCount, 0);

    // Alert ADM-user.delete
    const delAlert = await waitForAlert(t.db, {
      type: 'ADMIN_ACTION',
      sid: 'ADM-user.delete',
      'evidence.userId': aliceUserId,
    });
    assert.ok(delAlert);

    // Xóa lần nữa → 404
    const delAgain = await fetch(`${baseUrl}/api/admin/users/${aliceUserId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ confirm: 'alice_user' }),
    });
    assert.equal(delAgain.status, 404);
    assert.equal((await delAgain.json()).error.code, 'USER_NOT_FOUND');

    // id sai định dạng → 400
    const badId = await fetch(`${baseUrl}/api/admin/users/khong-phai-objectid`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ confirm: 'x' }),
    });
    assert.equal(badId.status, 400);
    assert.equal((await badId.json()).error.code, 'VALIDATION_ERROR');
  });
});
