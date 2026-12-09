'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'email-test-secret-with-at-least-32-characters-0001';

function extractCookie(res, name = 'atelier_sid') {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const raw of list) {
    if (raw.startsWith(`${name}=`)) {
      return raw.split(';')[0];
    }
  }
  return '';
}

async function startServer({ db, config = {}, emailTransport = null, getNow }) {
  const app = createApp({
    db,
    config: {
      chainId: 11155111,
      trustProxy: false,
      publicOrigin: ORIGIN,
      captchaSecret: CAPTCHA_SECRET,
      captchaDifficulty: 10,
      email: { provider: 'mock', from: 'Atalier <no-reply@example.com>', resendApiKey: '' },
      ...config,
    },
    rateLimits: {
      general: { limit: 500, windowMs: 60_000 },
      auth: { limit: 100, windowMs: 60_000 },
    },
    emailTransport,
    now: getNow,
  });
  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function getSolvedCaptcha(baseUrl, purpose) {
  const res = await fetch(`${baseUrl}/api/auth/captcha?purpose=${purpose}`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const nonce = solveChallenge(data.challenge, data.difficulty);
  return { challenge: data.challenge, nonce };
}

async function registerUser(baseUrl, username, password) {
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
  return { cookie: extractCookie(res), body: await res.json() };
}

describe('Email OTP (KYC mức 1) & Quên mật khẩu', () => {
  let t;
  let server;
  let baseUrl;
  let fakeNow = Date.now();
  const sentEmails = [];

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    ({ server, baseUrl } = await startServer({
      db: t.db,
      emailTransport: async (msg) => sentEmails.push(msg),
      getNow: () => fakeNow,
    }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Tài khoản mật khẩu xác minh OTP 6 số thành công (chế độ mô phỏng) và nhận huy hiệu KYC mức 1', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const { cookie } = await registerUser(baseUrl, 'alice_mail', 'StrongPass123!');

    const reqRes = await fetch(`${baseUrl}/api/me/email/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'Alice@Example.com' }),
    });
    assert.equal(reqRes.status, 200);
    const reqBody = await reqRes.json();
    assert.equal(reqBody.simulated, true);
    assert.equal(reqBody.email, 'alice@example.com');
    assert.match(reqBody.previewCode, /^\d{6}$/);

    // Yêu cầu gửi lại ngay trong 30 giây bị chặn bởi cooldown
    const rapidRes = await fetch(`${baseUrl}/api/me/email/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'alice@example.com' }),
    });
    assert.equal(rapidRes.status, 429);
    assert.equal((await rapidRes.json()).error.code, 'OTP_COOLDOWN');

    // Nhập sai mã OTP trả 400
    const wrongCode = reqBody.previewCode === '000000' ? '111111' : '000000';
    const badRes = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'alice@example.com', code: wrongCode }),
    });
    assert.equal(badRes.status, 400);

    // Nhập đúng mã OTP trả user có emailVerified + kycLevel1Verified
    const okRes = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'alice@example.com', code: reqBody.previewCode }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.email, 'alice@example.com');
    assert.equal(okBody.user.emailVerified, true);
    assert.equal(okBody.user.kycLevel1Verified, true);

    // Dùng lại mã OTP đã tiêu thụ phải thất bại
    const replayRes = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'alice@example.com', code: reqBody.previewCode }),
    });
    assert.equal(replayRes.status, 400);
  });

  it('2. Không cho tài khoản khác chiếm email đã xác minh', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const { cookie } = await registerUser(baseUrl, 'bob_mail', 'StrongPass123!');
    const res = await fetch(`${baseUrl}/api/me/email/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'alice@example.com' }),
    });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error.code, 'EMAIL_IN_USE');
  });

  it('3. Nhập sai OTP 5 lần liên tiếp sẽ tự hủy mã', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const { cookie } = await registerUser(baseUrl, 'carol_mail', 'StrongPass123!');
    const reqBody = await (
      await fetch(`${baseUrl}/api/me/email/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
        body: JSON.stringify({ email: 'carol@example.com' }),
      })
    ).json();
    const wrong = reqBody.previewCode === '999999' ? '888888' : '999999';
    for (let i = 0; i < 4; i += 1) {
      const r = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
        body: JSON.stringify({ email: 'carol@example.com', code: wrong }),
      });
      assert.equal(r.status, 400);
    }
    const r5 = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'carol@example.com', code: wrong }),
    });
    assert.equal(r5.status, 429);
    assert.equal((await r5.json()).error.code, 'OTP_TOO_MANY_ATTEMPTS');

    // Mã đúng lúc này cũng không còn hiệu lực
    const rRight = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'carol@example.com', code: reqBody.previewCode }),
    });
    assert.equal(rRight.status, 400);
  });

  it('4. Tài khoản ví cũng xác minh được KYC mức 1 bằng OTP email', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const wallet = Wallet.createRandom();
    const nonceRes = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ address: wallet.address }),
    });
    const { nonce, message } = await nonceRes.json();
    const signature = await wallet.signMessage(message);
    const verifyRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce, signature, consentTerms: true, consentPrivacy: true }),
    });
    assert.equal(verifyRes.status, 200);
    const cookie = extractCookie(verifyRes);

    const reqBody = await (
      await fetch(`${baseUrl}/api/me/email/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
        body: JSON.stringify({ email: 'walletuser@example.com' }),
      })
    ).json();
    const okRes = await fetch(`${baseUrl}/api/me/email/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ email: 'walletuser@example.com', code: reqBody.previewCode }),
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.user.kycLevel1Verified, true);
  });

  it('5. Quên mật khẩu: token dùng một lần, thu hồi phiên cũ và đổi mật khẩu thành công', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const loginBefore = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_mail', password: 'StrongPass123!' }),
    });
    const oldCookie = extractCookie(loginBefore);

    // Yêu cầu với email chưa tồn tại vẫn trả 200 chung
    const capMiss = await getSolvedCaptcha(baseUrl, 'forgot');
    const missRes = await fetch(`${baseUrl}/api/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ email: 'khongtontai@example.com', captcha: capMiss }),
    });
    assert.equal(missRes.status, 200);
    const missBody = await missRes.json();
    assert.equal(missBody.previewToken, undefined);

    // Yêu cầu với email đã xác minh
    const capHit = await getSolvedCaptcha(baseUrl, 'forgot');
    const hitRes = await fetch(`${baseUrl}/api/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ email: 'alice@example.com', captcha: capHit }),
    });
    assert.equal(hitRes.status, 200);
    const hitBody = await hitRes.json();
    assert.equal(hitBody.message, missBody.message);
    assert.ok(hitBody.previewToken);
    assert.equal(hitBody.previewUrl, `${ORIGIN}/forgot-password#token=${hitBody.previewToken}`);
    const lastResetMail = sentEmails[sentEmails.length - 1];
    assert.ok(lastResetMail.html && lastResetMail.html.includes('Đặt lại mật khẩu'));
    assert.ok(lastResetMail.html.includes(`#token=${hitBody.previewToken}`));

    // Đổi mật khẩu thành công
    const resetRes = await fetch(`${baseUrl}/api/auth/password/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ token: hitBody.previewToken, newPassword: 'NewStrongPass456!' }),
    });
    assert.equal(resetRes.status, 200);

    // Phiên cũ bị thu hồi
    const meOld = await fetch(`${baseUrl}/api/me`, { headers: { Cookie: oldCookie } });
    assert.equal(meOld.status, 401);

    // Dùng lại token cũ thất bại
    const replay = await fetch(`${baseUrl}/api/auth/password/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ token: hitBody.previewToken, newPassword: 'AnotherPass789!' }),
    });
    assert.equal(replay.status, 400);

    // Đăng nhập bằng mật khẩu mới thành công
    const loginAfter = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice_mail', password: 'NewStrongPass456!' }),
    });
    assert.equal(loginAfter.status, 200);
    assert.ok(sentEmails.length >= 2);
  });

  it('6. Chế độ resend trả phản hồi đồng nhất tuyệt đối cho email có và không có tài khoản', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const delivered = [];
    const realSrv = await startServer({
      db: t.db,
      config: {
        email: {
          provider: 'resend',
          from: 'Atalier <no-reply@example.com>',
          resendApiKey: 're_test_key_123456',
        },
      },
      emailTransport: async (msg) => delivered.push(msg),
      getNow: () => fakeNow,
    });
    try {
      const cap1 = await getSolvedCaptcha(realSrv.baseUrl, 'forgot');
      const r1 = await (
        await fetch(`${realSrv.baseUrl}/api/auth/password/forgot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ email: 'alice@example.com', captcha: cap1 }),
        })
      ).json();
      const cap2 = await getSolvedCaptcha(realSrv.baseUrl, 'forgot');
      const r2 = await (
        await fetch(`${realSrv.baseUrl}/api/auth/password/forgot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ email: 'nobody@example.com', captcha: cap2 }),
        })
      ).json();
      assert.deepEqual(r1, r2);
      assert.equal(r1.simulated, false);
      assert.equal(r1.previewToken, undefined);
      assert.equal(delivered.length, 1);
      // Xác nhận chỉ lưu mã băm trong DB, không lưu raw token
      const tokenDoc = await t.db
        .collection(COLLECTIONS.emailTokens)
        .findOne({ email: 'alice@example.com', purpose: 'reset-password' });
      assert.ok(tokenDoc && /^[0-9a-f]{64}$/.test(tokenDoc._id));
    } finally {
      await new Promise((resolve) => realSrv.server.close(resolve));
    }
  });

  it('7. Đăng nhập bằng Email đã xác minh + mật khẩu và từ chối email chưa xác minh', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // alice@example.com đã xác minh từ test trước -> đăng nhập bằng email + mật khẩu mới
    const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'alice@example.com', password: 'NewStrongPass456!' }),
    });
    assert.equal(okLogin.status, 200);
    const okBody = await okLogin.json();
    assert.equal(okBody.user.username, 'alice_mail');
    assert.ok(extractCookie(okLogin));

    // Đăng ký bob với email chưa xác minh -> không thể dùng email đó làm định danh đăng nhập
    const cap = await getSolvedCaptcha(baseUrl, 'register');
    const regBob = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'bob_unverified',
        password: 'BobPassword123!',
        email: 'bob.unverified@example.com',
        consentTerms: true,
        consentPrivacy: true,
        captcha: cap,
      }),
    });
    assert.equal(regBob.status, 201);

    const denyUnverified = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'bob.unverified@example.com', password: 'BobPassword123!' }),
    });
    assert.equal(denyUnverified.status, 401);
  });

  it('8. Đăng nhập không mật khẩu bằng Email OTP: chống dò email, khóa sau 5 lần sai, hỗ trợ 2FA', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // Yêu cầu OTP chế độ resend -> đồng nhất khi email có và không tồn tại
    const delivered = [];
    const realSrv = await startServer({
      db: t.db,
      config: {
        email: {
          provider: 'resend',
          from: 'Atalier <no-reply@example.com>',
          resendApiKey: 're_test_key_123456',
        },
      },
      emailTransport: async (msg) => delivered.push(msg),
      getNow: () => fakeNow,
    });
    try {
      const capHit = await getSolvedCaptcha(realSrv.baseUrl, 'email-login');
      const rHit = await (
        await fetch(`${realSrv.baseUrl}/api/auth/email-login/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ email: 'alice@example.com', captcha: capHit }),
        })
      ).json();
      const capMiss = await getSolvedCaptcha(realSrv.baseUrl, 'email-login');
      const rMiss = await (
        await fetch(`${realSrv.baseUrl}/api/auth/email-login/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ email: 'notfound@example.com', captcha: capMiss }),
        })
      ).json();
      assert.deepEqual(rHit, rMiss);
      assert.equal(rHit.simulated, false);
      assert.equal(rHit.previewCode, undefined);
      assert.equal(delivered.length, 1);

      const match = delivered[0].text.match(/\b(\d{6})\b/);
      assert.ok(match);
      const otpCode = match[1];

      // Nhập sai 5 lần -> lần thứ 5 trả 429 và hủy mã
      for (let i = 1; i <= 5; i += 1) {
        const badRes = await fetch(`${realSrv.baseUrl}/api/auth/email-login/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ email: 'alice@example.com', code: '000000' }),
        });
        assert.equal(badRes.status, i < 5 ? 401 : 429);
      }
      // Ngay cả mã đúng cũ cũng không còn hiệu lực
      const lateTry = await fetch(`${realSrv.baseUrl}/api/auth/email-login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ email: 'alice@example.com', code: otpCode }),
      });
      assert.equal(lateTry.status, 401);

      // Xin mã mới & đăng nhập thành công
      const cap2 = await getSolvedCaptcha(realSrv.baseUrl, 'email-login');
      await fetch(`${realSrv.baseUrl}/api/auth/email-login/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ email: 'alice@example.com', captcha: cap2 }),
      });
      const code2 = delivered[1].text.match(/\b(\d{6})\b/)[1];
      const okRes = await fetch(`${realSrv.baseUrl}/api/auth/email-login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ email: 'alice@example.com', code: code2 }),
      });
      assert.equal(okRes.status, 200);
      assert.equal((await okRes.json()).user.username, 'alice_mail');
      assert.ok(extractCookie(okRes));

      // Kiểm tra luồng 2FA khi đăng nhập Email OTP
      const { generateSecret, totpAt } = require('../src/auth/totp');
      const { encryptSecret, resolveTwoFactorKey } = require('../src/auth/twoFactorCrypto');
      const secretBuf = generateSecret();
      const encKey = resolveTwoFactorKey({ captchaSecret: CAPTCHA_SECRET });
      const userDoc = await t.db.collection(COLLECTIONS.users).findOne({ username: 'alice_mail' });
      await t.db.collection(COLLECTIONS.users).updateOne(
        { _id: userDoc._id },
        {
          $set: {
            twoFactor: {
              enabled: true,
              secretEnc: encryptSecret(encKey, secretBuf, userDoc._id.toHexString()),
              recoveryHashes: [],
              enabledAt: new Date(fakeNow),
            },
          },
        },
      );
      const cap3 = await getSolvedCaptcha(realSrv.baseUrl, 'email-login');
      await fetch(`${realSrv.baseUrl}/api/auth/email-login/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ email: 'alice@example.com', captcha: cap3 }),
      });
      const code3 = delivered[2].text.match(/\b(\d{6})\b/)[1];
      const need2fa = await fetch(`${realSrv.baseUrl}/api/auth/email-login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ email: 'alice@example.com', code: code3 }),
      });
      assert.equal(need2fa.status, 200);
      const need2faBody = await need2fa.json();
      assert.equal(need2faBody.twoFactorRequired, true);
      assert.ok(need2faBody.ticket);

      const totpCode = totpAt(secretBuf, Math.floor(Date.now() / 30_000));
      const finish2fa = await fetch(`${realSrv.baseUrl}/api/auth/login/2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ ticket: need2faBody.ticket, code: totpCode }),
      });
      assert.equal(finish2fa.status, 200);
      assert.equal((await finish2fa.json()).user.username, 'alice_mail');
      assert.ok(extractCookie(finish2fa));
    } finally {
      await new Promise((resolve) => realSrv.server.close(resolve));
    }
  });
});
