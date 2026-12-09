'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Wallet, getAddress } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { base32Decode, totpAt } = require('../src/auth/totp');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'z'.repeat(40);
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

function hasSidCookie(res) {
  return res.headers.getSetCookie().some((c) => c.startsWith('atelier_sid='));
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

async function loginWallet(baseUrl, wallet, { withConsent = false } = {}) {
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
  const body = await verifyRes.json();
  return { res: verifyRes, body };
}

async function enableTwoFactorForCookie(baseUrl, cookie) {
  const setupRes = await fetch(`${baseUrl}/api/me/2fa/setup`, {
    method: 'POST',
    headers: { Origin: ORIGIN, Cookie: cookie },
  });
  assert.equal(setupRes.status, 200);
  const setupBody = await setupRes.json();

  const secretBuf = base32Decode(setupBody.secret);
  const enableStep = Math.floor(Date.now() / 1000 / 30) - 1;
  const enableCode = totpAt(secretBuf, enableStep);

  const enableRes = await fetch(`${baseUrl}/api/me/2fa/enable`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      Cookie: cookie,
    },
    body: JSON.stringify({ code: enableCode }),
  });
  assert.equal(enableRes.status, 200);
  const enableBody = await enableRes.json();
  return {
    secret: setupBody.secret,
    secretBuf,
    user: enableBody.user,
    recoveryCodes: enableBody.recoveryCodes,
  };
}

function wrongTotpCode(secretBuf) {
  const step = Math.floor(Date.now() / 1000 / 30);
  const valid = new Set([
    totpAt(secretBuf, step - 1),
    totpAt(secretBuf, step),
    totpAt(secretBuf, step + 1),
  ]);
  for (const candidate of ['000000', '111111', '222222', '333333', '444444']) {
    if (!valid.has(candidate)) return candidate;
  }
  return '999999';
}

async function waitForAlerts(db, filter, minCount, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const docs = await db.collection(COLLECTIONS.alerts).find(filter).toArray();
    if (docs.length >= minCount) return docs;
    await new Promise((r) => setTimeout(r, 25));
  }
  return db.collection(COLLECTIONS.alerts).find(filter).toArray();
}

describe('Xác thực hai lớp cho tài khoản ví', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({ db: t.db }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Ví đã bật 2FA: ký xong chưa có phiên, nhập đúng mã mới vào được', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const addrLower = wallet.address.toLowerCase();

    const first = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(first.res.status, 200);
    const cookie1 = `atelier_sid=${extractSidCookie(first.res).token}`;

    const enabled = await enableTwoFactorForCookie(baseUrl, cookie1);
    assert.equal(enabled.user.twoFactorEnabled, true);
    assert.equal(enabled.recoveryCodes.length, 8);

    const second = await loginWallet(baseUrl, wallet);
    assert.equal(second.res.status, 200);
    assert.equal(second.body.twoFactorRequired, true);
    assert.equal(typeof second.body.ticket, 'string');
    assert.equal(second.body.expiresInSec, 300);
    assert.equal(hasSidCookie(second.res), false);

    const userDoc = await t.db
      .collection(COLLECTIONS.users)
      .findOne({ kind: 'wallet', address: addrLower });
    assert.ok(userDoc);
    const ticketDoc = await t.db
      .collection(COLLECTIONS.loginTickets)
      .findOne({ userId: userDoc._id });
    assert.ok(ticketDoc);
    assert.equal(ticketDoc.method, 'wallet');

    const badCode = wrongTotpCode(enabled.secretBuf);
    const badRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: second.body.ticket, code: badCode }),
    });
    assert.equal(badRes.status, 401);
    assert.equal((await badRes.json()).error.code, 'TWOFA_INVALID');

    const alerts = await waitForAlerts(
      t.db,
      { type: 'TWOFA_FAILED', 'evidence.address': addrLower },
      1,
    );
    assert.ok(alerts.length >= 1);
    assert.equal(alerts[0].evidence.address, addrLower);
    assert.ok(alerts[0].message.includes(addrLower));

    const loginCode = totpAt(enabled.secretBuf, Math.floor(Date.now() / 1000 / 30));
    const okRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: second.body.ticket, code: loginCode }),
    });
    assert.equal(okRes.status, 200);
    const cookie2 = `atelier_sid=${extractSidCookie(okRes).token}`;
    const okBody = await okRes.json();
    assert.equal(okBody.user.twoFactorEnabled, true);

    const meRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: cookie2 },
    });
    assert.equal(meRes.status, 200);
  });

  it('2. Mã khôi phục đăng nhập ví được đúng một lần', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const first = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(first.res.status, 200);
    const cookie = `atelier_sid=${extractSidCookie(first.res).token}`;
    const enabled = await enableTwoFactorForCookie(baseUrl, cookie);

    const recCode = enabled.recoveryCodes[0];

    const l1 = await loginWallet(baseUrl, wallet);
    assert.equal(l1.res.status, 200);
    const okRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l1.body.ticket, code: recCode }),
    });
    assert.equal(okRes.status, 200);

    const l2 = await loginWallet(baseUrl, wallet);
    assert.equal(l2.res.status, 200);
    const replayRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l2.body.ticket, code: recCode }),
    });
    assert.equal(replayRes.status, 401);
    assert.equal((await replayRes.json()).error.code, 'TWOFA_INVALID');
  });

  it('3. Tắt 2FA của ví cần chữ ký đúng ví và mã; nonce tắt 2FA không đăng nhập được', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const first = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(first.res.status, 200);
    const initialCookie = `atelier_sid=${extractSidCookie(first.res).token}`;
    const enabled = await enableTwoFactorForCookie(baseUrl, initialCookie);

    const loginTicket = await loginWallet(baseUrl, wallet);
    assert.equal(loginTicket.res.status, 200);
    const loginCode = totpAt(enabled.secretBuf, Math.floor(Date.now() / 1000 / 30));
    const login2fa = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: loginTicket.body.ticket, code: loginCode }),
    });
    assert.equal(login2fa.status, 200);
    const sessionCookie = `atelier_sid=${extractSidCookie(login2fa).token}`;

    const ch1Res = await fetch(`${baseUrl}/api/me/2fa/disable/challenge`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sessionCookie },
    });
    assert.equal(ch1Res.status, 200);
    const ch1 = await ch1Res.json();
    assert.ok(typeof ch1.nonce === 'string' && ch1.nonce.length === 16);
    assert.ok(typeof ch1.message === 'string');
    assert.ok(typeof ch1.expiresAt === 'string');
    assert.ok(ch1.message.includes(getAddress(wallet.address)));
    assert.ok(ch1.message.includes('tắt xác thực hai lớp'));

    // Dùng nonce tắt 2FA để gọi /siwe/verify → 401 SIWE_INVALID, không đặt cookie
    const sig1 = await wallet.signMessage(ch1.message);
    const siweTry = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce: ch1.nonce, signature: sig1 }),
    });
    assert.equal(siweTry.status, 401);
    assert.equal((await siweTry.json()).error.code, 'SIWE_INVALID');
    assert.equal(hasSidCookie(siweTry), false);

    // Ví khác ký message của ch1 → 401 SIGNATURE_INVALID
    const otherWallet = Wallet.createRandom();
    const wrongSig = await otherWallet.signMessage(ch1.message);
    const disableCode = totpAt(enabled.secretBuf, Math.floor(Date.now() / 1000 / 30) + 1);
    const wrongWalletRes = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ nonce: ch1.nonce, signature: wrongSig, code: disableCode }),
    });
    assert.equal(wrongWalletRes.status, 401);
    assert.equal((await wrongWalletRes.json()).error.code, 'SIGNATURE_INVALID');

    // Xin challenge mới, ký đúng ví nhưng sai mã → 401 TWOFA_INVALID; dùng lại nonce đó → 401 SIGNATURE_INVALID
    const ch2 = await (
      await fetch(`${baseUrl}/api/me/2fa/disable/challenge`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: sessionCookie },
      })
    ).json();
    const sig2 = await wallet.signMessage(ch2.message);
    const badCode = wrongTotpCode(enabled.secretBuf);
    const wrongCodeRes = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ nonce: ch2.nonce, signature: sig2, code: badCode }),
    });
    assert.equal(wrongCodeRes.status, 401);
    assert.equal((await wrongCodeRes.json()).error.code, 'TWOFA_INVALID');

    const reuseNonceRes = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ nonce: ch2.nonce, signature: sig2, code: disableCode }),
    });
    assert.equal(reuseNonceRes.status, 401);
    assert.equal((await reuseNonceRes.json()).error.code, 'SIGNATURE_INVALID');

    // Xin challenge mới, ký đúng ví và gửi mã đúng → 200, twoFactorEnabled: false
    const ch3 = await (
      await fetch(`${baseUrl}/api/me/2fa/disable/challenge`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: sessionCookie },
      })
    ).json();
    const sig3 = await wallet.signMessage(ch3.message);
    const okDisable = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ nonce: ch3.nonce, signature: sig3, code: disableCode }),
    });
    assert.equal(okDisable.status, 200);
    const okDisableBody = await okDisable.json();
    assert.equal(okDisableBody.user.twoFactorEnabled, false);
  });

  it('4. Vé ví bị chặn nếu tài khoản bị khóa trước khi nhập mã', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const first = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(first.res.status, 200);
    const cookie = `atelier_sid=${extractSidCookie(first.res).token}`;
    const enabled = await enableTwoFactorForCookie(baseUrl, cookie);

    const ticketLogin = await loginWallet(baseUrl, wallet);
    assert.equal(ticketLogin.res.status, 200);

    await t.db.collection(COLLECTIONS.users).updateOne(
      { kind: 'wallet', address: wallet.address.toLowerCase() },
      { $set: { adminLock: { at: new Date(), reason: 'Thử khóa', by: 'test' } } },
    );

    const loginCode = totpAt(enabled.secretBuf, Math.floor(Date.now() / 1000 / 30));
    const lockedRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: ticketLogin.body.ticket, code: loginCode }),
    });
    assert.equal(lockedRes.status, 403);
    assert.equal((await lockedRes.json()).error.code, 'ACCOUNT_LOCKED');
  });

  it('5. Tắt một cách đăng nhập không làm hỏng vé của cách còn lại', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const first = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(first.res.status, 200);
    const cookie = `atelier_sid=${extractSidCookie(first.res).token}`;
    const enabled = await enableTwoFactorForCookie(baseUrl, cookie);

    const noPassApp = await startTestApp({
      db: t.db,
      disabledFeatures: ['passwordLogin'],
    });
    const noWalletApp = await startTestApp({
      db: t.db,
      disabledFeatures: ['walletLogin'],
    });

    try {
      const t1 = await loginWallet(noPassApp.baseUrl, wallet);
      assert.equal(t1.res.status, 200);
      const loginCode = totpAt(enabled.secretBuf, Math.floor(Date.now() / 1000 / 30));
      const ok2fa = await fetch(`${noPassApp.baseUrl}/api/auth/login/2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ ticket: t1.body.ticket, code: loginCode }),
      });
      assert.equal(ok2fa.status, 200);

      const t2 = await loginWallet(baseUrl, wallet);
      assert.equal(t2.res.status, 200);
      const disabled2fa = await fetch(`${noWalletApp.baseUrl}/api/auth/login/2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ ticket: t2.body.ticket, code: enabled.recoveryCodes[0] }),
      });
      assert.equal(disabled2fa.status, 404);
      assert.equal((await disabled2fa.json()).error.code, 'FEATURE_DISABLED');
    } finally {
      await new Promise((resolve) => noPassApp.server.close(resolve));
      await new Promise((resolve) => noWalletApp.server.close(resolve));
    }
  });

  it('6. Sai bộ trường khi tắt 2FA thì báo 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const wFirst = await loginWallet(baseUrl, wallet, { withConsent: true });
    assert.equal(wFirst.res.status, 200);
    const wCookie = `atelier_sid=${extractSidCookie(wFirst.res).token}`;
    const wEnabled = await enableTwoFactorForCookie(baseUrl, wCookie);

    const wWrongBody = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: wCookie,
      },
      body: JSON.stringify({ password: 'SomePassword!2026', code: wEnabled.recoveryCodes[0] }),
    });
    assert.equal(wWrongBody.status, 400);

    const passUser = await registerPasswordUser(baseUrl, 'wallet_test_p1', 'MatKhauTest!2026');
    const pEnabled = await enableTwoFactorForCookie(baseUrl, passUser.cookie);

    const pWrongBody = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: passUser.cookie,
      },
      body: JSON.stringify({
        nonce: 'AbCdEfGh12345678',
        signature: `0x${'11'.repeat(65)}`,
        code: pEnabled.recoveryCodes[0],
      }),
    });
    assert.equal(pWrongBody.status, 400);

    const pChallenge = await fetch(`${baseUrl}/api/me/2fa/disable/challenge`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: passUser.cookie },
    });
    assert.equal(pChallenge.status, 400);
    assert.equal((await pChallenge.json()).error.code, 'WALLET_ACCOUNT_REQUIRED');
  });
});
