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

// Thời gian chờ Google/GitHub. Bước đổi mã được chờ lâu hơn: GitHub thỉnh thoảng chậm vài giây
// (ngày 14/12/2026 một lượt liên kết GitHub hỏng vì quá 8 giây).
const TOKEN_TIMEOUT_MS = 15_000;
const PROFILE_TIMEOUT_MS = 10_000;

class OAuthExchangeError extends Error {
  constructor(oauthErrorCode, httpStatus = 0, { step = '', detail = '' } = {}) {
    super(oauthErrorCode);
    this.name = 'OAuthExchangeError';
    this.oauthErrorCode = oauthErrorCode;
    this.httpStatus = httpStatus;
    // step/detail chỉ chứa tên bước và tên lỗi (ví dụ "token", "TimeoutError"), không có URL, mã hay khóa.
    this.step = step;
    this.detail = detail;
  }
}

// Mô tả ngắn, an toàn để ghi log khi gọi Google/GitHub thất bại (không lộ URL, mã hay khóa).
function describeFetchFailure(err) {
  const name = err && typeof err.name === 'string' ? err.name : 'Error';
  const cause = err && err.cause && typeof err.cause === 'object' ? err.cause : null;
  const code = cause && typeof cause.code === 'string' ? cause.code : '';
  return (code ? `${name} ${code}` : name).replace(/[^\w .:-]/g, '').slice(0, 60);
}

function networkError(step, err) {
  return new OAuthExchangeError('network_error', 0, { step, detail: describeFetchFailure(err) });
}

function classifyTokenErrorCode(rawError) {
  const code = typeof rawError === 'string' ? rawError.trim().toLowerCase() : '';
  if (code === 'invalid_client' || code === 'incorrect_client_credentials') {
    return 'invalid_client';
  }
  if (code === 'invalid_grant' || code === 'bad_verification_code' || code === 'expired_token') {
    return 'code_expired';
  }
  return 'token_exchange_failed';
}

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
 * Chỉ chấp nhận đường dẫn tương đối nội bộ bắt đầu bằng '/' (chặn chuyển hướng ra trang ngoài,
 * kể cả dạng /..//evil.com, /%2e%2e//evil.com, //evil.com, /\evil.com).
 */
function safeNextPath(raw, fallback = '/') {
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
  try {
    const base = 'https://atalier.invalid';
    const parsed = new URL(trimmed, base);
    if (
      parsed.origin !== base ||
      !parsed.pathname.startsWith('/') ||
      parsed.pathname.startsWith('//')
    ) {
      return fallback;
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return fallback;
  }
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
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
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

async function readJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function exchangeGoogle({ clientId, clientSecret, code, codeVerifier, expectedNonce, redirectUri, doFetch }) {
  let tokenRes;
  try {
    tokenRes = await doFetch('https://oauth2.googleapis.com/token', {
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
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('token', err);
  }

  const tokenData = await readJsonSafe(tokenRes);
  if (!tokenRes.ok || tokenData?.error) {
    throw new OAuthExchangeError(classifyTokenErrorCode(tokenData?.error), tokenRes.status);
  }
  if (!tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
    throw new OAuthExchangeError('token_exchange_failed', tokenRes.status);
  }

  if (tokenData.id_token) {
    const claims = decodeJwtPayload(tokenData.id_token);
    if (!claims || claims.nonce !== expectedNonce || claims.aud !== clientId) {
      throw new OAuthExchangeError('id_token_mismatch', tokenRes.status);
    }
  }

  let infoRes;
  try {
    infoRes = await doFetch('https://openidconnect.googleapis.com/v1/userinfo', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('profile', err);
  }
  if (!infoRes.ok) {
    throw new OAuthExchangeError('profile_fetch_failed', infoRes.status);
  }
  const info = await readJsonSafe(infoRes);
  if (!info || typeof info.sub !== 'string' || !info.sub) {
    throw new OAuthExchangeError('profile_fetch_failed', infoRes.status);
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

async function exchangeGitHub({ clientId, clientSecret, code, codeVerifier, redirectUri, doFetch }) {
  let tokenRes;
  try {
    tokenRes = await doFetch('https://github.com/login/oauth/access_token', {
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
        code_verifier: codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('token', err);
  }

  const tokenData = await readJsonSafe(tokenRes);
  if (!tokenRes.ok || tokenData?.error) {
    throw new OAuthExchangeError(classifyTokenErrorCode(tokenData?.error), tokenRes.status);
  }
  if (!tokenData || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
    throw new OAuthExchangeError('token_exchange_failed', tokenRes.status);
  }

  const ghHeaders = {
    Authorization: `Bearer ${tokenData.access_token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Atelier-NFT-Marketplace',
  };

  let userRes;
  try {
    userRes = await doFetch('https://api.github.com/user', {
      method: 'GET',
      headers: ghHeaders,
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('profile', err);
  }
  if (!userRes.ok) {
    throw new OAuthExchangeError('profile_fetch_failed', userRes.status);
  }
  const userInfo = await readJsonSafe(userRes);
  if (!userInfo || (typeof userInfo.id !== 'number' && typeof userInfo.id !== 'string')) {
    throw new OAuthExchangeError('profile_fetch_failed', userRes.status);
  }

  let email = null;
  let emailVerified = false;
  try {
    const emailRes = await doFetch('https://api.github.com/user/emails', {
      method: 'GET',
      headers: ghHeaders,
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    });
    if (emailRes.ok) {
      const list = await readJsonSafe(emailRes);
      if (Array.isArray(list)) {
        // Chỉ nhận email chính (primary) và đã xác minh (verified).
        const primaryVerified = list.find(
          (e) => e && e.primary === true && e.verified === true && typeof e.email === 'string',
        );
        if (primaryVerified) {
          email = primaryVerified.email.trim().toLowerCase();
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
    throw new OAuthExchangeError('provider_not_configured', 0);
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
    codeVerifier,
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
  OAuthExchangeError,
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
