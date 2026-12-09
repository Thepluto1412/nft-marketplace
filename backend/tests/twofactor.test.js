'use strict';

const crypto = require('node:crypto');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const {
  base32Encode,
  base32Decode,
  totpAt,
  verifyTotp,
} = require('../src/auth/totp');
const { encryptSecret, decryptSecret } = require('../src/auth/twoFactorCrypto');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'y'.repeat(40);
const MY_NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';

async function startTestApp({ db }) {
  const config = {
    chainId: 11155111,
    trustProxy: false,
    myNftAddress: MY_NFT,
    marketAddress: MARKET,
    publicOrigin: ORIGIN,
    captchaSecret: CAPTCHA_SECRET,
    captchaDifficulty: 8,
    mode: 'IDS',
    disabledFeatures: [],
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

async function waitForAlerts(db, filter, minCount, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const docs = await db.collection(COLLECTIONS.alerts).find(filter).toArray();
    if (docs.length >= minCount) return docs;
    await new Promise((r) => setTimeout(r, 25));
  }
  return db.collection(COLLECTIONS.alerts).find(filter).toArray();
}

describe('Xác thực hai lớp (2FA / TOTP)', () => {
  let t;
  let server;
  let baseUrl;

  const alicePass = 'AliceMatKhau!2026';
  let aliceCookie;
  let aliceSecretB32;
  let aliceRecoveryCodes;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startTestApp({ db: t.db }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Vector RFC 6238 (SHA-1) khớp ở 59s và 1111111109s', () => {
    const secret = Buffer.from('12345678901234567890', 'ascii');
    assert.equal(totpAt(secret, Math.floor(59 / 30), 6), '287082');
    assert.equal(totpAt(secret, Math.floor(1111111109 / 30), 6), '081804');

    const ok = verifyTotp(secret, '287082', { now: 59 * 1000, window: 0, lastUsedStep: -1 });
    assert.deepEqual(ok, { ok: true, step: 1 });
    const replay = verifyTotp(secret, '287082', { now: 59 * 1000, window: 0, lastUsedStep: 1 });
    assert.deepEqual(replay, { ok: false });
  });

  it('2. Base32 và mã hóa AES-256-GCM khứ hồi; sửa ciphertext hoặc sai userId đều ném lỗi', () => {
    const raw = crypto.randomBytes(20);
    const b32 = base32Encode(raw);
    const spaced = b32.toLowerCase().replace(/(.{4})/g, '$1 ').trim();
    assert.deepEqual(base32Decode(spaced), raw);
    assert.throws(() => base32Decode('ABCD!123'));

    const key = crypto.randomBytes(32);
    const enc = encryptSecret(key, raw, 'user_1');
    assert.deepEqual(decryptSecret(key, enc, 'user_1'), raw);
    assert.throws(() => decryptSecret(key, enc, 'user_2'));

    const parts = enc.split('.');
    const last = parts[3];
    const flipped = (last[0] === 'A' ? 'B' : 'A') + last.slice(1);
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${flipped}`;
    assert.throws(() => decryptSecret(key, tampered, 'user_1'));
  });

  it('3. Luồng đầy đủ: đăng ký → setup → enable → đăng xuất → login không Set-Cookie → /login/2fa', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const reg = await registerPasswordUser(baseUrl, 'alice_01', alicePass);
    aliceCookie = reg.cookie;
    assert.equal(reg.user.twoFactorEnabled, false);

    const setupRes = await fetch(`${baseUrl}/api/me/2fa/setup`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(setupRes.status, 200);
    const setupBody = await setupRes.json();
    assert.ok(typeof setupBody.secret === 'string' && setupBody.secret.length >= 16);
    assert.ok(setupBody.otpauthUrl.startsWith('otpauth://totp/Atalier:alice_01?'));
    assert.ok(Number.isInteger(setupBody.qr.size) && setupBody.qr.size > 0);
    assert.equal(setupBody.qr.modules.length, setupBody.qr.size);
    aliceSecretB32 = setupBody.secret;

    const secretBuf = base32Decode(aliceSecretB32);
    const enableStep = Math.floor(Date.now() / 1000 / 30) - 1;
    const enableCode = totpAt(secretBuf, enableStep);

    const enableRes = await fetch(`${baseUrl}/api/me/2fa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ code: enableCode }),
    });
    assert.equal(enableRes.status, 200);
    const enableBody = await enableRes.json();
    assert.equal(enableBody.user.twoFactorEnabled, true);
    assert.equal(enableBody.recoveryCodes.length, 8);
    aliceRecoveryCodes = enableBody.recoveryCodes;

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(logoutRes.status, 204);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_01', password: alicePass }),
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.getSetCookie().length, 0);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.twoFactorRequired, true);
    assert.ok(typeof loginBody.ticket === 'string' && loginBody.ticket.length >= 20);
    assert.equal(loginBody.expiresInSec, 300);

    const bad2fa = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: loginBody.ticket, code: '000000' }),
    });
    assert.equal(bad2fa.status, 401);
    assert.equal((await bad2fa.json()).error.code, 'TWOFA_INVALID');

    const loginStep = Math.floor(Date.now() / 1000 / 30);
    const validCode = totpAt(secretBuf, loginStep);
    const ok2fa = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: loginBody.ticket, code: validCode }),
    });
    assert.equal(ok2fa.status, 200);
    const { token } = extractSidCookie(ok2fa);
    aliceCookie = `atelier_sid=${token}`;
    const okBody = await ok2fa.json();
    assert.equal(okBody.user.twoFactorEnabled, true);

    const meRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.twoFactorEnabled, true);
  });

  it('4. Chống dùng lại mã TOTP ở ticket mới, mã khôi phục chỉ dùng 1 lần, ticket hết hạn → 401', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const secretBuf = base32Decode(aliceSecretB32);
    const aliceDoc = await t.db.collection(COLLECTIONS.users).findOne({ username: 'alice_01' });
    const usedCode = totpAt(secretBuf, aliceDoc.twoFactor.lastUsedStep);

    // Xin ticket mới bằng mật khẩu và thử dùng lại mã TOTP vừa dùng
    const l1 = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'alice_01', password: alicePass }),
      })
    ).json();

    const replayRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l1.ticket, code: usedCode }),
    });
    assert.equal(replayRes.status, 401);
    assert.equal((await replayRes.json()).error.code, 'TWOFA_INVALID');

    // Dùng mã khôi phục lần 1 → thành công
    const recCode = aliceRecoveryCodes[0];
    const recOk = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l1.ticket, code: recCode }),
    });
    assert.equal(recOk.status, 200);
    aliceCookie = `atelier_sid=${extractSidCookie(recOk).token}`;

    // Dùng lại cùng mã khôi phục ở ticket mới → 401
    const l2 = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'alice_01', password: alicePass }),
      })
    ).json();

    const recReplay = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l2.ticket, code: recCode }),
    });
    assert.equal(recReplay.status, 401);
    assert.equal((await recReplay.json()).error.code, 'TWOFA_INVALID');

    // Sửa expiresAt của ticket l2 về quá khứ → 401 TWOFA_TICKET_EXPIRED
    const ticketHash = crypto.createHash('sha256').update(l2.ticket, 'utf8').digest('hex');
    await t.db
      .collection(COLLECTIONS.loginTickets)
      .updateOne({ _id: ticketHash }, { $set: { expiresAt: new Date(Date.now() - 5000) } });

    const expiredRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l2.ticket, code: aliceRecoveryCodes[1] }),
    });
    assert.equal(expiredRes.status, 401);
    assert.equal((await expiredRes.json()).error.code, 'TWOFA_TICKET_EXPIRED');
  });

  it('5. Tắt 2FA: sai mật khẩu → 401; đúng mật khẩu + mã → twoFactorEnabled: false', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const secretBuf = base32Decode(aliceSecretB32);
    const disableStep = Math.floor(Date.now() / 1000 / 30) + 1;
    const disableCode = totpAt(secretBuf, disableStep);

    const badPass = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ password: 'SaiMatKhau!999', code: disableCode }),
    });
    assert.equal(badPass.status, 401);
    assert.equal((await badPass.json()).error.code, 'INVALID_CREDENTIALS');

    const okDisable = await fetch(`${baseUrl}/api/me/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ password: alicePass, code: disableCode }),
    });
    assert.equal(okDisable.status, 200);
    const body = await okDisable.json();
    assert.equal(body.user.twoFactorEnabled, false);
  });

  it('6. 5 lần sai mã 2FA → 429 TWOFA_LOCKED và cảnh báo BRUTE_FORCE sid BF-2fa', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const bobPass = 'BobMatKhau!2026';
    const bob = await registerPasswordUser(baseUrl, 'bob_02', bobPass);
    const setupRes = await fetch(`${baseUrl}/api/me/2fa/setup`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: bob.cookie },
    });
    const { secret } = await setupRes.json();
    const secretBuf = base32Decode(secret);
    const enableCode = totpAt(secretBuf, Math.floor(Date.now() / 1000 / 30) - 1);
    const enableRes = await fetch(`${baseUrl}/api/me/2fa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: bob.cookie,
      },
      body: JSON.stringify({ code: enableCode }),
    });
    assert.equal(enableRes.status, 200);

    const l1 = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'bob_02', password: bobPass }),
      })
    ).json();

    for (let i = 0; i < 5; i += 1) {
      const r = await fetch(`${baseUrl}/api/auth/login/2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ ticket: l1.ticket, code: '000000' }),
      });
      assert.equal(r.status, 401);
      assert.equal((await r.json()).error.code, 'TWOFA_INVALID');
    }

    const bfAlerts = await waitForAlerts(t.db, { type: 'BRUTE_FORCE', sid: 'BF-2fa' }, 1);
    assert.equal(bfAlerts.length, 1);
    assert.equal(bfAlerts[0].action, 'locked');

    const l2 = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'bob_02', password: bobPass }),
      })
    ).json();

    const validCode = totpAt(secretBuf, Math.floor(Date.now() / 1000 / 30));
    const lockedRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ ticket: l2.ticket, code: validCode }),
    });
    assert.equal(lockedRes.status, 429);
    assert.ok(lockedRes.headers.get('retry-after'));
    assert.equal((await lockedRes.json()).error.code, 'TWOFA_LOCKED');
  });

  it('7. Tài khoản ví gọi setup → 200, nhãn otpauth là địa chỉ rút gọn', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wallet = Wallet.createRandom();
    const nonceBody = await (
      await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ address: wallet.address }),
      })
    ).json();
    const signature = await wallet.signMessage(nonceBody.message);
    const verifyRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        nonce: nonceBody.nonce,
        signature,
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const walletCookie = `atelier_sid=${extractSidCookie(verifyRes).token}`;

    const res = await fetch(`${baseUrl}/api/me/2fa/setup`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: walletCookie },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const addr = wallet.address.toLowerCase();
    assert.ok(body.otpauthUrl.startsWith('otpauth://totp/Atalier:'));
    assert.ok(body.otpauthUrl.includes(`${addr.slice(0, 6)}...${addr.slice(-4)}`));
  });

  it('8. Đăng nhập sai mật khẩu sinh cảnh báo LOGIN_FAILED và không cảnh báo nào chứa mật khẩu', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const leakedAttempt = 'MatKhauBiMatKhongDuocLo!77';
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_01', password: leakedAttempt }),
    });
    assert.equal(res.status, 401);

    const loginAlerts = await waitForAlerts(t.db, { type: 'LOGIN_FAILED', sid: 'AUTH-password' }, 1);
    assert.ok(loginAlerts.length >= 1);
    assert.equal(loginAlerts[0].evidence.username, 'alice_01');

    const allAlerts = await t.db.collection(COLLECTIONS.alerts).find({}).toArray();
    for (const a of allAlerts) {
      assert.ok(!JSON.stringify(a).includes(leakedAttempt));
    }
  });
});
