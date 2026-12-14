'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { solveChallenge } = require('../src/auth/captcha');
const { COLLECTIONS } = require('../src/db/collections');
const {
  resolveBank,
  crc16Ccitt,
  buildVietQrPayload,
  renderQrSvgDataUri,
} = require('../src/payments/vietqr');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const SEPAY_API_KEY = 'sepay_webhook_secret_key_for_test_1234';

function extractCookie(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const row = list.find((c) => c.startsWith('atelier_sid='));
  return row ? row.split(';')[0] : '';
}

async function registerPassword(baseUrl, username) {
  const cap = await (await fetch(`${baseUrl}/api/auth/captcha?purpose=register`)).json();
  const nonce = solveChallenge(cap.challenge, cap.difficulty);
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({
      username,
      password: 'StrongPass123!',
      consentTerms: true,
      consentPrivacy: true,
      captcha: { challenge: cap.challenge, nonce },
    }),
  });
  assert.equal(res.status, 201);
  return extractCookie(res);
}

describe('VietQR EMVCo & SePay Webhook (/api/payments/sepay/webhook)', () => {
  it('1. CRC-16/CCITT-FALSE, tra cứu ngân hàng và sinh chuỗi + ảnh QR SVG hợp lệ', () => {
    assert.equal(crc16Ccitt('123456789'), '29B1');
    assert.deepEqual(resolveBank('MBBank'), { bin: '970422', name: 'MBBank' });
    assert.deepEqual(resolveBank('Agribank'), { bin: '970405', name: 'Agribank' });
    assert.deepEqual(resolveBank('LPBank'), { bin: '970449', name: 'LPBank' });
    assert.deepEqual(resolveBank('Timo'), { bin: '963388', name: 'Timo' });
    assert.deepEqual(resolveBank('970436'), { bin: '970436', name: 'Vietcombank' });

    const payload = buildVietQrPayload({
      bankBin: '970422',
      accountNumber: '0123456789',
      amountVnd: 25000,
      description: 'ATS20261210TEST1',
    });
    assert.ok(payload.startsWith('000201010212'));
    assert.ok(payload.includes('A000000727'));
    assert.ok(payload.includes('970422'));
    assert.ok(payload.includes('QRIBFTTA'));
    assert.ok(payload.includes('5303704'));
    assert.ok(payload.includes('ATS20261210TEST1'));
    assert.match(payload, /6304[0-9A-F]{4}$/);

    const dataUri = renderQrSvgDataUri(payload);
    assert.ok(dataUri.startsWith('data:image/svg+xml;base64,'));
    const decodedSvg = Buffer.from(dataUri.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8');
    assert.ok(decodedSvg.includes('<svg ') && decodedSvg.includes('<rect '));
  });

  describe('2. Luồng đơn hàng bank_transfer + Webhook SePay', () => {
    let t;
    let server;
    let baseUrl;
    let aliceCookie;

    before(async () => {
      t = await openTestDb();
      if (t.unavailable) return;
      const app = createApp({
        db: t.db,
        config: {
          chainId: 11155111,
          trustProxy: false,
          publicOrigin: ORIGIN,
          captchaSecret: 'sepay-test-secret-with-at-least-32-characters-0001',
          captchaDifficulty: 10,
          fiat: {
            vnpay: { tmnCode: '', hashSecret: '' },
            momo: { partnerCode: '', accessKey: '', secretKey: '' },
            sepay: {
              bankBin: '970422',
              bankName: 'MBBank',
              accountNumber: '0123456789',
              accountName: 'NGUYEN VAN TEST',
              webhookApiKey: SEPAY_API_KEY,
            },
            vndPerEth: 80_000_000,
            fulfillmentMode: 'sandbox_hold',
          },
        },
        rateLimits: {
          general: { limit: 500, windowMs: 60_000 },
          write: { limit: 100, windowMs: 60_000 },
          auth: { limit: 100, windowMs: 60_000 },
          webhook: { limit: 100, windowMs: 60_000 },
        },
      });
      await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      aliceCookie = await registerPassword(baseUrl, 'alice_sepay');
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (t && !t.unavailable) await t.drop();
    });

    it('Từ chối sai Apikey, từ chối sai số tiền, chốt đơn khi chuyển đủ và chống trùng webhook', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const cfgRes = await (await fetch(`${baseUrl}/api/config`)).json();
      assert.equal(cfgRes.fiatSandbox.bankTransfer, true);

      const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'bank_transfer' }),
      });
      assert.equal(createRes.status, 201);
      const { order } = await createRes.json();
      assert.equal(order.provider, 'bank_transfer');
      assert.equal(order.status, 'pending');
      assert.equal(order.bankTransfer.bankName, 'MBBank');
      assert.equal(order.bankTransfer.transferCode, order.id);
      assert.ok(order.bankTransfer.qrDataUri.startsWith('data:image/svg+xml;base64,'));

      // Sai Apikey -> 401
      const badAuth = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Apikey wrong' },
        body: JSON.stringify({ id: 1, transferType: 'in', transferAmount: order.amountVnd, content: order.id }),
      });
      assert.equal(badAuth.status, 401);

      // Chuyển ra (transferType: out) -> bỏ qua
      const outRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({ id: 2, transferType: 'out', transferAmount: order.amountVnd, content: order.id }),
      });
      assert.equal(outRes.status, 200);
      assert.equal((await outRes.json()).ignored, true);

      // Sai số tiền -> outcome amount_mismatch, đơn vẫn pending
      const lowRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 3,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd - 1000,
          content: `Thanh toan ${order.id}`,
        }),
      });
      assert.equal(lowRes.status, 200);
      assert.equal((await lowRes.json()).outcome, 'amount_mismatch');

      // Chuyển đủ đúng mã đơn -> chốt đơn + cấp mã sở hữu
      const okRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 92704,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: `CHUYEN KHOAN ${order.id} OK`,
          referenceCode: 'FT261210001',
        }),
      });
      assert.equal(okRes.status, 200);
      assert.equal((await okRes.json()).outcome, 'ok');

      // Trùng webhook cùng id=92704 -> already_processed
      const dupRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 92704,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: order.id,
        }),
      });
      assert.equal(dupRes.status, 200);
      assert.equal((await dupRes.json()).outcome, 'already_processed');

      // Lấy chi tiết đơn hàng kiểm tra trạng thái & mã sở hữu
      const detail = await (
        await fetch(`${baseUrl}/api/shop/orders/${order.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(detail.order.status, 'completed');
      assert.match(detail.order.claimCode, /^AT-VND-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    });

    it('Đơn NFT không nhận chuyển khoản ngân hàng dù SePay đã cấu hình', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const res = await fetch(`${baseUrl}/api/payments/fiat/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ tokenId: 1, provider: 'bank_transfer' }),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, 'BANK_TRANSFER_NOT_FOR_NFT');
      assert.equal(await t.db.collection(COLLECTIONS.fiatOrders).countDocuments({}), 0);
    });
  });
});
