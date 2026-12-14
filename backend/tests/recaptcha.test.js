'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const {
  RECAPTCHA_VERIFY_URL,
  createRecaptchaVerifier,
  parseRecaptchaConfig,
  resolveExpectedHostnames,
} = require('../src/auth/recaptcha');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const FAKE_SITE_KEY = '6LeFakeSiteKeyForUnitTesting000000000001';
const FAKE_SECRET_KEY = '6LeFakeSecretKeyForUnitTesting0000000001';
const FAKE_TOKEN = 'fake_recaptcha_response_token_for_testing_0001';
const FAKE_REMOTE_IP = '198.51.100.10';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Google reCAPTCHA v2 (đơn vị: backend/src/auth/recaptcha.js)', () => {
  const fixedNow = Date.parse('2026-12-14T12:00:00.000Z');
  const freshTs = '2026-12-14T11:59:30.000Z';

  it('1. Thành công khi Google trả success:true, đúng hostname và challenge_ts trong vòng 3 phút', async () => {
    const calls = [];
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['atalier.click', 'localhost'],
      now: () => fixedNow,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return jsonResponse({
          success: true,
          challenge_ts: freshTs,
          hostname: 'atalier.click',
        });
      },
    });

    await verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, RECAPTCHA_VERIFY_URL);
    assert.equal(calls[0].init.method, 'POST');
  });

  it('2. Thiếu token, chuỗi rỗng hoặc dài hơn 4000 ký tự → 400 CAPTCHA_REQUIRED', async () => {
    let called = false;
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      fetchImpl: async () => {
        called = true;
        return jsonResponse({ success: true });
      },
    });

    for (const bad of [undefined, null, '', '   ', 'a'.repeat(4001), { challenge: 'x', nonce: '1' }]) {
      await assert.rejects(verifier.verify(bad, { remoteIp: FAKE_REMOTE_IP }), (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.code, 'CAPTCHA_REQUIRED');
        return true;
      });
    }
    assert.equal(called, false);
  });

  it('3. Google trả success:false → 400 CAPTCHA_INVALID', async () => {
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      now: () => fixedNow,
      fetchImpl: async () =>
        jsonResponse({
          success: false,
          'error-codes': ['timeout-or-duplicate'],
        }),
    });

    await assert.rejects(verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.code, 'CAPTCHA_INVALID');
      return true;
    });
  });

  it('4. Sai hostname → 400 CAPTCHA_INVALID', async () => {
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['atalier.click'],
      now: () => fixedNow,
      fetchImpl: async () =>
        jsonResponse({
          success: true,
          challenge_ts: freshTs,
          hostname: 'evil.example.com',
        }),
    });

    await assert.rejects(verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.code, 'CAPTCHA_INVALID');
      return true;
    });
  });

  it('5. challenge_ts cũ hơn 3 phút → 400 CAPTCHA_INVALID', async () => {
    const staleTs = new Date(fixedNow - (3 * 60_000 + 1000)).toISOString();
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      now: () => fixedNow,
      fetchImpl: async () =>
        jsonResponse({
          success: true,
          challenge_ts: staleTs,
          hostname: 'localhost',
        }),
    });

    await assert.rejects(verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 400);
      assert.equal(err.code, 'CAPTCHA_INVALID');
      return true;
    });
  });

  it('6. Lỗi mạng, hết giờ hoặc HTTP khác 200 → 503 CAPTCHA_UNAVAILABLE (fail closed)', async () => {
    const netVerifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      fetchImpl: async () => {
        const err = new Error('timeout');
        err.name = 'TimeoutError';
        throw err;
      },
    });
    await assert.rejects(netVerifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.code, 'CAPTCHA_UNAVAILABLE');
      return true;
    });

    const httpErrVerifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      fetchImpl: async () => jsonResponse({ error: 'bad gateway' }, 502),
    });
    await assert.rejects(httpErrVerifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.code, 'CAPTCHA_UNAVAILABLE');
      return true;
    });
  });

  it('7. error-codes chứa invalid-input-secret → 503 CAPTCHA_UNAVAILABLE', async () => {
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      fetchImpl: async () =>
        jsonResponse({
          success: false,
          'error-codes': ['invalid-input-secret'],
        }),
    });

    await assert.rejects(verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }), (err) => {
      assert.equal(err.status, 503);
      assert.equal(err.code, 'CAPTCHA_UNAVAILABLE');
      return true;
    });
  });

  it('8. Thông báo lỗi và log tuyệt đối không chứa token hay secret', async () => {
    const logs = [];
    const origError = console.error;
    const origWarn = console.warn;
    console.error = (...args) => logs.push(args.join(' '));
    console.warn = (...args) => logs.push(args.join(' '));

    const errors = [];
    try {
      const secretErrVerifier = createRecaptchaVerifier({
        secret: FAKE_SECRET_KEY,
        expectedHostnames: ['localhost'],
        fetchImpl: async () =>
          jsonResponse({ success: false, 'error-codes': ['invalid-input-secret'] }),
      });
      await secretErrVerifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }).catch((e) => errors.push(e));

      const invalidVerifier = createRecaptchaVerifier({
        secret: FAKE_SECRET_KEY,
        expectedHostnames: ['localhost'],
        fetchImpl: async () =>
          jsonResponse({ success: false, 'error-codes': ['invalid-input-response'] }),
      });
      await invalidVerifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }).catch((e) => errors.push(e));

      const netVerifier = createRecaptchaVerifier({
        secret: FAKE_SECRET_KEY,
        expectedHostnames: ['localhost'],
        fetchImpl: async () => {
          throw new Error(`network down for ${FAKE_SECRET_KEY} ${FAKE_TOKEN}`);
        },
      });
      await netVerifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP }).catch((e) => errors.push(e));
    } finally {
      console.error = origError;
      console.warn = origWarn;
    }

    assert.equal(errors.length, 3);
    const allText = [...logs, ...errors.map((e) => e.message)].join('\n');
    assert.equal(allText.includes(FAKE_SECRET_KEY), false);
    assert.equal(allText.includes(FAKE_TOKEN), false);
  });

  it('9. Thân yêu cầu gửi Google có đúng 3 trường secret, response, remoteip', async () => {
    let capturedHeaders = null;
    let capturedBody = null;
    const verifier = createRecaptchaVerifier({
      secret: FAKE_SECRET_KEY,
      expectedHostnames: ['localhost'],
      now: () => fixedNow,
      fetchImpl: async (_url, init) => {
        capturedHeaders = init.headers;
        capturedBody = init.body;
        return jsonResponse({ success: true, challenge_ts: freshTs, hostname: 'localhost' });
      },
    });

    await verifier.verify(FAKE_TOKEN, { remoteIp: FAKE_REMOTE_IP });
    assert.equal(capturedHeaders['Content-Type'], 'application/x-www-form-urlencoded');
    const params = new URLSearchParams(capturedBody);
    assert.deepEqual([...params.keys()].sort(), ['remoteip', 'response', 'secret']);
    assert.equal(params.get('secret'), FAKE_SECRET_KEY);
    assert.equal(params.get('response'), FAKE_TOKEN);
    assert.equal(params.get('remoteip'), FAKE_REMOTE_IP);
  });

  it('10. parseRecaptchaConfig kiểm tra cặp khóa, định dạng (không lộ giá trị) và hostname theo NODE_ENV', () => {
    const e1 = [];
    const rEmpty = parseRecaptchaConfig({}, 'https://atalier.click', e1);
    assert.equal(e1.length, 0);
    assert.equal(rEmpty.captchaProvider, 'pow');

    const e2 = [];
    parseRecaptchaConfig({ RECAPTCHA_SITE_KEY: FAKE_SITE_KEY }, 'https://atalier.click', e2);
    assert.equal(e2.length, 1);
    assert.equal(e2[0].includes(FAKE_SITE_KEY), false);

    const e3 = [];
    parseRecaptchaConfig(
      { RECAPTCHA_SITE_KEY: 'too_short_bad!', RECAPTCHA_SECRET_KEY: 'also_bad!' },
      'https://atalier.click',
      e3,
    );
    assert.equal(e3.length, 2);
    assert.equal(e3.join('\n').includes('too_short_bad!'), false);
    assert.equal(e3.join('\n').includes('also_bad!'), false);

    const e4 = [];
    const rProd = parseRecaptchaConfig(
      {
        NODE_ENV: 'production',
        RECAPTCHA_SITE_KEY: FAKE_SITE_KEY,
        RECAPTCHA_SECRET_KEY: FAKE_SECRET_KEY,
      },
      'https://atalier.click',
      e4,
    );
    assert.equal(e4.length, 0);
    assert.equal(rProd.captchaProvider, 'recaptcha');
    assert.deepEqual([...rProd.recaptcha.expectedHostnames], ['atalier.click']);

    const devHosts = resolveExpectedHostnames('https://atalier.click', 'development');
    assert.ok(devHosts.includes('atalier.click'));
    assert.ok(devHosts.includes('localhost'));
    assert.ok(devHosts.includes('127.0.0.1'));
  });
});

describe('Google reCAPTCHA v2 (tích hợp qua createApp + WAF)', () => {
  let t;
  let server;
  let baseUrl;
  let nextRecaptchaOk = true;
  const verifyCalls = [];

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        mode: 'IPS',
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'recaptcha-integration-secret-at-least-32-chars-01',
        captchaProvider: 'recaptcha',
        recaptcha: {
          siteKey: FAKE_SITE_KEY,
          secretKey: FAKE_SECRET_KEY,
          expectedHostnames: ['localhost', '127.0.0.1'],
        },
        email: { provider: 'mock', from: 'Atalier <no-reply@example.com>', resendApiKey: '' },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        auth: { limit: 100, windowMs: 60_000 },
      },
      recaptchaFetcher: async (url, init) => {
        verifyCalls.push({ url, body: init.body });
        if (!nextRecaptchaOk) {
          return jsonResponse({ success: false, 'error-codes': ['invalid-input-response'] });
        }
        return jsonResponse({
          success: true,
          challenge_ts: new Date().toISOString(),
          hostname: 'localhost',
        });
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

  it('11. GET /api/config trả captcha.provider + siteKey (không có secret) và GET /api/auth/captcha trả 409', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const cfgRes = await fetch(`${baseUrl}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfgBody = await cfgRes.json();
    assert.deepEqual(cfgBody.captcha, {
      provider: 'recaptcha',
      siteKey: FAKE_SITE_KEY,
    });
    assert.equal(JSON.stringify(cfgBody).includes(FAKE_SECRET_KEY), false);

    const capRes = await fetch(`${baseUrl}/api/auth/captcha?purpose=register`);
    assert.equal(capRes.status, 409);
    assert.equal((await capRes.json()).error.code, 'CAPTCHA_PROVIDER_RECAPTCHA');
  });

  it('12. Đăng ký thiếu token bị từ chối; có token hợp lệ thì tạo tài khoản thành công', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noCap = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'recap_user',
        password: 'StrongPass123!',
        consentTerms: true,
        consentPrivacy: true,
      }),
    });
    assert.equal(noCap.status, 400);
    assert.equal((await noCap.json()).error.code, 'CAPTCHA_REQUIRED');

    nextRecaptchaOk = true;
    const okReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'recap_user',
        password: 'StrongPass123!',
        consentTerms: true,
        consentPrivacy: true,
        captcha: FAKE_TOKEN,
      }),
    });
    assert.equal(okReg.status, 201);
  });

  it('13. Đăng nhập sai 3 lần thì lần 4 đòi token; thân có token giả dài 1500 ký tự không bị WAF chặn hay cảnh báo', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // 3 lần sai đầu không cần captcha
    for (let i = 0; i < 3; i += 1) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username: 'recap_user', password: 'WrongPassword1!' }),
      });
      assert.equal(r.status, 401);
    }

    // Lần 4 thiếu token → 400 CAPTCHA_REQUIRED
    const r4NoCap = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username: 'recap_user', password: 'StrongPass123!' }),
    });
    assert.equal(r4NoCap.status, 400);
    assert.equal((await r4NoCap.json()).error.code, 'CAPTCHA_REQUIRED');

    // Lần 4 kèm token giả dài 1500 ký tự dạng A-Z a-z 0-9 - _ → không bị WAF chặn (IPS), đăng nhập thành công
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let longToken = '';
    for (let i = 0; i < 1500; i += 1) {
      longToken += alphabet[i % alphabet.length];
    }
    assert.equal(longToken.length, 1500);

    nextRecaptchaOk = true;
    const r4Ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'recap_user',
        password: 'StrongPass123!',
        captcha: longToken,
      }),
    });
    assert.equal(r4Ok.status, 200);

    const wafAlerts = await t.db
      .collection(COLLECTIONS.alerts)
      .countDocuments({ type: { $regex: /^WAF_/ } });
    assert.equal(wafAlerts, 0);
  });

  it('14. Quên mật khẩu đòi token reCAPTCHA', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noCap = await fetch(`${baseUrl}/api/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ email: 'recap@example.com' }),
    });
    assert.equal(noCap.status, 400);
    assert.equal((await noCap.json()).error.code, 'CAPTCHA_REQUIRED');

    nextRecaptchaOk = true;
    const withCap = await fetch(`${baseUrl}/api/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ email: 'recap@example.com', captcha: FAKE_TOKEN }),
    });
    assert.equal(withCap.status, 200);
  });
});
