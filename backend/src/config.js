'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { isAddress } = require('ethers');
const { parsePublicOrigin, parseDisabledFeatures } = require('./security/parseEnv');
const { parseRecaptchaConfig } = require('./auth/recaptcha');
const { resolveBank } = require('./payments/vietqr');
const { DEFAULT_TELEGRAM_ALERT_TYPES } = require('./notify/telegram');

const BACKEND_DIR = path.resolve(__dirname, '..');

// Nạp biến môi trường từ backend/.env nếu tồn tại; thiếu file vẫn dùng giá trị mặc định
dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

const DEFAULTS = {
  PORT: '4000',
  RPC_URL: 'https://ethereum-sepolia-rpc.publicnode.com',
  CHAIN_ID: '11155111',
  MYNFT_ADDRESS: '0x2062f74F44642FF8C363cCcF502472B9B6a64EB2',
  MARKET_ADDRESS: '0x9fDCF5BFC84BCbD1EB73F7496B6D3bCC2FA3703e',
  START_BLOCK: '12162692',
  MONGO_URL: 'mongodb://127.0.0.1:27017',
  MONGO_DB: 'nft_marketplace',
  MODE: 'IDS',
  ADMIN_KEY: '',
  TRUST_PROXY: 'false',
  INDEXER_ENABLED: 'true',
  INDEXER_INTERVAL_MS: '15000',
  CONFIRMATIONS: '2',
  PUBLIC_ORIGIN: 'http://localhost:5173',
  CONTRACTS_VERIFIED: 'false',
  HSTS: 'false',
  DISABLED_FEATURES: '',
  COOKIE_SECURE: 'false',
  CAPTCHA_SECRET: '',
  CAPTCHA_DIFFICULTY: '18',
  RECAPTCHA_SITE_KEY: '',
  RECAPTCHA_SECRET_KEY: '',
  TWOFA_ENC_KEY: '',
  EMAIL_PROVIDER: 'mock',
  EMAIL_FROM: 'Atalier <lienhecskh@atalier.click>',
  RESEND_API_KEY: '',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  GITHUB_CLIENT_ID: '',
  GITHUB_CLIENT_SECRET: '',
  VNPAY_TMN_CODE: '',
  VNPAY_HASH_SECRET: '',
  VNPAY_PAYMENT_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  MOMO_PARTNER_CODE: '',
  MOMO_ACCESS_KEY: '',
  MOMO_SECRET_KEY: '',
  MOMO_ENDPOINT: 'https://test-payment.momo.vn/v2/gateway/api/create',
  FIAT_VND_PER_ETH: '80000000',
  SEPAY_BANK_CODE: '',
  SEPAY_BANK_NAME: '',
  SEPAY_ACCOUNT_NUMBER: '',
  SEPAY_ACCOUNT_NAME: '',
  SEPAY_WEBHOOK_API_KEY: '',
  PAYPAL_CLIENT_ID: '',
  PAYPAL_CLIENT_SECRET: '',
  PAYPAL_ENV: 'sandbox',
  PAYPAL_VND_PER_USD: '25000',
  TELEGRAM_BOT_TOKEN: '',
  TELEGRAM_CHAT_ID: '',
  TELEGRAM_ALERT_TYPES: '',
};

/**
 * Kiểm tra và chuyển đổi chuỗi số nguyên không âm trong khoảng cho phép.
 */
function parseInteger(raw, name, errors, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) {
    errors.push(`${name} phải là số nguyên trong khoảng ${min}..${max}`);
    return 0;
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    errors.push(`${name} phải là số nguyên trong khoảng ${min}..${max}`);
    return 0;
  }
  return num;
}

/**
 * Kiểm tra địa chỉ Ethereum hợp lệ và chuẩn hóa về chữ thường.
 */
function parseAddress(raw, name, errors) {
  const trimmed = String(raw).trim();
  if (!isAddress(trimmed)) {
    errors.push(`${name} không phải địa chỉ Ethereum hợp lệ`);
    return '';
  }
  return trimmed.toLowerCase();
}

/**
 * Kiểm tra URL RPC có giao thức http hoặc https.
 */
function parseRpcUrl(raw, errors) {
  const trimmed = String(raw).trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      errors.push('RPC_URL phải dùng giao thức http: hoặc https:');
      return '';
    }
    return trimmed;
  } catch {
    errors.push('RPC_URL không phải URL hợp lệ');
    return '';
  }
}

/**
 * Kiểm tra chế độ bảo vệ IDS hoặc IPS.
 */
function parseMode(raw, errors) {
  const normalized = String(raw).trim().toUpperCase();
  if (normalized !== 'IDS' && normalized !== 'IPS') {
    errors.push('MODE phải là IDS hoặc IPS');
    return 'IDS';
  }
  return normalized;
}

/**
 * Chuỗi kết nối MongoDB. Không đưa giá trị vào thông báo lỗi vì có thể chứa mật khẩu.
 */
function parseMongoUrl(raw, errors) {
  const trimmed = String(raw).trim();
  if (!/^mongodb(\+srv)?:\/\/\S+$/.test(trimmed)) {
    errors.push('MONGO_URL phải bắt đầu bằng mongodb:// hoặc mongodb+srv://');
    return '';
  }
  return trimmed;
}

/**
 * Tên database: chữ, số, gạch dưới, gạch ngang; tối đa 63 ký tự.
 */
function parseMongoDb(raw, errors) {
  const trimmed = String(raw).trim();
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(trimmed)) {
    errors.push('MONGO_DB chỉ gồm chữ, số, _ hoặc -, tối đa 63 ký tự');
    return '';
  }
  return trimmed;
}

/**
 * Kiểm tra khóa quản trị (cho phép trống ở bước này, nếu có phải >= 16 ký tự).
 */
function parseAdminKey(raw, errors) {
  const value = String(raw ?? '');
  if (value !== '' && value.length < 16) {
    // Tuyệt đối không đưa giá trị ADMIN_KEY vào thông báo lỗi
    errors.push('ADMIN_KEY quá ngắn (tối thiểu 16 ký tự)');
    return '';
  }
  return value;
}

/**
 * Chuẩn hóa cấu hình trust proxy cho Express.
 */
function parseTrustProxy(raw, errors) {
  const trimmed = String(raw).trim();
  if (!trimmed) {
    errors.push('TRUST_PROXY không được để trống');
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'false') return false;
  if (lower === 'true') return true;
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (Number.isSafeInteger(hops)) return hops;
    errors.push('TRUST_PROXY dạng số không hợp lệ');
    return false;
  }
  return trimmed;
}

/**
 * Chuỗi true/false (không phân biệt hoa thường).
 */
function parseBoolean(raw, name, errors) {
  const v = String(raw).trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  errors.push(`${name} phải là true hoặc false`);
  return false;
}

/**
 * Kiểm tra khóa bí mật CAPTCHA (rỗng thì tự sinh ngẫu nhiên, nếu đặt phải >= 32 ký tự).
 */
function parseCaptchaSecret(raw, errors) {
  const value = String(raw ?? '');
  if (value === '') {
    return {
      secret: crypto.randomBytes(32).toString('base64url'),
      generated: true,
    };
  }
  if (value.length < 32) {
    errors.push('CAPTCHA_SECRET phải dài ít nhất 32 ký tự');
    return { secret: '', generated: false };
  }
  return { secret: value, generated: false };
}

/**
 * Kiểm tra khóa mã hóa bí mật 2FA (64 ký tự hex); trống thì dẫn xuất từ CAPTCHA_SECRET hoặc sinh ngẫu nhiên.
 */
function parseTwoFactorKey(raw, captchaSecretInfo, errors) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed !== '') {
    if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      // Tuyệt đối không đưa giá trị khóa vào thông báo lỗi
      errors.push('TWOFA_ENC_KEY phải gồm đúng 64 ký tự hex');
      return { key: Buffer.alloc(0), source: 'env' };
    }
    return { key: Buffer.from(trimmed, 'hex'), source: 'env' };
  }
  if (captchaSecretInfo.generated) {
    return { key: crypto.randomBytes(32), source: 'generated' };
  }
  if (!captchaSecretInfo.secret) {
    return { key: Buffer.alloc(0), source: 'derived' };
  }
  const derived = crypto.hkdfSync(
    'sha256',
    captchaSecretInfo.secret,
    'atelier',
    'twofa-enc-v1',
    32,
  );
  return { key: Buffer.from(derived), source: 'derived' };
}

/**
 * Kiểm tra URL cổng thanh toán thử nghiệm (bắt buộc https và đúng tên miền sandbox).
 */
function parseSandboxUrl(raw, name, allowedHost, errors) {
  const trimmed = String(raw ?? '').trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== allowedHost) {
      errors.push(`${name} phải dùng https:// và đúng máy chủ thử nghiệm ${allowedHost}`);
      return '';
    }
    return trimmed;
  } catch {
    errors.push(`${name} không phải URL hợp lệ`);
    return '';
  }
}

/**
 * Kiểm tra cấu hình gửi email (mock mô phỏng hoặc resend qua HTTP API).
 */
function parseEmailConfig(env, errors) {
  const provider = String(env.EMAIL_PROVIDER ?? DEFAULTS.EMAIL_PROVIDER).trim().toLowerCase();
  if (provider !== 'mock' && provider !== 'resend') {
    errors.push('EMAIL_PROVIDER phải là mock hoặc resend');
  }
  const from = String(env.EMAIL_FROM ?? DEFAULTS.EMAIL_FROM).trim();
  if (!from || from.length > 160 || /[\r\n]/.test(from)) {
    errors.push('EMAIL_FROM không hợp lệ (1..160 ký tự, không xuống dòng)');
  }
  const resendApiKey = String(env.RESEND_API_KEY ?? DEFAULTS.RESEND_API_KEY).trim();
  if (provider === 'resend' && resendApiKey.length < 10) {
    errors.push('RESEND_API_KEY là bắt buộc khi EMAIL_PROVIDER=resend');
  }
  return Object.freeze({
    provider: provider === 'resend' ? 'resend' : 'mock',
    from,
    resendApiKey,
  });
}

/**
 * Kiểm tra cặp khóa OAuth (hoặc cả hai trống, hoặc cả hai cùng có giá trị).
 */
function parseOAuthPair(idRaw, secretRaw, label, errors) {
  const clientId = String(idRaw ?? '').trim();
  const clientSecret = String(secretRaw ?? '').trim();
  if ((clientId === '') !== (clientSecret === '')) {
    errors.push(`Cần khai báo đủ cả ${label}_CLIENT_ID và ${label}_CLIENT_SECRET (hoặc để trống cả hai)`);
    return Object.freeze({ clientId: '', clientSecret: '' });
  }
  return Object.freeze({ clientId, clientSecret });
}

/**
 * Kiểm tra cấu hình cổng thanh toán VND sandbox (VNPay và MoMo).
 */
function parseFiatConfig(env, errors) {
  const vnpTmn = String(env.VNPAY_TMN_CODE ?? DEFAULTS.VNPAY_TMN_CODE).trim();
  const vnpSecret = String(env.VNPAY_HASH_SECRET ?? DEFAULTS.VNPAY_HASH_SECRET).trim();
  if ((vnpTmn === '') !== (vnpSecret === '')) {
    errors.push('Cần khai báo đủ cả VNPAY_TMN_CODE và VNPAY_HASH_SECRET (hoặc để trống cả hai)');
  }
  const vnpPaymentUrl = parseSandboxUrl(
    env.VNPAY_PAYMENT_URL ?? DEFAULTS.VNPAY_PAYMENT_URL,
    'VNPAY_PAYMENT_URL',
    'sandbox.vnpayment.vn',
    errors,
  );

  const momoPartner = String(env.MOMO_PARTNER_CODE ?? DEFAULTS.MOMO_PARTNER_CODE).trim();
  const momoAccess = String(env.MOMO_ACCESS_KEY ?? DEFAULTS.MOMO_ACCESS_KEY).trim();
  const momoSecret = String(env.MOMO_SECRET_KEY ?? DEFAULTS.MOMO_SECRET_KEY).trim();
  const momoFilled = [momoPartner, momoAccess, momoSecret].filter(Boolean).length;
  if (momoFilled > 0 && momoFilled < 3) {
    errors.push(
      'Cần khai báo đủ MOMO_PARTNER_CODE, MOMO_ACCESS_KEY và MOMO_SECRET_KEY (hoặc để trống cả ba)',
    );
  }
  const momoEndpoint = parseSandboxUrl(
    env.MOMO_ENDPOINT ?? DEFAULTS.MOMO_ENDPOINT,
    'MOMO_ENDPOINT',
    'test-payment.momo.vn',
    errors,
  );

  const vndPerEth = parseInteger(
    env.FIAT_VND_PER_ETH ?? DEFAULTS.FIAT_VND_PER_ETH,
    'FIAT_VND_PER_ETH',
    errors,
    { min: 1000, max: 100_000_000_000 },
  );

  const sepayBankCode = String(env.SEPAY_BANK_CODE ?? DEFAULTS.SEPAY_BANK_CODE).trim();
  const sepayBankName = String(env.SEPAY_BANK_NAME ?? DEFAULTS.SEPAY_BANK_NAME).trim();
  const sepayAccountNumber = String(env.SEPAY_ACCOUNT_NUMBER ?? DEFAULTS.SEPAY_ACCOUNT_NUMBER).trim();
  const sepayAccountName = String(env.SEPAY_ACCOUNT_NAME ?? DEFAULTS.SEPAY_ACCOUNT_NAME).trim();
  const sepayWebhookApiKey = String(env.SEPAY_WEBHOOK_API_KEY ?? DEFAULTS.SEPAY_WEBHOOK_API_KEY).trim();
  const sepayFilled = [sepayBankCode, sepayAccountNumber, sepayAccountName, sepayWebhookApiKey].filter(
    Boolean,
  ).length;
  let sepayResolved = null;
  if (sepayFilled > 0 && sepayFilled < 4) {
    errors.push(
      'Cần khai báo đủ SEPAY_BANK_CODE, SEPAY_ACCOUNT_NUMBER, SEPAY_ACCOUNT_NAME và SEPAY_WEBHOOK_API_KEY (hoặc để trống cả bốn)',
    );
  } else if (sepayFilled === 4) {
    sepayResolved = resolveBank(sepayBankCode, sepayBankName);
    if (!sepayResolved) {
      errors.push('SEPAY_BANK_CODE không hợp lệ (ví dụ MBBank, VCB, TCB, ACB, BIDV hoặc mã BIN 6 số)');
    }
    if (!/^[A-Za-z0-9]{4,24}$/.test(sepayAccountNumber)) {
      errors.push('SEPAY_ACCOUNT_NUMBER phải gồm 4..24 ký tự chữ/số');
    }
    if (sepayWebhookApiKey.length < 12) {
      errors.push('SEPAY_WEBHOOK_API_KEY phải có ít nhất 12 ký tự');
    }
  }

  const paypalClientId = String(env.PAYPAL_CLIENT_ID ?? DEFAULTS.PAYPAL_CLIENT_ID).trim();
  const paypalClientSecret = String(env.PAYPAL_CLIENT_SECRET ?? DEFAULTS.PAYPAL_CLIENT_SECRET).trim();
  if ((paypalClientId === '') !== (paypalClientSecret === '')) {
    errors.push('Cần khai báo đủ cả PAYPAL_CLIENT_ID và PAYPAL_CLIENT_SECRET (hoặc để trống cả hai)');
  }
  const paypalEnvRaw = String(env.PAYPAL_ENV ?? DEFAULTS.PAYPAL_ENV).trim().toLowerCase();
  const paypalEnv = paypalEnvRaw === 'live' ? 'live' : 'sandbox';
  if (paypalEnvRaw !== 'sandbox' && paypalEnvRaw !== 'live') {
    errors.push('PAYPAL_ENV phải là sandbox hoặc live');
  }
  const paypalVndPerUsd = parseInteger(
    env.PAYPAL_VND_PER_USD ?? DEFAULTS.PAYPAL_VND_PER_USD,
    'PAYPAL_VND_PER_USD',
    errors,
    { min: 1000, max: 1_000_000 },
  );
  const paypalApiBase =
    paypalEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const paypalApproveHost =
    paypalEnv === 'live' ? 'www.paypal.com' : 'www.sandbox.paypal.com';

  return Object.freeze({
    vnpay: Object.freeze({
      tmnCode: vnpTmn && vnpSecret ? vnpTmn : '',
      hashSecret: vnpTmn && vnpSecret ? vnpSecret : '',
      paymentUrl: vnpPaymentUrl,
    }),
    momo: Object.freeze({
      partnerCode: momoFilled === 3 ? momoPartner : '',
      accessKey: momoFilled === 3 ? momoAccess : '',
      secretKey: momoFilled === 3 ? momoSecret : '',
      endpoint: momoEndpoint,
    }),
    sepay: Object.freeze({
      bankBin: sepayResolved?.bin ?? '',
      bankName: sepayResolved?.name ?? '',
      accountNumber: sepayFilled === 4 && sepayResolved ? sepayAccountNumber : '',
      accountName: sepayFilled === 4 && sepayResolved ? sepayAccountName.toUpperCase() : '',
      webhookApiKey: sepayFilled === 4 && sepayResolved ? sepayWebhookApiKey : '',
    }),
    paypal: Object.freeze({
      clientId: paypalClientId && paypalClientSecret ? paypalClientId : '',
      clientSecret: paypalClientId && paypalClientSecret ? paypalClientSecret : '',
      env: paypalEnv,
      apiBase: paypalApiBase,
      approveHost: paypalApproveHost,
      vndPerUsd: paypalVndPerUsd,
    }),
    vndPerEth,
    fulfillmentMode: 'sandbox_hold',
  });
}

const TELEGRAM_BOT_TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;
const TELEGRAM_CHAT_ID_RE = /^-?\d{5,20}$/;
const TELEGRAM_ALERT_TYPE_RE = /^[A-Z0-9_]{2,64}$/;

/**
 * Kiểm tra cấu hình bot Telegram nhận cảnh báo (thiếu token hoặc chat id thì tắt im lặng).
 */
function parseTelegramConfig(env, errors) {
  const botToken = String(env.TELEGRAM_BOT_TOKEN ?? DEFAULTS.TELEGRAM_BOT_TOKEN).trim();
  const chatId = String(env.TELEGRAM_CHAT_ID ?? DEFAULTS.TELEGRAM_CHAT_ID).trim();
  const rawTypes = String(env.TELEGRAM_ALERT_TYPES ?? DEFAULTS.TELEGRAM_ALERT_TYPES).trim();

  if (botToken !== '' && !TELEGRAM_BOT_TOKEN_RE.test(botToken)) {
    // Tuyệt đối không đưa giá trị token vào thông báo lỗi
    errors.push('TELEGRAM_BOT_TOKEN không đúng định dạng bot token của Telegram');
  }
  if (chatId !== '' && !TELEGRAM_CHAT_ID_RE.test(chatId)) {
    errors.push('TELEGRAM_CHAT_ID phải là số nguyên 5..20 chữ số (có thể có dấu - cho nhóm)');
  }

  let alertTypes = DEFAULT_TELEGRAM_ALERT_TYPES;
  if (rawTypes !== '') {
    const parsed = rawTypes
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const invalid = parsed.filter((t) => !TELEGRAM_ALERT_TYPE_RE.test(t));
    if (invalid.length > 0) {
      errors.push('TELEGRAM_ALERT_TYPES chứa tên loại cảnh báo không hợp lệ');
    } else if (parsed.length > 0) {
      alertTypes = Object.freeze([...new Set(parsed)]);
    }
  }

  return Object.freeze({
    botToken: TELEGRAM_BOT_TOKEN_RE.test(botToken) ? botToken : '',
    chatId: TELEGRAM_CHAT_ID_RE.test(chatId) ? chatId : '',
    alertTypes,
  });
}

function loadConfig(env = process.env) {
  const errors = [];

  const port = parseInteger(env.PORT ?? DEFAULTS.PORT, 'PORT', errors, { min: 1, max: 65535 });
  const rpcUrl = parseRpcUrl(env.RPC_URL ?? DEFAULTS.RPC_URL, errors);
  const chainId = parseInteger(env.CHAIN_ID ?? DEFAULTS.CHAIN_ID, 'CHAIN_ID', errors);
  const myNftAddress = parseAddress(env.MYNFT_ADDRESS ?? DEFAULTS.MYNFT_ADDRESS, 'MYNFT_ADDRESS', errors);
  const marketAddress = parseAddress(env.MARKET_ADDRESS ?? DEFAULTS.MARKET_ADDRESS, 'MARKET_ADDRESS', errors);
  const startBlock = parseInteger(env.START_BLOCK ?? DEFAULTS.START_BLOCK, 'START_BLOCK', errors);
  const mongoUrl = parseMongoUrl(env.MONGO_URL ?? DEFAULTS.MONGO_URL, errors);
  const mongoDb = parseMongoDb(env.MONGO_DB ?? DEFAULTS.MONGO_DB, errors);
  const mode = parseMode(env.MODE ?? DEFAULTS.MODE, errors);
  const adminKey = parseAdminKey(env.ADMIN_KEY ?? DEFAULTS.ADMIN_KEY, errors);
  const trustProxy = parseTrustProxy(env.TRUST_PROXY ?? DEFAULTS.TRUST_PROXY, errors);
  const indexerEnabled = parseBoolean(env.INDEXER_ENABLED ?? DEFAULTS.INDEXER_ENABLED, 'INDEXER_ENABLED', errors);
  // Tối thiểu 3 giây để không gọi RPC công khai quá dày.
  const indexerIntervalMs = parseInteger(env.INDEXER_INTERVAL_MS ?? DEFAULTS.INDEXER_INTERVAL_MS, 'INDEXER_INTERVAL_MS', errors, { min: 3000 });
  const confirmations = parseInteger(env.CONFIRMATIONS ?? DEFAULTS.CONFIRMATIONS, 'CONFIRMATIONS', errors, { max: 64 });
  const publicOrigin = parsePublicOrigin(env.PUBLIC_ORIGIN ?? DEFAULTS.PUBLIC_ORIGIN, errors);
  const contractsVerified = parseBoolean(env.CONTRACTS_VERIFIED ?? DEFAULTS.CONTRACTS_VERIFIED, 'CONTRACTS_VERIFIED', errors);
  const hsts = parseBoolean(env.HSTS ?? DEFAULTS.HSTS, 'HSTS', errors);
  const disabledFeatures = parseDisabledFeatures(env.DISABLED_FEATURES ?? DEFAULTS.DISABLED_FEATURES, errors);
  const cookieSecure = parseBoolean(env.COOKIE_SECURE ?? DEFAULTS.COOKIE_SECURE, 'COOKIE_SECURE', errors);
  const captchaSecretInfo = parseCaptchaSecret(env.CAPTCHA_SECRET ?? DEFAULTS.CAPTCHA_SECRET, errors);
  const captchaDifficulty = parseInteger(
    env.CAPTCHA_DIFFICULTY ?? DEFAULTS.CAPTCHA_DIFFICULTY,
    'CAPTCHA_DIFFICULTY',
    errors,
    { min: 10, max: 24 },
  );
  const recaptchaInfo = parseRecaptchaConfig(env, publicOrigin, errors);
  const twoFactorKeyInfo = parseTwoFactorKey(
    env.TWOFA_ENC_KEY ?? DEFAULTS.TWOFA_ENC_KEY,
    captchaSecretInfo,
    errors,
  );
  const email = parseEmailConfig(env, errors);
  const oauth = Object.freeze({
    google: parseOAuthPair(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, 'GOOGLE', errors),
    github: parseOAuthPair(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, 'GITHUB', errors),
  });
  const fiat = parseFiatConfig(env, errors);
  const telegram = parseTelegramConfig(env, errors);

  if (errors.length > 0) {
    throw new Error(`Cấu hình môi trường không hợp lệ:\n- ${errors.join('\n- ')}`);
  }

  const cfg = {
    port,
    rpcUrl,
    chainId,
    myNftAddress,
    marketAddress,
    startBlock,
    mongoUrl,
    mongoDb,
    mode,
    adminKey,
    trustProxy,
    indexerEnabled,
    indexerIntervalMs,
    confirmations,
    publicOrigin,
    contractsVerified,
    hsts,
    disabledFeatures,
    cookieSecure,
    captchaSecret: captchaSecretInfo.secret,
    captchaSecretGenerated: captchaSecretInfo.generated,
    captchaDifficulty,
    captchaProvider: recaptchaInfo.captchaProvider,
    recaptcha: recaptchaInfo.recaptcha,
    twoFactorKey: twoFactorKeyInfo.key,
    twoFactorKeySource: twoFactorKeyInfo.source,
    email,
    oauth,
    fiat,
    telegram,
  };
  Object.defineProperty(cfg, 'loadConfig', {
    value: loadConfig,
    enumerable: false,
  });
  return Object.freeze(cfg);
}

module.exports = loadConfig();
