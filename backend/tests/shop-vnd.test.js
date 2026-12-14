'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { signVnpayParams } = require('../src/payments/fiat');
const { ensureVndCatalogSeeded } = require('../src/payments/catalog');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const VNP_SECRET = 'VNPAY_SHOP_TEST_SECRET_123456';
const TREASURY_ADDR = '0x1111111111111111111111111111111111111111';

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
  let ethVerifierHook = null;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;
    await t.db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      owner: TREASURY_ADDR,
      paused: false,
      feeBps: 1000,
    });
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
      ethTxVerifier: async (args) => {
        if (ethVerifierHook) return ethVerifierHook(args);
        return { tx: null, receipt: null };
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

  it('1. Tự khởi tạo vật phẩm VND mặc định, ẩn món ngừng bán và lọc đúng theo danh mục', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const all = await (await fetch(`${baseUrl}/api/shop/items`)).json();
    assert.equal(all.items.length, 5);
    assert.ok(
      !all.items.some((item) => item.id === 'vnd-ve-trien-lam'),
      'Vé của sự kiện không có thật phải ngừng bán',
    );
    assert.ok(typeof all.items[0].priceWei === 'string' && BigInt(all.items[0].priceWei) > 0n);
    assert.deepEqual(all.methods, {
      bankTransfer: false,
      vnpay: true,
      momo: false,
      paypal: false,
      sepoliaEth: true,
    });

    const game = await (await fetch(`${baseUrl}/api/shop/items?category=game`)).json();
    assert.equal(game.items.length, 1);
    assert.equal(game.items[0].id, 'vnd-kiem-lam-ngoc');
    assert.equal(game.items[0].priceVnd, 79_000);
  });

  it('2. Từ chối các phương thức mô phỏng đã gỡ, kiểm tra chống IDOR và hủy đơn chờ thanh toán', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    for (const badProvider of ['demo', 'demo_vietqr', 'demo_vnpay', 'demo_momo']) {
      const rej = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: badProvider }),
      });
      assert.equal(rej.status, 400);
      assert.equal((await rej.json()).error.code, 'VALIDATION_ERROR');
    }

    const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'vnpay' }),
    });
    assert.equal(createRes.status, 201);
    const { order } = await createRes.json();
    assert.equal(order.status, 'pending');
    assert.ok(order.id.startsWith('ATS'));

    // Chống IDOR: Bob không thể xem hoặc hủy đơn của Alice
    const bobGet = await fetch(`${baseUrl}/api/shop/orders/${order.id}`, {
      headers: { Cookie: bobCookie },
    });
    assert.equal(bobGet.status, 404);

    const bobCancel = await fetch(`${baseUrl}/api/shop/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: bobCookie },
    });
    assert.equal(bobCancel.status, 404);

    const cancelOk = await fetch(`${baseUrl}/api/shop/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(cancelOk.status, 200);
    assert.equal((await cancelOk.json()).order.status, 'cancelled');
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

    // Không còn route /simulate
    const simVnp = await fetch(`${baseUrl}/api/shop/orders/${r1.order.id}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ outcome: 'paid' }),
    });
    assert.equal(simVnp.status, 404);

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

  it('4. Thanh toán bằng ETH Sepolia không sửa hợp đồng và chống dùng lại txHash', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // Kênh ETH Sepolia
    const ethCreate = await fetch(`${baseUrl}/api/shop/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ itemId: 'vnd-dia-mua-pho', provider: 'sepolia_eth' }),
    });
    assert.equal(ethCreate.status, 201);
    const { order: ethOrder } = await ethCreate.json();
    assert.equal(ethOrder.payToAddress, TREASURY_ADDR);
    assert.ok(BigInt(ethOrder.expectedWei) > 0n);

    const txHash = `0x${'a'.repeat(64)}`;

    // Chưa xác nhận trên chuỗi -> 409
    ethVerifierHook = async () => ({ tx: null, receipt: null });
    const unconfirmed = await fetch(`${baseUrl}/api/shop/orders/${ethOrder.id}/verify-eth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(unconfirmed.status, 409);

    // Sai ví nhận -> 400
    ethVerifierHook = async () => ({
      tx: { to: '0x2222222222222222222222222222222222222222', value: ethOrder.expectedWei },
      receipt: { status: 1 },
    });
    const wrongTo = await fetch(`${baseUrl}/api/shop/orders/${ethOrder.id}/verify-eth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(wrongTo.status, 400);
    assert.equal((await wrongTo.json()).error.code, 'TX_WRONG_RECIPIENT');

    // Gửi thiếu ETH -> 400
    ethVerifierHook = async () => ({
      tx: { to: TREASURY_ADDR, value: (BigInt(ethOrder.expectedWei) - 1n).toString() },
      receipt: { status: 1 },
    });
    const tooLow = await fetch(`${baseUrl}/api/shop/orders/${ethOrder.id}/verify-eth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(tooLow.status, 400);
    assert.equal((await tooLow.json()).error.code, 'TX_AMOUNT_TOO_LOW');

    // Giao dịch hợp lệ -> 200 completed + claimCode
    ethVerifierHook = async () => ({
      tx: { to: TREASURY_ADDR, value: ethOrder.expectedWei },
      receipt: { status: 1 },
    });
    const okEth = await fetch(`${baseUrl}/api/shop/orders/${ethOrder.id}/verify-eth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(okEth.status, 200);
    const completedEth = (await okEth.json()).order;
    assert.equal(completedEth.status, 'completed');
    assert.equal(completedEth.txHash, txHash);
    assert.match(completedEth.claimCode, /^AT-VND-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Chống dùng lại cùng txHash cho một đơn hàng khác -> 409 TX_ALREADY_USED
    const secondOrder = (
      await (
        await fetch(`${baseUrl}/api/shop/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
          body: JSON.stringify({ itemId: 'vnd-dia-mua-pho', provider: 'sepolia_eth' }),
        })
      ).json()
    ).order;
    const replay = await fetch(`${baseUrl}/api/shop/orders/${secondOrder.id}/verify-eth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).error.code, 'TX_ALREADY_USED');
  });

  it('5. Gửi email biên nhận kèm mã sở hữu khi người mua đã xác minh email (best-effort)', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const receipts = [];
    let shouldFailMail = false;
    let ethHook = null;
    const srvApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'shop-receipt-test-secret-32-chars-00001',
        captchaDifficulty: 10,
        email: {
          provider: 'resend',
          from: 'Atalier <no-reply@example.com>',
          resendApiKey: 're_test_key_123456',
        },
        fiat: {
          sepay: {
            bankBin: '970415',
            accountNumber: '1234567890',
            accountName: 'NGUYEN TEST',
            webhookApiKey: 'sepay-receipt-key-123456',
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
      emailTransport: async (msg) => {
        if (shouldFailMail) throw new Error('SMTP/Resend simulated error');
        receipts.push(msg);
      },
      ethTxVerifier: async (args) => ethHook(args),
    });

    let mailSrv;
    await new Promise((resolve) => {
      mailSrv = srvApp.listen(0, '127.0.0.1', resolve);
    });
    const mailUrl = `http://127.0.0.1:${mailSrv.address().port}`;
    try {
      // Đánh dấu alice_shop đã xác minh email
      await t.db
        .collection(COLLECTIONS.users)
        .updateOne({ username: 'alice_shop' }, { $set: { emailVerified: true } });

      // Tạo đơn chuyển khoản SePay -> hoàn tất qua webhook -> phải nhận được email biên nhận
      const orderRes = await fetch(`${mailUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'bank_transfer' }),
      });
      assert.equal(orderRes.status, 201);
      const { order } = await orderRes.json();

      const hookRes = await fetch(`${mailUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Apikey sepay-receipt-key-123456',
        },
        body: JSON.stringify({
          id: 9001,
          gateway: 'VietinBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: `Thanh toan ${order.id}`,
        }),
      });
      assert.equal(hookRes.status, 200);
      assert.equal((await hookRes.json()).outcome, 'ok');
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0].to, 'alice.shop@example.com');

      const settledOrder = await t.db.collection(COLLECTIONS.vndOrders).findOne({ _id: order.id });
      assert.ok(settledOrder?.claimCode);
      assert.ok(receipts[0].text.includes(settledOrder.claimCode));
      assert.ok(receipts[0].html.includes(settledOrder.claimCode));

      // Lỗi gửi email không được làm hỏng kết quả xác nhận đơn ETH Sepolia
      shouldFailMail = true;
      const ethOrder = (
        await (
          await fetch(`${mailUrl}/api/shop/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
            body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'sepolia_eth' }),
          })
        ).json()
      ).order;
      ethHook = async () => ({
        tx: { to: TREASURY_ADDR, value: ethOrder.expectedWei },
        receipt: { status: 1 },
      });
      const txHash2 = '0x' + 'cd'.repeat(32);
      const ethDone = await fetch(`${mailUrl}/api/shop/orders/${ethOrder.id}/verify-eth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ txHash: txHash2 }),
      });
      assert.equal(ethDone.status, 200);
      assert.equal((await ethDone.json()).order.status, 'completed');
    } finally {
      if (mailSrv) {
        mailSrv.closeAllConnections?.();
        await new Promise((resolve) => mailSrv.close(resolve));
      }
    }
  });

  it('6. Đồng bộ lại danh mục: cập nhật nội dung theo mã nguồn nhưng giữ tồn kho và số đã bán', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const items = t.db.collection(COLLECTIONS.vndItems);
    await items.updateOne(
      { _id: 'vnd-dia-mua-pho' },
      { $set: { name: 'Tên cũ', description: 'Mô tả cũ', stock: 3, sold: 7 } },
    );
    await ensureVndCatalogSeeded(t.db);
    const doc = await items.findOne({ _id: 'vnd-dia-mua-pho' });
    assert.equal(doc.name, 'Mưa phùn phố cổ — Bìa đĩa số');
    assert.match(doc.description, /không kèm file nhạc/);
    assert.match(doc.description, /không phải NFT/);
    assert.equal(doc.stock, 3);
    assert.equal(doc.sold, 7);
    const ticket = await items.findOne({ _id: 'vnd-ve-trien-lam' });
    assert.equal(ticket.active, false);
  });
});
