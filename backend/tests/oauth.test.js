'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { safeNextPath } = require('../src/auth/oauth');
const { hashToken } = require('../src/auth/sessions');
const { generateSecret, totpAt } = require('../src/auth/totp');
const { encryptSecret, resolveTwoFactorKey } = require('../src/auth/twoFactorCrypto');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'oauth-test-secret-with-at-least-32-characters-001';

function getCookiesMap(res) {
  const map = {};
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const raw of list) {
    const pair = raw.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) map[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return map;
}

function makeJwt(payload) {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${h}.${p}.sig`;
}

describe('Đăng nhập liên kết OAuth 2.0 (Google & GitHub)', () => {
  let t;
  let server;
  let baseUrl;
  let lastGoogleNonce = null;
  let lastGitHubTokenBody = null;
  let nextGitHubEmails = null;
  let nextTokenError = null;
  let nextTokenThrow = null;
  let nextProfile = {
    google: { sub: 'g-sub-1', email: 'guser@example.com', email_verified: true, name: 'Google User' },
    github: { id: 9001, login: 'ghuser', name: 'GitHub User', email: 'ghuser@example.com' },
  };

  async function mockOAuthFetcher(url, init) {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      if (nextTokenError) {
        const errSpec = nextTokenError;
        nextTokenError = null;
        return new Response(JSON.stringify(errSpec.body), {
          status: errSpec.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          access_token: 'fake-google-access-token',
          id_token: makeJwt({ nonce: lastGoogleNonce, aud: 'google-client-id' }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify(nextProfile.google), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.startsWith('https://github.com/login/oauth/access_token')) {
      lastGitHubTokenBody = typeof init?.body === 'string' ? init.body : '';
      if (nextTokenThrow) {
        const toThrow = nextTokenThrow;
        nextTokenThrow = null;
        throw toThrow;
      }
      if (nextTokenError) {
        const errSpec = nextTokenError;
        nextTokenError = null;
        return new Response(JSON.stringify(errSpec.body), {
          status: errSpec.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ access_token: 'fake-github-access-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user') {
      return new Response(JSON.stringify(nextProfile.github), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user/emails') {
      const list = nextGitHubEmails ?? [
        { email: nextProfile.github.email, primary: true, verified: true },
      ];
      return new Response(JSON.stringify(list), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  }

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: CAPTCHA_SECRET,
        captchaDifficulty: 10,
        oauth: {
          google: { clientId: 'google-client-id', clientSecret: 'fake-google-secret-value' },
          github: { clientId: 'github-client-id', clientSecret: 'fake-github-secret-value' },
        },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        auth: { limit: 100, windowMs: 60_000 },
        oauth: { limit: 100, windowMs: 60_000 },
        oauthSignup: { limit: 100, windowMs: 60_000 },
      },
      oauthFetcher: mockOAuthFetcher,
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

  it('1. Chặn callback sai state hoặc thiếu cookie chống Login CSRF', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/auth/oauth/google/callback?state=fake&code=123`, {
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location') || '', /oauth_error=invalid_state/);
  });

  it('2. Đăng nhập Google lần đầu: kiểm state/PKCE/nonce, xác nhận điều khoản, đăng nhập lại không tạo trùng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const startRes = await fetch(`${baseUrl}/api/auth/oauth/google/start?mode=login&next=/explore`, {
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const authUrl = new URL(startRes.headers.get('location'));
    assert.equal(authUrl.hostname, 'accounts.google.com');
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
    const state = authUrl.searchParams.get('state');
    lastGoogleNonce = authUrl.searchParams.get('nonce');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;
    assert.ok(state && lastGoogleNonce && bindCookie);

    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/google/callback?state=${encodeURIComponent(state)}&code=ok-code`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth_consent=1/);
    const pendingCookie = getCookiesMap(cbRes).atelier_oauth_pending;
    assert.ok(pendingCookie);

    // Hoàn tất đồng ý điều khoản
    const finishRes = await fetch(`${baseUrl}/api/auth/oauth/complete-signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: `atelier_oauth_pending=${pendingCookie}`,
      },
      body: JSON.stringify({ consentTerms: true, consentPrivacy: true }),
    });
    assert.equal(finishRes.status, 201);
    const finishBody = await finishRes.json();
    assert.equal(finishBody.user.kind, 'oauth');
    assert.equal(finishBody.user.isAdmin, false);
    assert.equal(finishBody.user.emailVerified, true);
    assert.equal(finishBody.user.oauthProviders.google.linked, true);
    const sid = getCookiesMap(finishRes).atelier_sid;
    assert.ok(sid);

    // Không cho gỡ phương thức đăng nhập duy nhất của tài khoản OAuth
    const unlinkFail = await fetch(`${baseUrl}/api/me/oauth/google`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
    });
    assert.equal(unlinkFail.status, 409);
    assert.equal((await unlinkFail.json()).error.code, 'LAST_LOGIN_METHOD');

    // Dùng lại state cũ phải bị từ chối
    const replayCb = await fetch(
      `${baseUrl}/api/auth/oauth/google/callback?state=${encodeURIComponent(state)}&code=ok-code`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.match(replayCb.headers.get('location'), /oauth_error=invalid_state/);
  });

  it('3. Liên kết (qua POST /api/me/oauth/:provider/link + PKCE) và gỡ liên kết GitHub vào tài khoản mật khẩu', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const capRes = await (await fetch(`${baseUrl}/api/auth/captcha?purpose=register`)).json();
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'pw_oauth_user',
        password: 'StrongPass123!',
        consentTerms: true,
        consentPrivacy: true,
        captcha: { challenge: capRes.challenge, nonce: solveChallenge(capRes.challenge, capRes.difficulty) },
      }),
    });
    assert.equal(regRes.status, 201);
    const sid = getCookiesMap(regRes).atelier_sid;

    // 5.3: GET /:provider/start?mode=link bị chặn 400
    const oldLinkStart = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=link&next=/account`, {
      redirect: 'manual',
      headers: { Cookie: `atelier_sid=${sid}` },
    });
    assert.equal(oldLinkStart.status, 400);

    // Liên kết hợp lệ qua POST /api/me/oauth/github/link
    const linkRes = await fetch(`${baseUrl}/api/me/oauth/github/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
      body: JSON.stringify({ next: '/account?tab=bao-mat' }),
    });
    assert.equal(linkRes.status, 200);
    const linkBody = await linkRes.json();
    const authUrl = new URL(linkBody.url);
    assert.equal(authUrl.hostname, 'github.com');
    // 5.4: PKCE S256 cho GitHub
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(authUrl.searchParams.get('code_challenge'));
    const state = authUrl.searchParams.get('state');
    const bindCookie = getCookiesMap(linkRes).atelier_oauth_bind;
    assert.ok(state && bindCookie);

    lastGitHubTokenBody = null;
    // Giả lập trình duyệt chỉ gửi cookie bind SameSite=Lax (không gửi atelier_sid SameSite=Strict)
    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state)}&code=gh-code`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth_linked=github/);
    // 5.4: yêu cầu đổi mã GitHub phải gửi kèm code_verifier
    const tokenParams = new URLSearchParams(lastGitHubTokenBody || '');
    assert.ok(tokenParams.get('code_verifier'));

    const meBody = await (
      await fetch(`${baseUrl}/api/me`, { headers: { Cookie: `atelier_sid=${sid}` } })
    ).json();
    assert.equal(meBody.user.oauthProviders.github.linked, true);

    // Gỡ liên kết thành công vì vẫn còn mật khẩu
    const delRes = await fetch(`${baseUrl}/api/me/oauth/github`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
    });
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).user.oauthProviders.github, undefined);
  });

  it('4. Chặn tự gộp tài khoản nếu email đã được tài khoản khác xác minh', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    nextProfile.github = { id: 9002, login: 'dupuser', name: 'Dup User', email: 'guser@example.com' };
    nextGitHubEmails = null;
    const startRes = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=login`, {
      redirect: 'manual',
    });
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;

    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state)}&code=gh-dup`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth_error=email_exists/);
  });

  it('5. (5.1) Không tạo tài khoản khi chưa đồng ý điều khoản: từ chối consent=1 và luôn đi qua pending-signup', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    nextProfile.github = { id: 9010, login: 'newgh51', name: 'New GH 51', email: 'newgh51@example.com' };
    nextGitHubEmails = null;

    // Gọi start kèm consent=1 bị từ chối ngay (400)
    const badStart = await fetch(`${baseUrl}/api/auth/oauth/github/start?consent=1`, {
      redirect: 'manual',
    });
    assert.equal(badStart.status, 400);

    // Kể cả có bản ghi state mang consentAccepted: true trong DB, callback vẫn không tự tạo tài khoản mà chuyển pending-signup
    const startRes = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=login`, {
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;
    await t.db
      .collection(COLLECTIONS.oauthStates)
      .updateOne({ _id: hashToken(state) }, { $set: { consentAccepted: true } });

    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state)}&code=gh-51`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location') || '', /oauth_consent=1/);
    assert.equal(getCookiesMap(cbRes).atelier_sid, undefined);
    const created = await t.db.collection(COLLECTIONS.users).findOne({ 'oauth.github.sub': '9010' });
    assert.equal(created, null);
  });

  it('6. (5.2) Quyền quản trị chỉ có khi đăng nhập bằng ví; chặn OAuth cho ví chủ sàn', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const adminWallet = Wallet.createRandom();
    const adminAddr = adminWallet.address.toLowerCase();
    await t.db.collection(COLLECTIONS.chainState).updateOne(
      { _id: 'market' },
      { $set: { owner: adminAddr } },
      { upsert: true },
    );

    // Đăng nhập ví chủ sàn qua SIWE → isAdmin: true và gọi được route quản trị
    const nonceRes = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ address: adminWallet.address }),
    });
    const { nonce, message } = await nonceRes.json();
    const signature = await adminWallet.signMessage(message);
    const verifyRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ nonce, signature, consentTerms: true, consentPrivacy: true }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.user.isAdmin, true);
    const adminWalletSid = getCookiesMap(verifyRes).atelier_sid;

    const okAdmin = await fetch(`${baseUrl}/api/admin/security/summary`, {
      headers: { Cookie: `atelier_sid=${adminWalletSid}` },
    });
    assert.equal(okAdmin.status, 200);

    // Không cho liên kết OAuth với tài khoản chủ sàn → 403 OAUTH_ADMIN_NOT_ALLOWED
    const linkAdminRes = await fetch(`${baseUrl}/api/me/oauth/google/link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: `atelier_sid=${adminWalletSid}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(linkAdminRes.status, 403);
    assert.equal((await linkAdminRes.json()).error.code, 'OAUTH_ADMIN_NOT_ALLOWED');

    // Chèn liên kết OAuth cũ thẳng vào DB của chủ sàn → đăng nhập OAuth bị từ chối
    const adminDoc = await t.db
      .collection(COLLECTIONS.users)
      .findOne({ kind: 'wallet', address: adminAddr });
    await t.db.collection(COLLECTIONS.users).updateOne(
      { _id: adminDoc._id },
      { $set: { 'oauth.google': { sub: 'g-admin-legacy', email: 'admin@example.com', linkedAt: new Date() } } },
    );
    nextProfile.google = {
      sub: 'g-admin-legacy',
      email: 'admin@example.com',
      email_verified: true,
      name: 'Admin Legacy',
    };
    const startRes = await fetch(`${baseUrl}/api/auth/oauth/google/start?mode=login`, {
      redirect: 'manual',
    });
    const authUrl = new URL(startRes.headers.get('location'));
    const state = authUrl.searchParams.get('state');
    lastGoogleNonce = authUrl.searchParams.get('nonce');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;
    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/google/callback?state=${encodeURIComponent(state)}&code=ok-admin`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location') || '', /oauth_error=admin_not_allowed/);
    assert.equal(getCookiesMap(cbRes).atelier_sid, undefined);

    // Phiên có method khác 'wallet' (ví dụ 'oauth') hoặc phiên cũ không có method → 403 trên route quản trị
    const fakeOAuthToken = 'A'.repeat(43);
    const fakeLegacyToken = 'B'.repeat(43);
    await t.db.collection(COLLECTIONS.sessions).insertMany([
      {
        _id: hashToken(fakeOAuthToken),
        userId: adminDoc._id,
        method: 'oauth',
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      },
      {
        _id: hashToken(fakeLegacyToken),
        userId: adminDoc._id,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    ]);

    const oauthAdminReq = await fetch(`${baseUrl}/api/admin/security/summary`, {
      headers: { Cookie: `atelier_sid=${fakeOAuthToken}` },
    });
    assert.equal(oauthAdminReq.status, 403);

    const legacyAdminReq = await fetch(`${baseUrl}/api/admin/security/summary`, {
      headers: { Cookie: `atelier_sid=${fakeLegacyToken}` },
    });
    assert.equal(legacyAdminReq.status, 403);

    const meOAuth = await (
      await fetch(`${baseUrl}/api/me`, { headers: { Cookie: `atelier_sid=${fakeOAuthToken}` } })
    ).json();
    assert.equal(meOAuth.user.isAdmin, false);
  });

  it('7. (5.3) Liên kết khi đã bật 2FA bắt buộc xác minh mã TOTP và đếm lần sai', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const capRes = await (await fetch(`${baseUrl}/api/auth/captcha?purpose=register`)).json();
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        username: 'user_2fa_link',
        password: 'StrongPass123!',
        consentTerms: true,
        consentPrivacy: true,
        captcha: { challenge: capRes.challenge, nonce: solveChallenge(capRes.challenge, capRes.difficulty) },
      }),
    });
    assert.equal(regRes.status, 201);
    const sid = getCookiesMap(regRes).atelier_sid;

    // Bật 2FA cho user
    const secretBuf = generateSecret();
    const encKey = resolveTwoFactorKey({ captchaSecret: CAPTCHA_SECRET });
    const userDoc = await t.db.collection(COLLECTIONS.users).findOne({ username: 'user_2fa_link' });
    await t.db.collection(COLLECTIONS.users).updateOne(
      { _id: userDoc._id },
      {
        $set: {
          twoFactor: {
            enabled: true,
            secretEnc: encryptSecret(encKey, secretBuf, userDoc._id.toHexString()),
            recoveryHashes: [],
            enabledAt: new Date(),
          },
        },
      },
    );

    // Thiếu mã → 400 TWOFA_REQUIRED
    const noCodeRes = await fetch(`${baseUrl}/api/me/oauth/github/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
      body: JSON.stringify({}),
    });
    assert.equal(noCodeRes.status, 400);
    assert.equal((await noCodeRes.json()).error.code, 'TWOFA_REQUIRED');

    // Sai mã → 401 TWOFA_INVALID và ghi nhận lần sai
    const validCode = totpAt(secretBuf, Math.floor(Date.now() / 30_000));
    const wrongCode = validCode === '000000' ? '111111' : '000000';
    const badCodeRes = await fetch(`${baseUrl}/api/me/oauth/github/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
      body: JSON.stringify({ code: wrongCode }),
    });
    assert.equal(badCodeRes.status, 401);
    assert.equal((await badCodeRes.json()).error.code, 'TWOFA_INVALID');
    const afterFail = await t.db.collection(COLLECTIONS.users).findOne({ _id: userDoc._id });
    assert.equal(afterFail.twoFactor.failures.length, 1);

    // Đúng mã → 200 kèm url có state
    const okRes = await fetch(`${baseUrl}/api/me/oauth/github/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: `atelier_sid=${sid}` },
      body: JSON.stringify({ code: validCode }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    const okUrl = new URL(okBody.url);
    assert.ok(okUrl.searchParams.get('state'));
    assert.equal(okUrl.searchParams.get('code_challenge_method'), 'S256');
  });

  it('8. (5.5) GitHub chỉ nhận email chính (primary && verified), bỏ qua email phụ', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    nextProfile.github = { id: 9055, login: 'gh_noprimary', name: 'No Primary', email: null };
    nextGitHubEmails = [
      { email: 'secondary@example.com', primary: false, verified: true },
      { email: 'unverified-primary@example.com', primary: true, verified: false },
    ];

    const startRes = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=login`, {
      redirect: 'manual',
    });
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;

    const cbRes = await fetch(
      `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state)}&code=gh-55`,
      {
        redirect: 'manual',
        headers: { Cookie: `atelier_oauth_bind=${bindCookie}` },
      },
    );
    assert.equal(cbRes.status, 302);
    const pendingCookie = getCookiesMap(cbRes).atelier_oauth_pending;

    const finishRes = await fetch(`${baseUrl}/api/auth/oauth/complete-signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: `atelier_oauth_pending=${pendingCookie}`,
      },
      body: JSON.stringify({ consentTerms: true, consentPrivacy: true }),
    });
    assert.equal(finishRes.status, 201);
    const body = await finishRes.json();
    assert.equal(body.user.email, null);
    assert.equal(body.user.emailVerified, false);
    nextGitHubEmails = null;
  });

  it('9. (5.6) safeNextPath chặn /..//evil.com, /%2e%2e//evil.com, //evil.com, /\\evil.com', () => {
    assert.equal(safeNextPath('/..//evil.com'), '/');
    assert.equal(safeNextPath('/%2e%2e//evil.com'), '/');
    assert.equal(safeNextPath('//evil.com'), '/');
    assert.equal(safeNextPath('/\\evil.com'), '/');
    assert.equal(safeNextPath('/account?tab=bao-mat'), '/account?tab=bao-mat');
  });

  it('10. (5.7) Hủy liên kết đồng thời cho tài khoản OAuth có cả Google và GitHub: đúng 1 thành công, 1 trả 409', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const now = new Date();
    const inserted = await t.db.collection(COLLECTIONS.users).insertOne({
      kind: 'oauth',
      username: 'race_oauth_user',
      oauth: {
        google: { sub: 'g-race-1', email: 'race@example.com', linkedAt: now },
        github: { sub: 'gh-race-1', email: 'race@example.com', linkedAt: now },
      },
      createdAt: now,
      lastLoginAt: now,
      consent: { terms: 1, privacy: 1, at: now },
    });
    const fakeSid = 'R'.repeat(43);
    await t.db.collection(COLLECTIONS.sessions).insertOne({
      _id: hashToken(fakeSid),
      userId: inserted.insertedId,
      method: 'oauth',
      createdAt: now,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    const [rGoogle, rGithub] = await Promise.all([
      fetch(`${baseUrl}/api/me/oauth/google`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN, Cookie: `atelier_sid=${fakeSid}` },
      }),
      fetch(`${baseUrl}/api/me/oauth/github`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN, Cookie: `atelier_sid=${fakeSid}` },
      }),
    ]);

    const statuses = [rGoogle.status, rGithub.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const userAfter = await t.db.collection(COLLECTIONS.users).findOne({ _id: inserted.insertedId });
    const remaining = ['google', 'github'].filter((p) => Boolean(userAfter?.oauth?.[p]?.sub));
    assert.equal(remaining.length, 1);
  });

  it('11. (5.8) Đổi mã thất bại ghi log ngắn an toàn (phân biệt khóa sai vs mã hết hạn), không lộ token/secret', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const logs = [];
    const origError = console.error;
    console.error = (...args) => logs.push(args.join(' '));
    try {
      // Trường hợp 1: GitHub báo sai khóa ứng dụng (incorrect_client_credentials)
      nextTokenError = {
        status: 200,
        body: {
          error: 'incorrect_client_credentials',
          error_description: 'fake-github-secret-value secret-body-should-not-log',
        },
      };
      const s1 = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=login`, { redirect: 'manual' });
      const state1 = new URL(s1.headers.get('location')).searchParams.get('state');
      const bind1 = getCookiesMap(s1).atelier_oauth_bind;
      const cb1 = await fetch(
        `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state1)}&code=SUPER_SECRET_CODE_1`,
        { redirect: 'manual', headers: { Cookie: `atelier_oauth_bind=${bind1}` } },
      );
      assert.equal(cb1.status, 302);
      assert.match(cb1.headers.get('location') || '', /oauth_error=exchange_failed/);

      // Trường hợp 2: Google báo mã hết hạn (invalid_grant)
      nextTokenError = {
        status: 400,
        body: { error: 'invalid_grant', error_description: 'fake-google-secret-value expired' },
      };
      const s2 = await fetch(`${baseUrl}/api/auth/oauth/google/start?mode=login`, { redirect: 'manual' });
      const state2 = new URL(s2.headers.get('location')).searchParams.get('state');
      const bind2 = getCookiesMap(s2).atelier_oauth_bind;
      const cb2 = await fetch(
        `${baseUrl}/api/auth/oauth/google/callback?state=${encodeURIComponent(state2)}&code=SUPER_SECRET_CODE_2`,
        { redirect: 'manual', headers: { Cookie: `atelier_oauth_bind=${bind2}` } },
      );
      assert.equal(cb2.status, 302);
      assert.match(cb2.headers.get('location') || '', /oauth_error=exchange_failed/);

      // Trường hợp 3: không gọi được GitHub (mất kết nối) -> báo "provider_unavailable", log ghi rõ bước và tên lỗi.
      nextTokenThrow = Object.assign(new TypeError('fetch failed SUPER_SECRET_CODE_3'), {
        cause: { code: 'ECONNRESET' },
      });
      const s3 = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=login`, { redirect: 'manual' });
      const state3 = new URL(s3.headers.get('location')).searchParams.get('state');
      const bind3 = getCookiesMap(s3).atelier_oauth_bind;
      const cb3 = await fetch(
        `${baseUrl}/api/auth/oauth/github/callback?state=${encodeURIComponent(state3)}&code=SUPER_SECRET_CODE_3`,
        { redirect: 'manual', headers: { Cookie: `atelier_oauth_bind=${bind3}` } },
      );
      assert.equal(cb3.status, 302);
      assert.match(cb3.headers.get('location') || '', /oauth_error=provider_unavailable/);
    } finally {
      console.error = origError;
      nextTokenThrow = null;
    }

    assert.ok(logs.some((line) => line.includes('[oauth] github đổi mã thất bại: invalid_client HTTP 200')));
    assert.ok(logs.some((line) => line.includes('[oauth] google đổi mã thất bại: code_expired HTTP 400')));
    assert.ok(
      logs.some((line) =>
        line.includes('[oauth] github đổi mã thất bại: network_error HTTP 0 (token: TypeError ECONNRESET)'),
      ),
    );
    const combined = logs.join('\n');
    assert.equal(combined.includes('fake-github-secret-value'), false);
    assert.equal(combined.includes('fake-google-secret-value'), false);
    assert.equal(combined.includes('SUPER_SECRET_CODE_1'), false);
    assert.equal(combined.includes('SUPER_SECRET_CODE_2'), false);
    assert.equal(combined.includes('SUPER_SECRET_CODE_3'), false);
    assert.equal(combined.includes('secret-body-should-not-log'), false);
  });

  it('12. (5.8) Giới hạn tốc độ riêng cho oauth (start/link/callback) và oauthSignup (complete-signup)', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const limitedApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: CAPTCHA_SECRET,
        captchaDifficulty: 10,
        oauth: {
          google: { clientId: 'google-client-id', clientSecret: 'fake-google-secret-value' },
          github: { clientId: 'github-client-id', clientSecret: 'fake-github-secret-value' },
        },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        auth: { limit: 1, windowMs: 60_000 },
        oauth: { limit: 2, windowMs: 60_000 },
        oauthSignup: { limit: 2, windowMs: 60_000 },
      },
      oauthFetcher: mockOAuthFetcher,
    });
    let srv;
    await new Promise((resolve) => {
      srv = limitedApp.listen(0, '127.0.0.1', resolve);
    });
    const url = `http://127.0.0.1:${srv.address().port}`;
    try {
      // start cho phép 2 lần; lần 3 vượt giới hạn thì chuyển về /login kèm oauth_error=rate_limited (không hiện JSON thô)
      const a1 = await fetch(`${url}/api/auth/oauth/github/start?mode=login`, { redirect: 'manual' });
      const a2 = await fetch(`${url}/api/auth/oauth/github/start?mode=login`, { redirect: 'manual' });
      const a3 = await fetch(`${url}/api/auth/oauth/github/start?mode=login`, { redirect: 'manual' });
      assert.equal(a1.status, 302);
      assert.doesNotMatch(a1.headers.get('location'), /oauth_error/);
      assert.equal(a2.status, 302);
      assert.equal(a3.status, 302);
      assert.match(a3.headers.get('location'), /\/login\?oauth_error=rate_limited$/);

      // callback có bộ đếm riêng: start đã hết lượt nhưng callback vẫn được xử lý (ở đây thiếu state nên báo invalid_state),
      // tới lần 3 mới bị giới hạn
      const b1 = await fetch(`${url}/api/auth/oauth/github/callback`, { redirect: 'manual' });
      const b2 = await fetch(`${url}/api/auth/oauth/github/callback`, { redirect: 'manual' });
      const b3 = await fetch(`${url}/api/auth/oauth/github/callback`, { redirect: 'manual' });
      assert.match(b1.headers.get('location'), /oauth_error=invalid_state/);
      assert.match(b2.headers.get('location'), /oauth_error=invalid_state/);
      assert.equal(b3.status, 302);
      assert.match(b3.headers.get('location'), /oauth_error=rate_limited/);

      // oauthSignup limiter độc lập với auth limiter (limit 1) và oauth limiter (đã đầy): 2 lần đầu không bị 429, lần 3 trả 429
      const c1 = await fetch(`${url}/api/auth/oauth/complete-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ consentTerms: true, consentPrivacy: true }),
      });
      const c2 = await fetch(`${url}/api/auth/oauth/complete-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ consentTerms: true, consentPrivacy: true }),
      });
      const c3 = await fetch(`${url}/api/auth/oauth/complete-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ consentTerms: true, consentPrivacy: true }),
      });
      assert.equal(c1.status, 400);
      assert.equal(c2.status, 400);
      assert.equal(c3.status, 429);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
  });
});
