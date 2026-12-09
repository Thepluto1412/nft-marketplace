'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { signVnpayParams } = require('../src/payments/fiat');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const VNP_SECRET = 'VNPAY_SHOP_TEST_SECRET_123456';

function extractCookie(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const row = list.find((c) => c.startsWith('atelier_sid='));
  return row ? row.split(';')[0] : '';
}

async function registerPassword(baseUrl, username, email) {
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

describe('Cửa hàng vật phẩm số thanh toán bằng VND (/api/shop)', () => {
  let t;
  let server;
  let baseUrl;
  let aliceCookie;
  let bobCookie;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'shop-test-secret-with-at-least-32-characters-0001',
        captchaDifficulty: 10,
        fiat: {
          vnpay: {
            tmnCode: 'SHOPTMN',
            hashSecret: VNP_SECRET,
            paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
          },
          momo: { partnerCode: '', accessKey: '', secretKey: '' },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        write: { limit: 100, windowMs: 60_000 },
        auth: { limit: 100, windowMs: 60_000 },
      },
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const alice = await registerPassword(baseUrl, 'alice_shop', 'alice.shop@example.com');
    assert.equal(alice.user.email, 'alice.shop@example.com');
    assert.equal(alice.user.emailVerified, false);
    aliceCookie = alice.cookie;
    bobCookie = (await registerPassword(baseUrl, 'bob_shop')).cookie;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Tự khởi tạo 6 vật phẩm VND mặc định và lọc đúng theo danh mục', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const all = await (await fetch(`${baseUrl}/api/shop/items`)).json();
    assert.equal(all.items.length, 6);
    assert.deepEqual(all.methods, { demo: true, vnpay: true, momo: false });

    const game = await (await fetch(`${baseUrl}/api/shop/items?category=game`)).json();
    assert.equal(game.items.length, 1);
    assert.equal(game.items[0].id, 'vnd-kiem-lam-ngoc');
    assert.equal(game.items[0].priceVnd, 79_000);
  });

  it('2. Tài khoản mật khẩu (không ví, không KYC) mua thành công bằng chế độ mô phỏng, trừ tồn kho và cấp mã sở hữu', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const beforeItem = (await (await fetch(`${baseUrl}/api/shop/items`)).json()).items.find(
      (i) => i.id === 'vnd-vinh-da-voi',
    );
    const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'demo' }),
    });
    assert.equal(createRes.status, 201);
    const { order } = await createRes.json();
    assert.equal(order.status, 'pending');
    assert.ok(order.id.startsWith('ATS'));

    // Chống IDOR: Bob không thể xác nhận đơn của Alice
    const bobTry = await fetch(`${baseUrl}/api/shop/orders/${order.id}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ outcome: 'paid' }),
    });
    assert.equal(bobTry.status, 404);

    // Alice giả lập thanh toán thành công
    const paidRes = await fetch(`${baseUrl}/api/shop/orders/${order.id}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ outcome: 'paid' }),
    });
    assert.equal(paidRes.status, 200);
    const paidBody = await paidRes.json();
    assert.equal(paidBody.order.status, 'completed');
    assert.match(paidBody.order.claimCode, /^AT-VND-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Không thể giả lập lại đơn đã hoàn tất
    const replay = await fetch(`${baseUrl}/api/shop/orders/${order.id}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ outcome: 'paid' }),
    });
    assert.equal(replay.status, 409);

    const afterItem = (await (await fetch(`${baseUrl}/api/shop/items`)).json()).items.find(
      (i) => i.id === 'vnd-vinh-da-voi',
    );
    assert.equal(afterItem.stock, beforeItem.stock - 1);
    assert.equal(afterItem.sold, beforeItem.sold + 1);
  });

  it('3. IPN VNPay sandbox xử lý đúng đơn vật phẩm ATS..., chặn trùng IPN và chuyển refund_required nếu hết hàng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    await t.db.collection(COLLECTIONS.vndItems).updateOne(
      { _id: 'vnd-kiem-lam-ngoc' },
      { $set: { stock: 1 } },
    );

    const r1 = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-kiem-lam-ngoc', provider: 'vnpay' }),
      })
    ).json();
    const r2 = await (
      await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
        body: JSON.stringify({ itemId: 'vnd-kiem-lam-ngoc', provider: 'vnpay' }),
      })
    ).json();
    assert.ok(r1.payUrl.startsWith('https://sandbox.vnpayment.vn/'));

    // Không cho dùng /simulate với đơn vnpay
    const simVnp = await fetch(`${baseUrl}/api/shop/orders/${r1.order.id}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ outcome: 'paid' }),
    });
    assert.equal(simVnp.status, 400);

    const p1 = {
      vnp_TmnCode: 'SHOPTMN',
      vnp_TxnRef: r1.order.id,
      vnp_Amount: String(r1.order.amountVnd * 100),
      vnp_TransactionNo: 'VNPSHOP1',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
    };
    p1.vnp_SecureHash = signVnpayParams(p1, VNP_SECRET);
    const ipn1 = await (await fetch(`${baseUrl}/api/payments/vnpay/ipn?${new URLSearchParams(p1)}`)).json();
    assert.equal(ipn1.RspCode, '00');

    // Gửi trùng IPN trả 02
    const ipnDup = await (await fetch(`${baseUrl}/api/payments/vnpay/ipn?${new URLSearchParams(p1)}`)).json();
    assert.equal(ipnDup.RspCode, '02');

    // Đơn thứ 2 trả tiền sau khi hết hàng -> tự đánh dấu refund_required
    const p2 = {
      vnp_TmnCode: 'SHOPTMN',
      vnp_TxnRef: r2.order.id,
      vnp_Amount: String(r2.order.amountVnd * 100),
      vnp_TransactionNo: 'VNPSHOP2',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
    };
    p2.vnp_SecureHash = signVnpayParams(p2, VNP_SECRET);
    const ipn2 = await (await fetch(`${baseUrl}/api/payments/vnpay/ipn?${new URLSearchParams(p2)}`)).json();
    assert.equal(ipn2.RspCode, '00');

    const bobOrders = await (
      await fetch(`${baseUrl}/api/shop/orders`, { headers: { Cookie: bobCookie } })
    ).json();
    const bobOrder = bobOrders.items.find((o) => o.id === r2.order.id);
    assert.equal(bobOrder.status, 'refund_required');
  });
});
