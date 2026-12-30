'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const {
  clearPaypalTokenCache,
  vndToUsd,
  verifyPaypalCapture,
  isValidPaypalOrderId,
} = require('../src/payments/paypal');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const FAKE_CLIENT_ID = 'test-paypal-client-id-001';
const FAKE_CLIENT_SECRET = 'test-paypal-client-secret-very-secret-999';
const FAKE_TOKEN = 'A21AA-fake-paypal-access-token-xyz123';
const FAKE_LIVE_CLIENT_ID = 'test-paypal-live-client-id-002';
const FAKE_LIVE_CLIENT_SECRET = 'test-paypal-live-secret-888';
const FAKE_LIVE_TOKEN = 'A21AA-fake-paypal-live-token-abc789';
const FAKE_BOT_TOKEN = '123456789:FAKE_TELEGRAM_TOKEN_FOR_PAYPAL_TEST_1234';
const FAKE_CHAT_ID = '-100111222333';

function extractCookie(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const row = list.find((c) => c.startsWith('atelier_sid='));
  return row ? row.split(';')[0] : '';
}

async function registerUser(baseUrl, username, email) {
  const cap = await (await fetch(`${baseUrl}/api/auth/captcha?purpose=register`)).json();
  const nonce = solveChallenge(cap.challenge, cap.difficulty);
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({
      username,
      password: 'StrongPass123!',
      ...(email ? { email } : {}),
      consentTerms: true,
      consentPrivacy: true,
      captcha: { challenge: cap.challenge, nonce },
    }),
  });
  assert.equal(res.status, 201);
  return { cookie: extractCookie(res), user: (await res.json()).user };
}

function makeJsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        const key = Object.keys(headers).find((k) => k.toLowerCase() === String(name).toLowerCase());
        return key ? headers[key] : null;
      },
    },
    async json() {
      return body;
    },
  };
}

function buildCaptureResponse({
  orderId,
  paypalOrderId,
  captureId = 'CAP999888777',
  amountUsd = '1.00',
  currency = 'USD',
  status = 'COMPLETED',
  captureStatus = 'COMPLETED',
  customIdOnCapture = true,
}) {
  return {
    id: paypalOrderId,
    status,
    payer: {
      email_address: 'buyer-should-not-be-saved@example.test',
      name: { given_name: 'Private', surname: 'Buyer' },
    },
    purchase_units: [
      {
        reference_id: orderId,
        custom_id: orderId,
        payments: {
          captures: [
            {
              id: captureId,
              status: captureStatus,
              amount: { currency_code: currency, value: amountUsd },
              ...(customIdOnCapture ? { custom_id: orderId } : {}),
            },
          ],
        },
      },
    ],
  };
}

describe('Cấu hình và hàm thuần PayPal (A.1 & A.2)', () => {
  it('1. Kiểm tra cấu hình PAYPAL_CLIENT_ID/SECRET, PAYPAL_ENV, PAYPAL_VND_PER_USD', () => {
    // Mặc định là sandbox, tỷ giá 25000
    const def = loadConfig({});
    assert.equal(def.fiat.paypal.env, 'sandbox');
    assert.equal(def.fiat.paypal.apiBase, 'https://api-m.sandbox.paypal.com');
    assert.equal(def.fiat.paypal.approveHost, 'www.sandbox.paypal.com');
    assert.equal(def.fiat.paypal.vndPerUsd, 25000);
    assert.equal(def.fiat.paypal.clientId, '');
    assert.equal(def.fiat.paypal.clientSecret, '');

    // Thiếu một trong hai khóa -> lỗi
    assert.throws(
      () => loadConfig({ PAYPAL_CLIENT_ID: FAKE_CLIENT_ID }),
      /PAYPAL_CLIENT_ID.*PAYPAL_CLIENT_SECRET/,
    );
    assert.throws(
      () => loadConfig({ PAYPAL_CLIENT_SECRET: FAKE_CLIENT_SECRET }),
      /PAYPAL_CLIENT_ID.*PAYPAL_CLIENT_SECRET/,
    );

    // PAYPAL_ENV sai -> lỗi
    assert.throws(() => loadConfig({ PAYPAL_ENV: 'staging' }), /PAYPAL_ENV/);

    // Tỷ giá ngoài khoảng 1000..1_000_000 -> lỗi
    assert.throws(() => loadConfig({ PAYPAL_VND_PER_USD: '999' }), /PAYPAL_VND_PER_USD/);
    assert.throws(() => loadConfig({ PAYPAL_VND_PER_USD: '1000001' }), /PAYPAL_VND_PER_USD/);
    assert.throws(() => loadConfig({ PAYPAL_VND_PER_USD: 'abc' }), /PAYPAL_VND_PER_USD/);

    // Hợp lệ chế độ live
    const live = loadConfig({
      PAYPAL_CLIENT_ID: FAKE_LIVE_CLIENT_ID,
      PAYPAL_CLIENT_SECRET: FAKE_LIVE_CLIENT_SECRET,
      PAYPAL_ENV: 'live',
      PAYPAL_VND_PER_USD: '26000',
    });
    assert.equal(live.fiat.paypal.env, 'live');
    assert.equal(live.fiat.paypal.apiBase, 'https://api-m.paypal.com');
    assert.equal(live.fiat.paypal.approveHost, 'www.paypal.com');
    assert.equal(live.fiat.paypal.vndPerUsd, 26000);
  });

  it('2. Kiểm tra vndToUsd, isValidPaypalOrderId và verifyPaypalCapture', () => {
    assert.equal(vndToUsd(25_000, 25_000), '1.00');
    assert.equal(vndToUsd(100_000, 25_000), '4.00');
    assert.equal(vndToUsd(49_000, 25_000), '1.96');
    assert.throws(() => vndToUsd(1, 25_000), /INVALID_AMOUNT|quá nhỏ/);

    assert.equal(isValidPaypalOrderId('5O190127TN364715T'), true);
    assert.equal(isValidPaypalOrderId('abc'), false);
    assert.equal(isValidPaypalOrderId('../hack'), false);
    assert.equal(isValidPaypalOrderId('A'.repeat(41)), false);

    // Hợp lệ lấy custom_id ở purchase_units[0] khi captures[0] không có
    const okFallback = verifyPaypalCapture(
      buildCaptureResponse({
        orderId: 'ATS20261214000001ABCDEF01',
        paypalOrderId: '5O190127TN364715T',
        captureId: 'CAP001',
        amountUsd: '1.00',
        customIdOnCapture: false,
      }),
      { expectedOrderId: 'ATS20261214000001ABCDEF01', expectedAmountUsd: '1.00' },
    );
    assert.equal(okFallback.ok, true);
    assert.equal(okFallback.captureId, 'CAP001');

    // Sai loại tiền
    const wrongCurrency = verifyPaypalCapture(
      buildCaptureResponse({
        orderId: 'ATS20261214000001ABCDEF01',
        paypalOrderId: '5O190127TN364715T',
        currency: 'EUR',
        amountUsd: '1.00',
      }),
      { expectedOrderId: 'ATS20261214000001ABCDEF01', expectedAmountUsd: '1.00' },
    );
    assert.equal(wrongCurrency.ok, false);
    assert.equal(wrongCurrency.captured, true);
    assert.equal(wrongCurrency.reason, 'AMOUNT_MISMATCH');

    // Sai custom_id
    const wrongCustom = verifyPaypalCapture(
      buildCaptureResponse({
        orderId: 'ATS_OTHER_ORDER_123456',
        paypalOrderId: '5O190127TN364715T',
        amountUsd: '1.00',
      }),
      { expectedOrderId: 'ATS20261214000001ABCDEF01', expectedAmountUsd: '1.00' },
    );
    assert.equal(wrongCustom.ok, false);
    assert.equal(wrongCustom.captured, true);
    assert.equal(wrongCustom.reason, 'CUSTOM_ID_MISMATCH');

    // Trạng thái PENDING
    const pending = verifyPaypalCapture(
      buildCaptureResponse({
        orderId: 'ATS20261214000001ABCDEF01',
        paypalOrderId: '5O190127TN364715T',
        status: 'COMPLETED',
        captureStatus: 'PENDING',
        amountUsd: '1.00',
      }),
      { expectedOrderId: 'ATS20261214000001ABCDEF01', expectedAmountUsd: '1.00' },
    );
    assert.equal(pending.ok, false);
    assert.equal(pending.pending, true);
  });
});

describe('Luồng thanh toán PayPal cho Cửa hàng VND (/api/shop)', () => {
  let t;
  let server;
  let baseUrl;
  let aliceCookie;
  let bobCookie;
  let paypalHandler;
  let paypalCalls;
  let sentEmails;
  let telegramMessages;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    paypalCalls = [];
    sentEmails = [];
    telegramMessages = [];
    paypalHandler = null;

    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'paypal-test-secret-with-at-least-32-chars-0001',
        captchaDifficulty: 10,
        email: {
          provider: 'resend',
          from: 'Atalier <no-reply@example.test>',
          resendApiKey: 're_test_fake_key_0001',
        },
        telegram: {
          botToken: FAKE_BOT_TOKEN,
          chatId: FAKE_CHAT_ID,
        },
        fiat: {
          paypal: {
            clientId: FAKE_CLIENT_ID,
            clientSecret: FAKE_CLIENT_SECRET,
            env: 'sandbox',
            apiBase: 'https://api-m.sandbox.paypal.com',
            approveHost: 'www.sandbox.paypal.com',
            vndPerUsd: 25_000,
          },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
      rateLimits: {
        general: { limit: 1000, windowMs: 60_000 },
        write: { limit: 500, windowMs: 60_000 },
        auth: { limit: 500, windowMs: 60_000 },
        webhook: { limit: 500, windowMs: 60_000 },
      },
      fiatFetcher: async (url, init) => {
        const entry = {
          url: String(url),
          method: init?.method ?? 'GET',
          headers: init?.headers ?? {},
          body: init?.body ?? null,
        };
        paypalCalls.push(entry);
        if (paypalHandler) return paypalHandler(entry);
        throw new Error(`Unexpected PayPal fetch: ${entry.method} ${entry.url}`);
      },
      emailTransport: async (msg) => {
        sentEmails.push(msg);
      },
      telegramFetcher: async (_url, init) => {
        const body = init?.body ? JSON.parse(init.body) : null;
        if (body?.text) telegramMessages.push(body.text);
        return makeJsonResponse(200, { ok: true, result: { message_id: 1 } });
      },
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const alice = await registerUser(baseUrl, 'alice_pp', 'alice.pp@example.test');
    aliceCookie = alice.cookie;
    await t.db
      .collection(COLLECTIONS.users)
      .updateOne({ username: 'alice_pp' }, { $set: { emailVerified: true } });

    bobCookie = (await registerUser(baseUrl, 'bob_pp')).cookie;
  });

  beforeEach(() => {
    clearPaypalTokenCache();
    if (paypalCalls) paypalCalls.length = 0;
    if (sentEmails) sentEmails.length = 0;
    if (telegramMessages) telegramMessages.length = 0;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (t && !t.unavailable) await t.drop();
  });

  it('3. GET /api/shop/items trả methods.paypal, paypal info và priceUsd khi đã cấu hình; false/null khi chưa', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await (await fetch(`${baseUrl}/api/shop/items`)).json();
    assert.equal(res.methods.paypal, true);
    assert.deepEqual(res.paypal, { env: 'sandbox', vndPerUsd: 25_000 });
    const vinh = res.items.find((i) => i.id === 'vnd-vinh-da-voi');
    assert.equal(vinh.priceVnd, 25_000);
    assert.equal(vinh.priceUsd, '1.00');

    // Máy chủ chưa cấu hình PayPal -> false và null
    const uncfgApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'paypal-uncfg-secret-at-least-32-chars-0001',
        fiat: { vndPerEth: 80_000_000 },
      },
      rateLimits: { general: { limit: 200, windowMs: 60_000 } },
    });
    let uncfgSrv;
    await new Promise((resolve) => {
      uncfgSrv = uncfgApp.listen(0, '127.0.0.1', resolve);
    });
    try {
      const uncfgUrl = `http://127.0.0.1:${uncfgSrv.address().port}`;
      const uncfgData = await (await fetch(`${uncfgUrl}/api/shop/items`)).json();
      assert.equal(uncfgData.methods.paypal, false);
      assert.equal(uncfgData.paypal, null);
      assert.equal(uncfgData.items[0].priceUsd, null);
    } finally {
      uncfgSrv.closeAllConnections?.();
      await new Promise((resolve) => uncfgSrv.close(resolve));
    }
  });

  it('4. Tạo đơn gửi đúng Basic auth, Bearer, PayPal-Request-Id, amountUsd, custom_id, return/cancel URL và lưu testMode=true', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        return makeJsonResponse(201, {
          id: 'PPORDER100001',
          status: 'PAYER_ACTION_REQUIRED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDER100001',
            },
          ],
        });
      }
      throw new Error(`Unexpected call ${call.url}`);
    };

    const res = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.payUrl, 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDER100001');
    assert.equal(data.order.currency, 'USD');
    assert.equal(data.order.amountUsd, '1.00');
    assert.equal(data.order.testMode, true);
    assert.equal(data.order.statusNote, 'Đang chờ thanh toán bằng USD qua PayPal.');

    assert.equal(paypalCalls.length, 2);
    const tokenCall = paypalCalls[0];
    assert.equal(tokenCall.url, 'https://api-m.sandbox.paypal.com/v1/oauth2/token');
    const expectedBasic = `Basic ${Buffer.from(`${FAKE_CLIENT_ID}:${FAKE_CLIENT_SECRET}`).toString('base64')}`;
    assert.equal(tokenCall.headers.Authorization, expectedBasic);
    assert.equal(tokenCall.body, 'grant_type=client_credentials');

    const createCall = paypalCalls[1];
    assert.equal(createCall.url, 'https://api-m.sandbox.paypal.com/v2/checkout/orders');
    assert.equal(createCall.headers.Authorization, `Bearer ${FAKE_TOKEN}`);
    assert.equal(createCall.headers['PayPal-Request-Id'], `create-${data.order.id}`);
    const body = JSON.parse(createCall.body);
    assert.equal(body.intent, 'CAPTURE');
    assert.equal(body.purchase_units[0].custom_id, data.order.id);
    assert.equal(body.purchase_units[0].amount.currency_code, 'USD');
    assert.equal(body.purchase_units[0].amount.value, '1.00');
    assert.equal(
      body.payment_source.paypal.experience_context.return_url,
      `${ORIGIN}/api/shop/paypal/return`,
    );
    assert.equal(
      body.payment_source.paypal.experience_context.cancel_url,
      `${ORIGIN}/api/shop/paypal/cancel`,
    );

    const dbOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: data.order.id });
    assert.equal(dbOrder.paypalOrderId, 'PPORDER100001');
    assert.equal(dbOrder.testMode, true);
  });

  it('5. Link duyệt ở host lạ -> đánh dấu đơn failed và trả 502', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      return makeJsonResponse(201, {
        id: 'PPORDERBADHOST1',
        status: 'CREATED',
        links: [{ rel: 'approve', href: 'https://evil.example.test/steal' }],
      });
    };

    const res = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
    });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error.code, 'PAYMENT_PROVIDER_UNAVAILABLE');

    const failedOrder = await t.db
      .collection(COLLECTIONS.vndOrders)
      .findOne({ provider: 'paypal', status: 'failed' }, { sort: { createdAt: -1 } });
    assert.ok(failedOrder);
    assert.equal(failedOrder.status, 'failed');
  });

  it('6. Quay về sau capture COMPLETED: đơn completed, không còn chữ thử nghiệm (mã, ghi chú, email, Telegram), stock/sold không đổi, không lưu thông tin người mua, quay về lần 2 không capture lại', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const beforeItem = await t.db.collection(COLLECTIONS.vndItems).findOne({ _id: 'vnd-vinh-da-voi' });
    let createdOrderId = null;

    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDEROK10002',
          status: 'CREATED',
          links: [
            { rel: 'approve', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDEROK10002' },
          ],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDEROK10002/capture')) {
        return makeJsonResponse(
          201,
          buildCaptureResponse({
            orderId: createdOrderId,
            paypalOrderId: 'PPORDEROK10002',
            captureId: 'CAPOK10002',
            amountUsd: '1.00',
          }),
        );
      }
      throw new Error(`Unexpected call ${call.url}`);
    };

    const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
    });
    assert.equal(createRes.status, 201);
    const { order } = await createRes.json();

    // Quay về lần 1
    const ret1 = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDEROK10002&PayerID=PAYER1`, {
      redirect: 'manual',
    });
    assert.equal(ret1.status, 302);
    assert.equal(
      ret1.headers.get('location'),
      `${ORIGIN}/shop?vndOrder=${order.id}&paypal=success`,
    );

    const dbOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
    assert.equal(dbOrder.status, 'completed');
    assert.equal(dbOrder.testMode, true);
    assert.equal(dbOrder.claimCode.startsWith('TEST-'), false);
    assert.equal(dbOrder.statusNote, 'Thanh toán PayPal thành công. Đã cấp mã sở hữu ấn bản số ngoài chuỗi.');
    assert.equal(dbOrder.paypalCaptureId, 'CAPOK10002');
    assert.equal(dbOrder.paypalStatus, 'COMPLETED');
    // Không lưu thông tin người mua từ PayPal
    assert.equal(dbOrder.payer, undefined);
    assert.equal(JSON.stringify(dbOrder).includes('buyer-should-not-be-saved'), false);

    // stock và sold không đổi vì testMode=true
    const afterItem = await t.db.collection(COLLECTIONS.vndItems).findOne({ _id: 'vnd-vinh-da-voi' });
    assert.equal(afterItem.stock, beforeItem.stock);
    assert.equal(afterItem.sold, beforeItem.sold);

    // Email biên nhận và tin Telegram báo đơn đều không ghi thử nghiệm
    assert.equal(sentEmails.length, 1);
    assert.equal(/thử nghiệm|TEST-/i.test(sentEmails[0].subject), false);
    assert.ok(telegramMessages.some((m) => m.includes('qua PayPal')));
    assert.equal(telegramMessages.some((m) => /thử nghiệm/i.test(m)), false);

    // Quay về lần 2 -> không gọi capture lần 2 và không gửi thêm email
    const captureCountBefore = paypalCalls.filter((c) => c.url.endsWith('/capture')).length;
    assert.equal(captureCountBefore, 1);
    const ret2 = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDEROK10002&PayerID=PAYER1`, {
      redirect: 'manual',
    });
    assert.equal(ret2.status, 302);
    assert.equal(
      ret2.headers.get('location'),
      `${ORIGIN}/shop?vndOrder=${order.id}&paypal=success`,
    );
    const captureCountAfter = paypalCalls.filter((c) => c.url.endsWith('/capture')).length;
    assert.equal(captureCountAfter, 1);
    assert.equal(sentEmails.length, 1);
  });

  it('7. Capture COMPLETED nhưng sai số tiền -> refund_required, ghi cảnh báo FIAT_AMOUNT_MISMATCH, không cấp mã sở hữu', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let createdOrderId = null;
    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDERMISMATCH1',
          status: 'CREATED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERMISMATCH1',
            },
          ],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDERMISMATCH1/capture')) {
        return makeJsonResponse(
          201,
          buildCaptureResponse({
            orderId: createdOrderId,
            paypalOrderId: 'PPORDERMISMATCH1',
            captureId: 'CAPMISMATCH1',
            amountUsd: '0.50', // Sai so với 1.00 USD
          }),
        );
      }
      throw new Error(`Unexpected call ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    const ret = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDERMISMATCH1`, {
      redirect: 'manual',
    });
    assert.equal(ret.status, 302);
    assert.equal(ret.headers.get('location'), `${ORIGIN}/shop?vndOrder=${order.id}&paypal=error`);

    const dbOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
    assert.equal(dbOrder.status, 'refund_required');
    assert.ok(dbOrder.refundReason);
    assert.equal(dbOrder.claimCode, undefined);

    const alert = await t.db.collection(COLLECTIONS.alerts).findOne({
      type: 'FIAT_AMOUNT_MISMATCH',
      'evidence.orderId': order.id,
    });
    assert.ok(alert);
  });

  it('8. Capture trả 422 ORDER_ALREADY_CAPTURED -> gọi GET đơn rồi settle thành công', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let createdOrderId = null;
    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDERALREADY1',
          status: 'CREATED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERALREADY1',
            },
          ],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDERALREADY1/capture')) {
        return makeJsonResponse(422, {
          name: 'UNPROCESSABLE_ENTITY',
          debug_id: 'dbg-already-1',
          details: [{ issue: 'ORDER_ALREADY_CAPTURED' }],
        });
      }
      if (call.method === 'GET' && call.url.endsWith('/v2/checkout/orders/PPORDERALREADY1')) {
        return makeJsonResponse(
          200,
          buildCaptureResponse({
            orderId: createdOrderId,
            paypalOrderId: 'PPORDERALREADY1',
            captureId: 'CAPALREADY1',
            amountUsd: '1.00',
          }),
        );
      }
      throw new Error(`Unexpected call ${call.method} ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    const ret = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDERALREADY1`, {
      redirect: 'manual',
    });
    assert.equal(ret.status, 302);
    assert.equal(ret.headers.get('location'), `${ORIGIN}/shop?vndOrder=${order.id}&paypal=success`);

    assert.ok(
      paypalCalls.some(
        (c) => c.method === 'GET' && c.url.endsWith('/v2/checkout/orders/PPORDERALREADY1'),
      ),
    );
    const dbOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
    assert.equal(dbOrder.status, 'completed');
    assert.equal(dbOrder.paypalCaptureId, 'CAPALREADY1');
  });

  it('9. Hủy đơn rồi mới quay về bằng cùng token -> không gọi capture', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        return makeJsonResponse(201, {
          id: 'PPORDERCANCEL1',
          status: 'CREATED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERCANCEL1',
            },
          ],
        });
      }
      throw new Error(`Không được gọi capture sau khi đơn đã hủy: ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    const cancelRes = await fetch(`${baseUrl}/api/shop/paypal/cancel?token=PPORDERCANCEL1`, {
      redirect: 'manual',
    });
    assert.equal(cancelRes.status, 302);
    assert.equal(
      cancelRes.headers.get('location'),
      `${ORIGIN}/shop?vndOrder=${order.id}&paypal=cancelled`,
    );

    const callsBeforeReturn = paypalCalls.length;
    const retAfterCancel = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDERCANCEL1`, {
      redirect: 'manual',
    });
    assert.equal(retAfterCancel.status, 302);
    assert.equal(
      retAfterCancel.headers.get('location'),
      `${ORIGIN}/shop?vndOrder=${order.id}&paypal=cancelled`,
    );
    assert.equal(paypalCalls.length, callsBeforeReturn);
  });

  it('9b. Capture PENDING rồi quá hạn 15 phút: kiểm tra lại chỉ đọc đơn PayPal (GET), không capture lần 2, không hết hạn, giao khi COMPLETED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let createdOrderId = null;
    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDERPEND01',
          status: 'CREATED',
          links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERPEND01' }],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDERPEND01/capture')) {
        return makeJsonResponse(
          201,
          buildCaptureResponse({
            orderId: createdOrderId,
            paypalOrderId: 'PPORDERPEND01',
            captureId: 'CAPPEND01',
            captureStatus: 'PENDING',
          }),
        );
      }
      if (call.method === 'GET' && call.url.endsWith('/v2/checkout/orders/PPORDERPEND01')) {
        return makeJsonResponse(
          200,
          buildCaptureResponse({ orderId: createdOrderId, paypalOrderId: 'PPORDERPEND01', captureId: 'CAPPEND01' }),
        );
      }
      throw new Error(`Unexpected call ${call.method} ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    const ret = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDERPEND01&PayerID=PAYER9`, {
      redirect: 'manual',
    });
    assert.equal(ret.headers.get('location'), `${ORIGIN}/shop?vndOrder=${order.id}&paypal=pending`);
    const pendingDoc = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
    assert.equal(pendingDoc.status, 'pending');
    assert.equal(pendingDoc.paypalStatus, 'PENDING');

    // Quá thời hạn 15 phút của đơn trong lúc PayPal còn xử lý.
    await t.db
      .collection(COLLECTIONS.vndOrders)
      .updateOne({ _id: order.id }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });

    const retry = await fetch(`${baseUrl}/api/shop/orders/${order.id}/paypal-capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: '{}',
    });
    assert.equal(retry.status, 200);
    const retryBody = await retry.json();
    assert.equal(retryBody.paypalResult, 'success');
    assert.equal(retryBody.order.status, 'completed');
    assert.equal(paypalCalls.filter((c) => c.url.endsWith('/capture')).length, 1);
    assert.equal(paypalCalls.filter((c) => c.method === 'GET').length, 1);
  });

  it('9c. Người mua bấm hủy đúng lúc PayPal đang capture: tiền đã thu nên đơn vẫn được giao', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let createdOrderId = null;
    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDERRACE01',
          status: 'CREATED',
          links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERRACE01' }],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDERRACE01/capture')) {
        // Lệnh hủy của người mua tới máy chủ trong lúc PayPal đang thu tiền.
        await t.db
          .collection(COLLECTIONS.vndOrders)
          .updateOne({ _id: createdOrderId, status: 'pending' }, { $set: { status: 'cancelled' } });
        return makeJsonResponse(
          201,
          buildCaptureResponse({ orderId: createdOrderId, paypalOrderId: 'PPORDERRACE01', captureId: 'CAPRACE01' }),
        );
      }
      throw new Error(`Unexpected call ${call.method} ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    const ret = await fetch(`${baseUrl}/api/shop/paypal/return?token=PPORDERRACE01&PayerID=PAYER8`, {
      redirect: 'manual',
    });
    assert.equal(ret.headers.get('location'), `${ORIGIN}/shop?vndOrder=${order.id}&paypal=success`);
    const doc = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
    assert.equal(doc.status, 'completed');
    assert.equal(doc.claimCode.startsWith('TEST-'), false);
    assert.equal(doc.paypalCaptureId, 'CAPRACE01');
  });

  it('10. Token sai định dạng -> chuyển về paypal=error và không gọi PayPal', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    paypalHandler = async () => {
      throw new Error('Không được gọi PayPal khi token sai định dạng');
    };

    const res = await fetch(`${baseUrl}/api/shop/paypal/return?token=bad_token!`, {
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), `${ORIGIN}/shop?paypal=error`);
    assert.equal(paypalCalls.length, 0);
  });

  it('11. Hai đơn liên tiếp chỉ xin access token một lần và log không lộ secret hay token', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const capturedLogs = [];
    const origWarn = console.warn;
    const origLog = console.log;
    const origError = console.error;
    const sink = (...args) => capturedLogs.push(args.map(String).join(' '));
    console.warn = sink;
    console.log = sink;
    console.error = sink;

    let seq = 0;
    try {
      paypalHandler = async (call) => {
        if (call.url.endsWith('/v1/oauth2/token')) {
          return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
        }
        seq += 1;
        if (seq === 3) {
          // Giả lập lỗi 422 để kích hoạt ghi log lỗi PayPal
          return makeJsonResponse(422, {
            name: 'UNPROCESSABLE_ENTITY',
            debug_id: 'dbg-safe-log-123',
            details: [{ issue: 'INSTRUMENT_DECLINED' }],
          });
        }
        const ppId = `PPORDERSEQ00${seq}`;
        return makeJsonResponse(201, {
          id: ppId,
          status: 'CREATED',
          links: [
            { rel: 'payer-action', href: `https://www.sandbox.paypal.com/checkoutnow?token=${ppId}` },
          ],
        });
      };

      const r1 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      });
      assert.equal(r1.status, 201);

      const r2 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      });
      assert.equal(r2.status, 201);

      // Chỉ xin access token 1 lần cho cả 2 đơn liên tiếp
      const oauthCalls = paypalCalls.filter((c) => c.url.endsWith('/v1/oauth2/token'));
      assert.equal(oauthCalls.length, 1);

      // Gây lỗi lần 3 để kiểm tra nội dung log
      const r3 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      });
      assert.equal(r3.status, 502);

      const allLogs = capturedLogs.join('\n');
      assert.ok(allLogs.includes('dbg-safe-log-123'));
      assert.ok(allLogs.includes('INSTRUMENT_DECLINED'));
      assert.equal(allLogs.includes(FAKE_CLIENT_SECRET), false);
      assert.equal(allLogs.includes(FAKE_TOKEN), false);
      assert.equal(allLogs.includes('Basic '), false);
      assert.equal(allLogs.includes('Bearer '), false);
    } finally {
      console.warn = origWarn;
      console.log = origLog;
      console.error = origError;
    }
  });

  it('12. paypal-capture: người khác gọi trả 404, chủ đơn gọi capture thành công; INSTRUMENT_DECLINED trả declined', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let createdOrderId = null;
    let captureBehavior = 'declined';
    paypalHandler = async (call) => {
      if (call.url.endsWith('/v1/oauth2/token')) {
        return makeJsonResponse(200, { access_token: FAKE_TOKEN, expires_in: 3600 });
      }
      if (call.url.endsWith('/v2/checkout/orders')) {
        createdOrderId = JSON.parse(call.body).purchase_units[0].custom_id;
        return makeJsonResponse(201, {
          id: 'PPORDERRETRY01',
          status: 'CREATED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDERRETRY01',
            },
          ],
        });
      }
      if (call.url.endsWith('/v2/checkout/orders/PPORDERRETRY01/capture')) {
        if (captureBehavior === 'declined') {
          return makeJsonResponse(422, {
            name: 'UNPROCESSABLE_ENTITY',
            debug_id: 'dbg-declined-1',
            details: [{ issue: 'INSTRUMENT_DECLINED' }],
          });
        }
        return makeJsonResponse(
          201,
          buildCaptureResponse({
            orderId: createdOrderId,
            paypalOrderId: 'PPORDERRETRY01',
            captureId: 'CAPRETRY01',
            amountUsd: '1.00',
          }),
        );
      }
      throw new Error(`Unexpected call ${call.url}`);
    };

    const { order } = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      })
    ).json();

    // Bob không phải chủ đơn -> 404
    const bobRes = await fetch(`${baseUrl}/api/shop/orders/${order.id}/paypal-capture`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: bobCookie },
    });
    assert.equal(bobRes.status, 404);

    // Lần 1: INSTRUMENT_DECLINED
    const decRes = await fetch(`${baseUrl}/api/shop/orders/${order.id}/paypal-capture`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(decRes.status, 200);
    const decData = await decRes.json();
    assert.equal(decData.paypalResult, 'declined');
    assert.equal(decData.order.status, 'pending');

    // Lần 2: thành công
    captureBehavior = 'ok';
    const okRes = await fetch(`${baseUrl}/api/shop/orders/${order.id}/paypal-capture`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.paypalResult, 'success');
    assert.equal(okData.order.status, 'completed');
    assert.equal(okData.order.claimCode.startsWith('TEST-'), false);
  });

  it('13. PAYPAL_ENV=live: testMode=false, trừ stock như đơn thường, chỉ chấp nhận www.paypal.com', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    let liveApproveHost = 'www.sandbox.paypal.com'; // ban đầu trả nhầm host sandbox -> phải từ chối
    let liveOrderId = null;

    const liveApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'paypal-live-secret-at-least-32-chars-0001',
        fiat: {
          paypal: {
            clientId: FAKE_LIVE_CLIENT_ID,
            clientSecret: FAKE_LIVE_CLIENT_SECRET,
            env: 'live',
            apiBase: 'https://api-m.paypal.com',
            approveHost: 'www.paypal.com',
            vndPerUsd: 25_000,
          },
          vndPerEth: 80_000_000,
        },
      },
      rateLimits: {
        general: { limit: 200, windowMs: 60_000 },
        write: { limit: 200, windowMs: 60_000 },
        webhook: { limit: 200, windowMs: 60_000 },
      },
      fiatFetcher: async (url, init) => {
        const u = String(url);
        if (u === 'https://api-m.paypal.com/v1/oauth2/token') {
          return makeJsonResponse(200, { access_token: FAKE_LIVE_TOKEN, expires_in: 3600 });
        }
        if (u === 'https://api-m.paypal.com/v2/checkout/orders') {
          liveOrderId = JSON.parse(init.body).purchase_units[0].custom_id;
          return makeJsonResponse(201, {
            id: 'PPLIVEORDER01',
            status: 'CREATED',
            links: [
              {
                rel: 'payer-action',
                href: `https://${liveApproveHost}/checkoutnow?token=PPLIVEORDER01`,
              },
            ],
          });
        }
        if (u === 'https://api-m.paypal.com/v2/checkout/orders/PPLIVEORDER01/capture') {
          return makeJsonResponse(
            201,
            buildCaptureResponse({
              orderId: liveOrderId,
              paypalOrderId: 'PPLIVEORDER01',
              captureId: 'CAPLIVE01',
              amountUsd: '1.00',
            }),
          );
        }
        throw new Error(`Unexpected live call ${u}`);
      },
    });

    let liveSrv;
    await new Promise((resolve) => {
      liveSrv = liveApp.listen(0, '127.0.0.1', resolve);
    });
    const liveUrl = `http://127.0.0.1:${liveSrv.address().port}`;
    try {
      // Host sandbox bị từ chối khi PAYPAL_ENV=live
      const badRes = await fetch(`${liveUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      });
      assert.equal(badRes.status, 502);

      // Host www.paypal.com hợp lệ
      liveApproveHost = 'www.paypal.com';
      const beforeItem = await t.db.collection(COLLECTIONS.vndItems).findOne({ _id: 'vnd-vinh-da-voi' });

      const okCreate = await fetch(`${liveUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'paypal' }),
      });
      assert.equal(okCreate.status, 201);
      const { order, payUrl } = await okCreate.json();
      assert.equal(order.testMode, false);
      assert.ok(payUrl.startsWith('https://www.paypal.com/'));

      const ret = await fetch(`${liveUrl}/api/shop/paypal/return?token=PPLIVEORDER01`, {
        redirect: 'manual',
      });
      assert.equal(ret.status, 302);
      assert.equal(ret.headers.get('location'), `${ORIGIN}/shop?vndOrder=${order.id}&paypal=success`);

      const dbOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
      assert.equal(dbOrder.status, 'completed');
      assert.equal(dbOrder.testMode, false);
      assert.match(dbOrder.claimCode, /^AT-VND-/);
      assert.equal(dbOrder.claimCode.startsWith('TEST-'), false);

      const afterItem = await t.db.collection(COLLECTIONS.vndItems).findOne({ _id: 'vnd-vinh-da-voi' });
      assert.equal(afterItem.stock, beforeItem.stock - 1);
      assert.equal(afterItem.sold, beforeItem.sold + 1);
    } finally {
      liveSrv.closeAllConnections?.();
      await new Promise((resolve) => liveSrv.close(resolve));
    }
  });

  it('14. POST /api/payments/fiat/orders với provider="paypal" trả 400 VALIDATION_ERROR', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/api/payments/fiat/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ tokenId: '1', provider: 'paypal' }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'VALIDATION_ERROR');
  });
});
