'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { COLLECTIONS } = require('./db');
const { ApiError } = require('./api/errors');
const { createApiHeaders } = require('./security/headers');
const { createRateLimiter } = require('./security/rateLimit');
const { createOriginCheck } = require('./security/csrf');
const { createAlertSink } = require('./security/alerts');
const { createModeStore } = require('./security/modeStore');
const { createBlockStore } = require('./security/blockStore');
const { createIpBlock } = require('./security/ipBlock');
const { createWaf } = require('./security/waf');
const { createAudit } = require('./security/audit');
const { createTelegramNotifier } = require('./notify/telegram');
const { createOgRenderer } = require('./og/renderer');
const createCspReportRouter = require('./routes/cspReport');
const createPublicRouter = require('./routes/public');
const createConfigRouter = require('./routes/config');
const createAuthRouter = require('./routes/auth');
const createMeRouter = require('./routes/me');
const createSupportRouter = require('./routes/support');
const createReportsRouter = require('./routes/reports');
const createAdminRouter = require('./routes/admin');
const createAdminSecurityRouter = require('./routes/adminSecurity');
const createAdminUsersRouter = require('./routes/adminUsers');
const { createMeKycRouter, createAdminKycRouter } = require('./routes/kyc');
const {
  createMeEmailRouter,
  createPasswordResetRouter,
} = require('./routes/email');
const { createOAuthRouter, createMeOAuthRouter } = require('./routes/oauth');
const {
  createMomoIpnRouter,
  createSepayWebhookRouter,
  createPaymentsRouter,
  createAdminFiatOrdersRouter,
} = require('./routes/payments');
const createShopRouter = require('./routes/shop');
const createAdminShopOrdersRouter = require('./routes/adminShopOrders');
const createNftsRouter = require('./routes/nfts');
const createOwnersRouter = require('./routes/owners');
const createActivityRouter = require('./routes/activity');
const createStatsRouter = require('./routes/stats');
const createMarketEventsRouter = require('./routes/marketEvents');

/**
 * Khởi tạo ứng dụng Express (chưa gọi listen để tái sử dụng trong kiểm thử).
 */
function createApp({
  db,
  config,
  getIndexerStatus = null,
  rateLimits = {},
  liveHub = null,
  ogRenderer = null,
  emailTransport = null,
  oauthFetcher = null,
  recaptchaFetcher = null,
  fiatFetcher = null,
  fiatFulfillOrder = null,
  ethTxVerifier = null,
  telegramFetcher = null,
  now = Date.now,
}) {
  const app = express();
  let lazyRenderer = ogRenderer;
  const getOgRenderer = () => {
    if (!lazyRenderer) {
      lazyRenderer = createOgRenderer();
    }
    return lazyRenderer;
  };

  if (config?.captchaSecretGenerated === true) {
    console.warn(
      '[auth] CAPTCHA_SECRET trống: dùng khóa ngẫu nhiên, khởi động lại sẽ làm mất hiệu lực bài toán đang phát',
    );
  }

  const hasRecaptcha = Boolean(config?.recaptcha?.siteKey && config?.recaptcha?.secretKey);
  const effectiveCaptchaProvider =
    config?.captchaProvider === 'recaptcha' || (config?.captchaProvider === undefined && hasRecaptcha)
      ? 'recaptcha'
      : 'pow';

  const effectiveConfig = {
    ...config,
    cookieSecure: config?.cookieSecure ?? false,
    captchaSecret: config?.captchaSecret || crypto.randomBytes(32).toString('base64url'),
    captchaDifficulty: config?.captchaDifficulty ?? 18,
    captchaProvider: effectiveCaptchaProvider,
    publicOrigin: config?.publicOrigin ?? 'http://localhost:5173',
  };

  const notifier = createTelegramNotifier({
    config: effectiveConfig,
    fetchImpl: typeof telegramFetcher === 'function' ? telegramFetcher : fetch,
    now,
  });
  const alerts = createAlertSink({ db, notifier });
  // Cảnh báo BACKUP do script trên máy chủ ghi thẳng vào MongoDB: đọc định kỳ để báo Telegram khi sao lưu lỗi.
  if (notifier.enabled) notifier.startBackupWatch(db.collection(COLLECTIONS.alerts));
  const modeStore = createModeStore({ db, fallback: effectiveConfig.mode ?? 'IDS' });
  const blockStore = createBlockStore({ db });
  const audit = createAudit({ alerts, modeStore });

  app.disable('x-powered-by');
  app.set('trust proxy', effectiveConfig.trustProxy);
  app.use('/api', ...createApiHeaders(effectiveConfig));
  app.use(createIpBlock({ db, blockStore }));
  app.use('/api/csp-report', createCspReportRouter({ db, config: effectiveConfig, rateLimits }));
  // Webhook server-to-server của MoMo sandbox & SePay không mang header Origin của trình duyệt; bảo vệ bằng chữ ký / Apikey bắt buộc.
  app.use(
    '/api/payments/momo/ipn',
    createMomoIpnRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      fulfillOrder: fiatFulfillOrder,
      emailTransport,
      notifier,
      now,
    }),
  );
  app.use(
    '/api/payments/sepay/webhook',
    createSepayWebhookRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      fulfillOrder: fiatFulfillOrder,
      emailTransport,
      notifier,
      now,
    }),
  );
  app.use(
    '/api',
    createRateLimiter('general', { db, overrides: rateLimits, mode: effectiveConfig.mode ?? 'IDS' }),
  );
  // Chặn CSRF trước khi đọc body JSON để request giả mạo không tiêu tốn bộ nhớ parse.
  app.use('/api', createOriginCheck(effectiveConfig, { alerts, modeStore }));
  app.use(express.json({ limit: '10kb' }));
  app.use(createWaf({ modeStore, blockStore, alerts }));

  app.get('/api/health', async (req, res) => {
    const ix = getIndexerStatus ? getIndexerStatus() : null;
    let syncDoc;
    let modeDoc;
    try {
      [syncDoc, modeDoc] = await Promise.all([
        db.collection(COLLECTIONS.syncState).findOne({ _id: 'main' }, { projection: { lastBlock: 1 } }),
        db.collection(COLLECTIONS.settings).findOne({ _id: 'mode' }),
      ]);
    } catch {
      // Mất kết nối MongoDB: báo 503 để công cụ giám sát (hoặc Nginx) biết dịch vụ đang hỏng.
      return res.status(503).json({ status: 'degraded', error: { code: 'DB_UNAVAILABLE', message: 'Không kết nối được CSDL' } });
    }

    res.json({
      status: 'ok',
      chainId: effectiveConfig.chainId,
      lastSyncedBlock: syncDoc?.lastBlock ?? null,
      mode: modeDoc?.value ?? effectiveConfig.mode ?? null,
      // Trạng thái vòng đồng bộ (null khi app chạy không kèm indexer, ví dụ trong kiểm thử)
      indexer: ix && {
        running: ix.running,
        headBlock: ix.headBlock,
        lastSuccessAt: ix.lastSuccessAt,
        lastError: ix.lastError,
      },
      uptimeSec: Math.floor(process.uptime()),
      time: new Date().toISOString(),
    });
  });

  app.use('/api/config', createConfigRouter({ db, config: effectiveConfig }));
  app.use(
    '/api/auth/oauth',
    createOAuthRouter({ db, config: effectiveConfig, rateLimits, oauthFetcher, now }),
  );
  app.use(
    '/api/auth/password',
    createPasswordResetRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      emailTransport,
      recaptchaFetcher,
      now,
    }),
  );
  app.use(
    '/api/auth',
    createAuthRouter({ db, config: effectiveConfig, rateLimits, notifier, recaptchaFetcher, now }),
  );
  app.use(
    '/api/me/email',
    createMeEmailRouter({ db, config: effectiveConfig, rateLimits, emailTransport, now }),
  );
  app.use(
    '/api/me/oauth',
    createMeOAuthRouter({ db, config: effectiveConfig, rateLimits, notifier, now }),
  );
  app.use('/api/me/kyc', createMeKycRouter({ db, config: effectiveConfig, rateLimits }));
  app.use('/api/me', createMeRouter({ db, config: effectiveConfig, rateLimits, notifier }));
  app.use(
    '/api/payments',
    createPaymentsRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      fiatFetcher,
      fulfillOrder: fiatFulfillOrder,
      emailTransport,
      notifier,
      now,
    }),
  );
  app.use(
    '/api/shop',
    createShopRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      fiatFetcher,
      ethTxVerifier,
      emailTransport,
      notifier,
      now,
    }),
  );
  app.use('/api/support', createSupportRouter({ db, config: effectiveConfig, rateLimits }));
  app.use('/api/reports', createReportsRouter({ db, config: effectiveConfig, rateLimits }));
  app.use(
    '/api/admin/security',
    createAdminSecurityRouter({ db, modeStore, blockStore, audit, notifier }),
  );
  app.use('/api/admin/users', createAdminUsersRouter({ db, audit }));
  app.use('/api/admin/kyc', createAdminKycRouter({ db, config: effectiveConfig, audit }));
  app.use(
    '/api/admin/fiat-orders',
    createAdminFiatOrdersRouter({ db, config: effectiveConfig, audit, now }),
  );
  app.use(
    '/api/admin/shop-orders',
    createAdminShopOrdersRouter({
      db,
      config: effectiveConfig,
      rateLimits,
      alerts,
      modeStore,
      audit,
      emailTransport,
      notifier,
      now,
    }),
  );
  app.use('/api/admin', createAdminRouter({ db, config: effectiveConfig, audit }));
  app.use('/api/nfts', createNftsRouter({ db, config: effectiveConfig, rateLimits }));
  app.use('/api/owners', createOwnersRouter({ db, config: effectiveConfig }));
  app.use('/api/activity', createActivityRouter({ db, config: effectiveConfig }));
  app.use('/api/stats', createStatsRouter({ db, config: effectiveConfig }));
  app.use('/api/market-events', createMarketEventsRouter({ db, config: effectiveConfig }));
  if (liveHub) {
    app.use(
      '/api/stream',
      createRateLimiter('stream', { db, overrides: rateLimits, mode: effectiveConfig.mode ?? 'IDS' }),
      liveHub.router,
    );
  }

  app.use(createPublicRouter({ db, config: effectiveConfig, rateLimits, getOgRenderer }));

  // Bắt mọi đường dẫn /api/... chưa được định nghĩa
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đường dẫn',
      },
    });
  });

  // Bộ xử lý lỗi tập trung: chỉ ghi stack ra log máy chủ, không gửi về client
  app.use((err, req, res, _next) => {
    if (err instanceof ApiError) {
      const error = { code: err.code, message: err.message };
      if (Array.isArray(err.details) && err.details.length > 0) {
        error.details = err.details;
      }
      return res.status(err.status).json({ error });
    }
    // Lỗi do client (JSON hỏng → 400, body quá 10kb → 413): trả đúng mã 4xx,
    // không coi là lỗi máy chủ. Đây là dạng request mà các bài tấn công hay gửi.
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
      const code = err.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
      return res.status(err.status).json({
        error: { code, message: 'Yêu cầu không hợp lệ' },
      });
    }
    console.error(err.stack || err);
    res.status(500).json({
      error: {
        code: 'INTERNAL',
        message: 'Lỗi máy chủ',
      },
    });
  });

  return app;
}

module.exports = { createApp };
