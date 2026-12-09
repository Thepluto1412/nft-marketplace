'use strict';

const crypto = require('node:crypto');
const { FORBIDDEN_TEXT_RE } = require('../api/fields');

const OAUTH_PROVIDERS = Object.freeze(['google', 'github']);
const OAUTH_STATE_TTL_MS = 10 * 60_000;
const OAUTH_PENDING_TTL_MS = 10 * 60_000;
const OAUTH_2FA_COOKIE_TTL_MS = 5 * 60_000;

const BIND_COOKIE_NAME = 'atelier_oauth_bind';
const PENDING_SIGNUP_COOKIE_NAME = 'atelier_oauth_pending';
const PENDING_2FA_COOKIE_NAME = 'atelier_oauth_2fa';

function isValidProvider(provider) {
  return OAUTH_PROVIDERS.includes(provider);
}

function getProviderConfig(config, provider) {
  if (!isValidProvider(provider)) return null;
  const entry = config?.oauth?.[provider];
  if (!entry || !entry.clientId || !entry.clientSecret) return null;
  return entry;
}

function isProviderConfigured(config, provider) {
  return getProviderConfig(config, provider) !== null;
}

function getRedirectUri(config, provider) {
  const origin = config?.publicOrigin || 'http://localhost:5173';
  return `${origin}/api/auth/oauth/${provider}/callback`;
}

/**
 * Chỉ chấp nhận đường dẫn tương đối nội bộ bắt đầu bằng '/' (chặn chuyển hướng ra trang ngoài).
 */
function safeNextPath(raw, fallback = '/account') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 200 ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

function createPkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

function cleanDisplayName(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.normalize('NFC').replace(FORBIDDEN_TEXT_RE, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return Array.from(cleaned).slice(0, 64).join('');
}

function generateOAuthUsername(provider, seedHint) {
  const prefix = provider === 'google' ? 'gg' : 'gh';
  const base = String(seedHint || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 12);
  const suffix = crypto.randomBytes(4).toString('hex');
  return base ? `${prefix}_${base}_${suffix}` : `${prefix}_${suffix}`;
}

function buildAuthorizeUrl({ provider, clientId, redirectUri, state, codeChallenge, nonce }) {
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'read:user user:email',
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

/**
 * Đọc phần payload của id_token (nhận trực tiếp qua kênh HTTPS từ Google token endpoint) để đối chiếu nonce.
 */
function decodeJwtPayload(jwt) {
  if (typeof jwt !== 'string') return null;
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    const raw = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function exchangeGoogle({ clientId, clientSecret, code, codeVerifier, expectedNonce, redirectUri, doFetch }) {
  const tokenRes = await doFetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) {
    throw new Error('token_exchange_failed');
  }
  const tokenData = await tokenRes.json();
  if (!tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
    throw new Error('token_exchange_failed');
  }

  if (tokenData.id_token) {
    const claims = decodeJwtPayload(tokenData.id_token);
    if (!claims || claims.nonce !== expectedNonce || claims.aud !== clientId) {
      throw new Error('id_token_mismatch');
    }
  }

  const infoRes = await doFetch('https://openidconnect.googleapis.com/v1/userinfo', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!infoRes.ok) {
    throw new Error('profile_fetch_failed');
  }
  const info = await infoRes.json();
  if (!info || typeof info.sub !== 'string' || !info.sub) {
    throw new Error('profile_fetch_failed');
  }

  const email = typeof info.email === 'string' ? info.email.trim().toLowerCase() : null;
  const emailVerified = Boolean(email && info.email_verified === true);
  return {
    sub: info.sub,
    email,
    emailVerified,
    displayName: cleanDisplayName(info.name || (email ? email.split('@')[0] : '')),
    hint: email ? email.split('@')[0] : '',
  };
}

async function exchangeGitHub({ clientId, clientSecret, code, redirectUri, doFetch }) {
  const tokenRes = await doFetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) {
    throw new Error('token_exchange_failed');
  }
  const tokenData = await tokenRes.json();
  if (!tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
    throw new Error('token_exchange_failed');
  }

  const ghHeaders = {
    Authorization: `Bearer ${tokenData.access_token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Atelier-NFT-Marketplace',
  };

  const userRes = await doFetch('https://api.github.com/user', {
    method: 'GET',
    headers: ghHeaders,
    signal: AbortSignal.timeout(8000),
  });
  if (!userRes.ok) {
    throw new Error('profile_fetch_failed');
  }
  const userInfo = await userRes.json();
  if (!userInfo || (typeof userInfo.id !== 'number' && typeof userInfo.id !== 'string')) {
    throw new Error('profile_fetch_failed');
  }

  let email = null;
  let emailVerified = false;
  try {
    const emailRes = await doFetch('https://api.github.com/user/emails', {
      method: 'GET',
      headers: ghHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (emailRes.ok) {
      const list = await emailRes.json();
      if (Array.isArray(list)) {
        const primaryVerified = list.find(
          (e) => e && e.primary === true && e.verified === true && typeof e.email === 'string',
        );
        const anyVerified = list.find(
          (e) => e && e.verified === true && typeof e.email === 'string',
        );
        const picked = primaryVerified || anyVerified;
        if (picked) {
          email = picked.email.trim().toLowerCase();
          emailVerified = true;
        }
      }
    }
  } catch {
    // Email trên GitHub có thể không lấy được; vẫn cho phép đăng nhập theo mã định danh id.
  }

  return {
    sub: String(userInfo.id),
    email,
    emailVerified,
    displayName: cleanDisplayName(userInfo.name || userInfo.login || ''),
    hint: typeof userInfo.login === 'string' ? userInfo.login : '',
  };
}

/**
 * Đổi mã authorization code lấy hồ sơ chuẩn hóa từ Google hoặc GitHub.
 */
async function exchangeCodeAndFetchProfile({
  provider,
  config,
  code,
  codeVerifier,
  expectedNonce,
  fetcher = null,
}) {
  const providerCfg = getProviderConfig(config, provider);
  if (!providerCfg) {
    throw new Error('provider_not_configured');
  }
  const redirectUri = getRedirectUri(config, provider);
  const doFetch = typeof fetcher === 'function' ? fetcher : fetch;

  if (provider === 'google') {
    return exchangeGoogle({
      clientId: providerCfg.clientId,
      clientSecret: providerCfg.clientSecret,
      code,
      codeVerifier,
      expectedNonce,
      redirectUri,
      doFetch,
    });
  }
  return exchangeGitHub({
    clientId: providerCfg.clientId,
    clientSecret: providerCfg.clientSecret,
    code,
    redirectUri,
    doFetch,
  });
}

module.exports = {
  OAUTH_PROVIDERS,
  OAUTH_STATE_TTL_MS,
  OAUTH_PENDING_TTL_MS,
  OAUTH_2FA_COOKIE_TTL_MS,
  BIND_COOKIE_NAME,
  PENDING_SIGNUP_COOKIE_NAME,
  PENDING_2FA_COOKIE_NAME,
  isValidProvider,
  getProviderConfig,
  isProviderConfigured,
  getRedirectUri,
  safeNextPath,
  createPkcePair,
  generateOAuthUsername,
  buildAuthorizeUrl,
  exchangeCodeAndFetchProfile,
};
