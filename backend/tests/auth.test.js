'use strict';

const crypto = require('node:crypto');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Wallet, getAddress } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { checkPasswordPolicy, verifyPassword } = require('../src/auth/password');
const { leadingZeroBits, solveChallenge } = require('../src/auth/captcha');
const { buildSiweMessage } = require('../src/auth/siwe');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'x'.repeat(40);
const MY_NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';

async function startTestApp({ db, disabledFeatures = [] }) {
  const config = {
    chainId: 11155111,
    trustProxy: false,
    myNftAddress: MY_NFT,
    marketAddress: MARKET,
    publicOrigin: ORIGIN,
    captchaSecret: CAPTCHA_SECRET,
    captchaDifficulty: 8,
    mode: 'IDS',
    disabledFeatures,
  };
  const rateLimits = {
    auth: { limit: 1000, windowMs: 60_000 },
    general: { limit: 10_000, windowMs: 60_000 },
  };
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

describe('Xác thực tài khoản và chống dò mật khẩu', () => {
  let t;
  let server;
  let baseUrl;
  let passwordCookieLine;
  let passwordToken;
  let passwordUserId;
  let usedRegisterCaptcha;
  let walletUser;
  let walletCookieLine;
  let wrongPasswordMsg;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({ db: t.db }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. CSRF: thiếu hoặc sai Origin bị 403 CSRF_REJECTED; GET /api/health không bị ảnh hưởng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a', password: 'b' }),
    });
    assert.equal(noOrigin.status, 403);
    assert.equal((await noOrigin.json()).error.code, 'CSRF_REJECTED');

    const badOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
      body: JSON.stringify({ username: 'a', password: 'b' }),
    });
    assert.equal(badOrigin.status, 403);
    assert.equal((await badOrigin.json()).error.code, 'CSRF_REJECTED');

    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
  });

  it('2. Đăng ký mật khẩu yếu trả 400 VALIDATION_ERROR đúng lý do', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'abc',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(r1.status, 400);
    const b1 = await r1.json();
    assert.equal(b1.error.code, 'VALIDATION_ERROR');
    const msgs1 = b1.error.details.map((d) => d.message);
    assert.ok(msgs1.includes('cần ít nhất 10 ký tự'));
    assert.ok(
      msgs1.includes('cần ít nhất 3 trong 4 loại ký tự: chữ thường, chữ hoa, chữ số, ký hiệu'),
    );

    const r2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'Minh_02Matkhau!',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(r2.status, 400);
    const b2 = await r2.json();
    assert.equal(b2.error.code, 'VALIDATION_ERROR');
    assert.ok(b2.error.details.some((d) => d.message === 'không được chứa tên đăng nhập'));

    const r3 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'Password123',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(r3.status, 400);
    const b3 = await r3.json();
    assert.equal(b3.error.code, 'VALIDATION_ERROR');
    assert.ok(b3.error.details.some((d) => d.message === 'mật khẩu quá phổ biến, dễ bị đoán'));
  });

  it('3. Thiếu đồng ý → CONSENT_REQUIRED; thiếu captcha → CAPTCHA_REQUIRED; sai nonce → CAPTCHA_INVALID', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noConsent = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'KhongCoTenDung!99',
        consentTerms: true,
        consentPrivacy: false,
      }),
    });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error.code, 'CONSENT_REQUIRED');

    const noCaptcha = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'KhongCoTenDung!99',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(noCaptcha.status, 400);
    assert.equal((await noCaptcha.json()).error.code, 'CAPTCHA_REQUIRED');

    const cRes = await fetch(`${baseUrl}/api/auth/captcha?purpose=register`);
    const cData = await cRes.json();
    const badNonce = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: 'KhongCoTenDung!99',
        consentTerms: true,
        consentPrivacy: true,
        captcha: { challenge: cData.challenge, nonce: 'not-digits' },
      }),
    });
    assert.equal(badNonce.status, 400);
    assert.equal((await badNonce.json()).error.code, 'CAPTCHA_INVALID');
  });

  it('4. Đăng ký hợp lệ → 201, cookie đúng thuộc tính, passwordHash scrypt, không lưu mật khẩu gốc', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const rawPassword = 'MatKhauAnToan!2026';
    usedRegisterCaptcha = await getSolvedCaptcha(baseUrl, 'register');

    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'minh_02',
        password: rawPassword,
        consentTerms: true,
        consentPrivacy: true,
        captcha: usedRegisterCaptcha,
      }),
    });
    assert.equal(res.status, 201);

    const { line, token } = extractSidCookie(res);
    assert.ok(line.includes('HttpOnly'));
    assert.ok(line.includes('SameSite=Strict'));
    assert.ok(line.includes('Path=/api'));
    assert.ok(!line.includes('Secure'));
    passwordCookieLine = `atelier_sid=${token}`;
    passwordToken = token;

    const body = await res.json();
    assert.equal(body.user.kind, 'password');
    assert.equal(body.user.username, 'minh_02');
    assert.equal(body.user.address, null);
    assert.equal(body.user.isAdmin, false);
    passwordUserId = body.user.id;

    const docs = await t.db.collection(COLLECTIONS.users).find({}).toArray();
    assert.equal(docs.length, 1);
    assert.ok(docs[0].passwordHash.startsWith('scrypt$32768$8$1$'));
    for (const d of docs) {
      assert.ok(!JSON.stringify(d).includes(rawPassword));
    }
  });

  it('5. Dùng lại captcha, sai purpose hoặc captcha hết hạn đều trả CAPTCHA_INVALID', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const replay = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'lan_03',
        password: 'MatKhauAnToan!2026',
        consentTerms: true,
        consentPrivacy: true,
        captcha: usedRegisterCaptcha,
      }),
    });
    assert.equal(replay.status, 400);
    assert.equal((await replay.json()).error.code, 'CAPTCHA_INVALID');

    const loginCaptcha = await getSolvedCaptcha(baseUrl, 'login');
    const wrongPurpose = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'lan_03',
        password: 'MatKhauAnToan!2026',
        consentTerms: true,
        consentPrivacy: true,
        captcha: loginCaptcha,
      }),
    });
    assert.equal(wrongPurpose.status, 400);
    assert.equal((await wrongPurpose.json()).error.code, 'CAPTCHA_INVALID');

    const expiredPayload = Buffer.from(
      JSON.stringify({
        id: crypto.randomBytes(16).toString('base64url'),
        p: 'register',
        d: 8,
        exp: Date.now() - 10_000,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', CAPTCHA_SECRET)
      .update(expiredPayload)
      .digest('base64url');
    const expiredChallenge = `${expiredPayload}.${sig}`;
    const expiredNonce = solveChallenge(expiredChallenge, 8);

    const expiredRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'lan_03',
        password: 'MatKhauAnToan!2026',
        consentTerms: true,
        consentPrivacy: true,
        captcha: { challenge: expiredChallenge, nonce: expiredNonce },
      }),
    });
    assert.equal(expiredRes.status, 400);
    assert.equal((await expiredRes.json()).error.code, 'CAPTCHA_INVALID');
  });

  it('6. Đăng ký trùng MINH_02 → 409 USERNAME_TAKEN; tên dành riêng admin → 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const dupCaptcha = await getSolvedCaptcha(baseUrl, 'register');
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'MINH_02',
        password: 'KhacMatKhau!2026',
        consentTerms: true,
        consentPrivacy: true,
        captcha: dupCaptcha,
      }),
    });
    assert.equal(dup.status, 409);
    assert.equal((await dup.json()).error.code, 'USERNAME_TAKEN');

    const reserved = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'admin',
        password: 'KhacMatKhau!2026',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(reserved.status, 400);
    assert.equal((await reserved.json()).error.code, 'VALIDATION_ERROR');
  });

  it('7. GET /api/me có cookie → 200; không cookie → 401; sessions._id là SHA-256 hex', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const unauth = await fetch(`${baseUrl}/api/me`);
    assert.equal(unauth.status, 401);
    assert.equal((await unauth.json()).error.code, 'UNAUTHENTICATED');

    const ok = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: passwordCookieLine },
    });
    assert.equal(ok.status, 200);
    const me = await ok.json();
    assert.equal(me.user.id, passwordUserId);

    const expectedHash = crypto.createHash('sha256').update(passwordToken, 'utf8').digest('hex');
    assert.notEqual(expectedHash, passwordToken);
    const sessionDoc = await t.db.collection(COLLECTIONS.sessions).findOne({ _id: expectedHash });
    assert.ok(sessionDoc);
  });

  it('8. Dò mật khẩu: 3 lần đầu 401, lần 4 đòi captcha, lần 5 khóa + ghi 1 alert BRUTE_FORCE, lần 6 → 429 LOGIN_LOCKED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    for (let i = 0; i < 3; i += 1) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'minh_02', password: `SaiLan${i}!00` }),
      });
      assert.equal(r.status, 401);
      const b = await r.json();
      assert.equal(b.error.code, 'INVALID_CREDENTIALS');
      if (i === 0) wrongPasswordMsg = b.error.message;
      assert.equal(b.error.message, wrongPasswordMsg);
    }

    const r4NoCap = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'minh_02', password: 'SaiLan4!00' }),
    });
    assert.equal(r4NoCap.status, 400);
    assert.equal((await r4NoCap.json()).error.code, 'CAPTCHA_REQUIRED');

    const cap4 = await getSolvedCaptcha(baseUrl, 'login');
    const r4 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'minh_02', password: 'SaiLan4!00', captcha: cap4 }),
    });
    assert.equal(r4.status, 401);

    const cap5 = await getSolvedCaptcha(baseUrl, 'login');
    const r5 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'minh_02', password: 'SaiLan5!00', captcha: cap5 }),
    });
    assert.equal(r5.status, 401);

    const alerts = await t.db
      .collection(COLLECTIONS.alerts)
      .find({ type: 'BRUTE_FORCE', sid: 'BF-login' })
      .toArray();
    assert.equal(alerts.length, 1);

    const r6 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'minh_02', password: 'MatKhauAnToan!2026' }),
    });
    assert.equal(r6.status, 429);
    assert.ok(r6.headers.get('retry-after'));
    assert.equal((await r6.json()).error.code, 'LOGIN_LOCKED');
  });

  it('9. Tên không tồn tại trả 401 cùng code và message như sai mật khẩu', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // IP đã vượt ngưỡng 3 lần ở ca 8 nên cần kèm captcha
    const cap = await getSolvedCaptcha(baseUrl, 'login');
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'khong_ton_tai_99', password: 'BatKy!1234', captcha: cap }),
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    assert.equal(body.error.message, wrongPasswordMsg);
  });

  it('10. Chặn NoSQL injection và trường lạ trên body JSON', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const nosql = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: { $gt: '' }, password: 'x' }),
    });
    assert.equal(nosql.status, 400);
    assert.equal((await nosql.json()).error.code, 'VALIDATION_ERROR');

    const extraField = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'a', password: 'b', isAdmin: true }),
    });
    assert.equal(extraField.status, 400);
    assert.equal((await extraField.json()).error.code, 'VALIDATION_ERROR');
  });

  it('11. SIWE: phát nonce, từ chối thiếu đồng ý, verify thành công, chặn replay và sai ví', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    walletUser = Wallet.createRandom();

    const n1Res = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ address: walletUser.address }),
    });
    assert.equal(n1Res.status, 200);
    const n1 = await n1Res.json();
    assert.ok(n1.message.includes('localhost:5173 wants you to sign in'));
    assert.ok(n1.message.includes(walletUser.address));
    assert.ok(n1.message.includes('Chain ID: 11155111'));
    assert.ok(n1.message.includes(`Nonce: ${n1.nonce}`));

    const sig1 = await walletUser.signMessage(n1.message);
    const noConsent = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce: n1.nonce, signature: sig1 }),
    });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error.code, 'CONSENT_REQUIRED');

    const n2Res = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ address: walletUser.address }),
    });
    const n2 = await n2Res.json();
    const sig2 = await walletUser.signMessage(n2.message);

    const okRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        nonce: n2.nonce,
        signature: sig2,
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.kind, 'wallet');
    assert.equal(okBody.user.address, walletUser.address.toLowerCase());
    assert.equal(okBody.user.username, null);
    walletCookieLine = `atelier_sid=${extractSidCookie(okRes).token}`;

    // Phát lại đúng nonce + chữ ký vừa dùng → 401 SIWE_INVALID
    const replay = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce: n2.nonce, signature: sig2 }),
    });
    assert.equal(replay.status, 401);
    assert.equal((await replay.json()).error.code, 'SIWE_INVALID');

    // Chữ ký của ví khác trên nonce hợp lệ → 401 SIWE_INVALID
    const n3 = await (
      await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ address: walletUser.address }),
      })
    ).json();
    const otherWallet = Wallet.createRandom();
    const wrongSig = await otherWallet.signMessage(n3.message);
    const wrongVerify = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce: n3.nonce, signature: wrongSig }),
    });
    assert.equal(wrongVerify.status, 401);
    assert.equal((await wrongVerify.json()).error.code, 'SIWE_INVALID');
  });

  it('12. chain_state.owner khớp ví → isAdmin: true; tài khoản mật khẩu luôn false', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    await t.db.collection(COLLECTIONS.chainState).updateOne(
      { _id: 'market' },
      { $set: { owner: walletUser.address.toLowerCase() } },
      { upsert: true },
    );

    const wMe = await (
      await fetch(`${baseUrl}/api/me`, { headers: { Cookie: walletCookieLine } })
    ).json();
    assert.equal(wMe.user.isAdmin, true);

    const pMe = await (
      await fetch(`${baseUrl}/api/me`, { headers: { Cookie: passwordCookieLine } })
    ).json();
    assert.equal(pMe.user.isAdmin, false);
  });

  it('13. POST /api/auth/logout → 204, xóa cookie và vô hiệu hóa phiên cũ', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const out = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: walletCookieLine },
    });
    assert.equal(out.status, 204);
    const setCookies = out.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.startsWith('atelier_sid=;') || c.includes('Max-Age=0') || c.includes('Expires=Thu, 01 Jan 1970')));

    const afterOut = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: walletCookieLine },
    });
    assert.equal(afterOut.status, 401);
  });

  it('14. DELETE /api/me: confirm sai → 400; đúng → 204 và xóa users + sessions', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const bad = await fetch(`${baseUrl}/api/me`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: passwordCookieLine,
      },
      body: JSON.stringify({ confirm: 'sai_ten' }),
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'VALIDATION_ERROR');

    const ok = await fetch(`${baseUrl}/api/me`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: passwordCookieLine,
      },
      body: JSON.stringify({ confirm: 'MINH_02' }),
    });
    assert.equal(ok.status, 204);

    const userDoc = await t.db.collection(COLLECTIONS.users).findOne({ username: 'minh_02' });
    assert.equal(userDoc, null);
    const sessCount = await t.db.collection(COLLECTIONS.sessions).countDocuments({});
    assert.equal(sessCount, 0);
  });

  it('15. disabledFeatures có passwordLogin → POST /api/auth/login trả 404 FEATURE_DISABLED và /api/config báo false', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const disabledApp = await startTestApp({
      db: t.db,
      disabledFeatures: ['passwordLogin'],
    });
    try {
      const loginRes = await fetch(`${disabledApp.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'a', password: 'b' }),
      });
      assert.equal(loginRes.status, 404);
      assert.equal((await loginRes.json()).error.code, 'FEATURE_DISABLED');

      const cfgRes = await fetch(`${disabledApp.baseUrl}/api/config`);
      assert.equal(cfgRes.status, 200);
      const cfg = await cfgRes.json();
      assert.equal(cfg.features.passwordLogin, false);
    } finally {
      await new Promise((resolve) => disabledApp.server.close(resolve));
    }
  });

  it('16. Hàm thuần: checkPasswordPolicy, verifyPassword, leadingZeroBits, buildSiweMessage', async () => {
    assert.deepEqual(checkPasswordPolicy('Abcdefgh1!', 'user_01'), []);
    assert.ok(checkPasswordPolicy(123, 'user_01').includes('phải là chuỗi'));
    assert.ok(checkPasswordPolicy('short', 'user_01').includes('cần ít nhất 10 ký tự'));

    assert.equal(await verifyPassword('anything', 'khong-hop-le'), false);
    assert.equal(await verifyPassword('anything', 'scrypt$32768$8$1$abc$def'), false);

    assert.equal(leadingZeroBits(Buffer.from([0, 0x1f])), 11);

    const sampleAddr = '0x07a4475c4d3c7c591fbc9b2decc755f14601d224';
    const msg = buildSiweMessage({
      domain: 'localhost:5173',
      address: sampleAddr,
      uri: 'http://localhost:5173',
      chainId: 11155111,
      nonce: 'Xr4M2kQe9TzL0bWc',
      issuedAt: '2026-12-09T08:00:00.000Z',
      expirationTime: '2026-12-09T08:05:00.000Z',
    });
    assert.equal(
      msg,
      [
        'localhost:5173 wants you to sign in with your Ethereum account:',
        getAddress(sampleAddr),
        '',
        'Sign in to Atalier. I accept the Atalier Terms v1 and Data Policy v1.',
        '',
        'URI: http://localhost:5173',
        'Version: 1',
        'Chain ID: 11155111',
        'Nonce: Xr4M2kQe9TzL0bWc',
        'Issued At: 2026-12-09T08:00:00.000Z',
        'Expiration Time: 2026-12-09T08:05:00.000Z',
      ].join('\n'),
    );
  });
});
