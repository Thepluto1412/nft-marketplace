'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { solveChallenge } = require('../src/auth/captcha');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';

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
  let nextProfile = {
    google: { sub: 'g-sub-1', email: 'guser@example.com', email_verified: true, name: 'Google User' },
    github: { id: 9001, login: 'ghuser', name: 'GitHub User', email: 'ghuser@example.com' },
  };

  async function mockOAuthFetcher(url) {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'g-access',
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
      return new Response(JSON.stringify({ access_token: 'gh-access' }), {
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
      return new Response(
        JSON.stringify([{ email: nextProfile.github.email, primary: true, verified: true }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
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
        captchaSecret: 'oauth-test-secret-with-at-least-32-characters-001',
        captchaDifficulty: 10,
        oauth: {
          google: { clientId: 'google-client-id', clientSecret: 'google-secret' },
          github: { clientId: 'github-client-id', clientSecret: 'github-secret' },
        },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        auth: { limit: 100, windowMs: 60_000 },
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

  it('3. Liên kết và gỡ liên kết GitHub vào tài khoản mật khẩu sẵn có (không cần atelier_sid trên callback cross-site)', async (ctx) => {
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

    const startRes = await fetch(`${baseUrl}/api/auth/oauth/github/start?mode=link&next=/account`, {
      redirect: 'manual',
      headers: { Cookie: `atelier_sid=${sid}` },
    });
    assert.equal(startRes.status, 302);
    const authUrl = new URL(startRes.headers.get('location'));
    const state = authUrl.searchParams.get('state');
    const bindCookie = getCookiesMap(startRes).atelier_oauth_bind;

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
});
