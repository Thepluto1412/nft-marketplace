'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS } = require('../src/db/collections');
const { signVnpayParams, buildMomoIpnRawSignature } = require('../src/payments/fiat');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT_ADDR = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET_ADDR = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const VNP_SECRET = 'VNPAY_SANDBOX_TEST_SECRET_123456';
const MOMO_ACCESS = 'MOMO_ACCESS_TEST';
const MOMO_SECRET = 'MOMO_SECRET_TEST_123456';

function extractCookie(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const row = list.find((c) => c.startsWith('atelier_sid='));
  return row ? row.split(';')[0] : '';
}

async function loginWallet(baseUrl, wallet) {
  const { nonce, message } = await (
    await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ address: wallet.address }),
    })
  ).json();
  const signature = await wallet.signMessage(message);
  const res = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ nonce, signature, consentTerms: true, consentPrivacy: true }),
  });
  assert.equal(res.status, 200);
  return { cookie: extractCookie(res), user: (await res.json()).user };
}

describe('Thanh toán VND thử nghiệm (VNPay & MoMo sandbox)', () => {
  let t;
  let server;
  let baseUrl;
  const sellerWallet = Wallet.createRandom();
  const buyerWallet = Wallet.createRandom();
  const adminWallet = Wallet.createRandom();
  let buyerCookie;
  let adminCookie;
  let fulfillHook = null;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    const app = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        myNftAddress: NFT_ADDR,
        marketAddress: MARKET_ADDR,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'fiat-test-secret-with-at-least-32-characters-0001',
        disabledFeatures: ['kyc'],
        fiat: {
          vnpay: {
            tmnCode: 'TESTTMN',
            hashSecret: VNP_SECRET,
            paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
          },
          momo: {
            partnerCode: 'MOMO_TEST',
            accessKey: MOMO_ACCESS,
            secretKey: MOMO_SECRET,
            endpoint: 'https://test-payment.momo.vn/v2/gateway/api/create',
          },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
      rateLimits: {
        general: { limit: 500, windowMs: 60_000 },
        write: { limit: 100, windowMs: 60_000 },
        webhook: { limit: 100, windowMs: 60_000 },
      },
      fiatFetcher: async () =>
        new Response(
          JSON.stringify({ resultCode: 0, payUrl: 'https://test-payment.momo.vn/pay/mock-123' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      fiatFulfillOrder: async (order) => {
        if (fulfillHook) return fulfillHook(order);
        throw new Error('should not run when null');
      },
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    await t.db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      owner: adminWallet.address.toLowerCase(),
      paused: false,
      feeBps: 1000,
    });
    for (const tokenId of [1, 2]) {
      await t.db.collection(COLLECTIONS.nfts).insertOne({
        nft: NFT_ADDR,
        tokenId,
        owner: sellerWallet.address.toLowerCase(),
        ownerPos: 10,
        name: `Tác phẩm #${tokenId}`,
      });
      await t.db.collection(COLLECTIONS.listings).insertOne({
        nft: NFT_ADDR,
        tokenId,
        active: true,
        seller: sellerWallet.address.toLowerCase(),
        priceWei: '10000000000000000', // 0.01 ETH = 800,000 VND
        priceGwei: 10_000_000,
        listedBlock: 100,
        pos: 20,
      });
    }

    buyerCookie = (await loginWallet(baseUrl, buyerWallet)).cookie;
    adminCookie = (await loginWallet(baseUrl, adminWallet)).cookie;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. VNPay: từ chối sai chữ ký, từ chối sai số tiền, chống xử lý IPN trùng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    // Tạo app mặc định không có fulfillHook để kiểm chế độ sandbox_hold
    const holdApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        myNftAddress: NFT_ADDR,
        marketAddress: MARKET_ADDR,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'fiat-test-secret-with-at-least-32-characters-0002',
        disabledFeatures: ['kyc'],
        fiat: {
          vnpay: {
            tmnCode: 'TESTTMN',
            hashSecret: VNP_SECRET,
            paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
          },
          momo: { partnerCode: '', accessKey: '', secretKey: '' },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
      rateLimits: { general: { limit: 500, windowMs: 60_000 }, write: { limit: 100, windowMs: 60_000 } },
    });
    let holdSrv;
    await new Promise((r) => {
      holdSrv = holdApp.listen(0, '127.0.0.1', r);
    });
    const url = `http://127.0.0.1:${holdSrv.address().port}`;
    try {
      // Cổng MoMo chưa cấu hình khóa phải trả 404
      const noMomo = await fetch(`${url}/api/payments/fiat/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
        body: JSON.stringify({ tokenId: 1, provider: 'momo' }),
      });
      assert.equal(noMomo.status, 404);
      assert.equal((await noMomo.json()).error.code, 'PROVIDER_NOT_CONFIGURED');

      const createRes = await fetch(`${url}/api/payments/fiat/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
        body: JSON.stringify({ tokenId: 1, provider: 'vnpay' }),
      });
      assert.equal(createRes.status, 201);
      const { order, payUrl } = await createRes.json();
      assert.equal(order.amountVnd, 800_000);
      assert.ok(payUrl.startsWith('https://sandbox.vnpayment.vn/'));

      const baseParams = {
        vnp_TmnCode: 'TESTTMN',
        vnp_TxnRef: order.id,
        vnp_Amount: String(order.amountVnd * 100),
        vnp_TransactionNo: 'VNP999001',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };

      // Sai chữ ký -> RspCode 97
      const badSig = await (
        await fetch(
          `${url}/api/payments/vnpay/ipn?${new URLSearchParams({ ...baseParams, vnp_SecureHash: 'deadbeef' })}`,
        )
      ).json();
      assert.equal(badSig.RspCode, '97');

      // Sai số tiền -> RspCode 04
      const wrongAmtParams = { ...baseParams, vnp_Amount: '1000000' };
      wrongAmtParams.vnp_SecureHash = signVnpayParams(wrongAmtParams, VNP_SECRET);
      const badAmt = await (
        await fetch(`${url}/api/payments/vnpay/ipn?${new URLSearchParams(wrongAmtParams)}`)
      ).json();
      assert.equal(badAmt.RspCode, '04');

      // Đúng chữ ký lần 1 -> 00 và chuyển sang awaiting_settlement (sandbox_hold)
      const okParams = { ...baseParams, vnp_SecureHash: signVnpayParams(baseParams, VNP_SECRET) };
      const ipn1 = await (
        await fetch(`${url}/api/payments/vnpay/ipn?${new URLSearchParams(okParams)}`)
      ).json();
      assert.equal(ipn1.RspCode, '00');

      // Gửi trùng IPN lần 2 -> 02 (idempotent)
      const ipn2 = await (
        await fetch(`${url}/api/payments/vnpay/ipn?${new URLSearchParams(okParams)}`)
      ).json();
      assert.equal(ipn2.RspCode, '02');

      const detail = await (
        await fetch(`${url}/api/payments/fiat/orders/${order.id}`, {
          headers: { Cookie: buyerCookie },
        })
      ).json();
      assert.equal(detail.order.status, 'awaiting_settlement');
    } finally {
      await new Promise((r) => holdSrv.close(r));
    }
  });

  it('2. MoMo IPN (POST không cần Origin): tự đánh dấu refund_required khi chuyển NFT lỗi và admin đánh dấu đã hoàn tiền', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    fulfillHook = async () => {
      throw new Error('simulated on-chain transfer failure');
    };

    const createRes = await fetch(`${baseUrl}/api/payments/fiat/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
      body: JSON.stringify({ tokenId: 2, provider: 'momo' }),
    });
    assert.equal(createRes.status, 201);
    const { order, payUrl } = await createRes.json();
    assert.equal(payUrl, 'https://test-payment.momo.vn/pay/mock-123');

    const ipnPayload = {
      partnerCode: 'MOMO_TEST',
      orderId: order.id,
      requestId: `${order.id}R`,
      amount: order.amountVnd,
      orderInfo: 'Thanh toan thu nghiem',
      orderType: 'momo_wallet',
      transId: 777888999,
      resultCode: 0,
      message: 'Successful.',
      payType: 'qr',
      responseTime: Date.now(),
      extraData: '',
    };

    // Sai chữ ký -> 400 (dù không có Origin vẫn tới handler MoMo IPN)
    const badRes = await fetch(`${baseUrl}/api/payments/momo/ipn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...ipnPayload, signature: '00'.repeat(32) }),
    });
    assert.equal(badRes.status, 400);

    // Ký đúng HMAC-SHA256
    const raw = buildMomoIpnRawSignature(ipnPayload, MOMO_ACCESS);
    ipnPayload.signature = crypto.createHmac('sha256', MOMO_SECRET).update(raw, 'utf8').digest('hex');

    const okRes = await fetch(`${baseUrl}/api/payments/momo/ipn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ipnPayload),
    });
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).resultCode, 0);

    const afterFail = await (
      await fetch(`${baseUrl}/api/payments/fiat/orders/${order.id}`, {
        headers: { Cookie: buyerCookie },
      })
    ).json();
    assert.equal(afterFail.order.status, 'refund_required');

    // Quản trị viên đánh dấu đã hoàn tiền thử nghiệm
    const refundRes = await fetch(`${baseUrl}/api/admin/fiat-orders/${order.id}/mark-refunded`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ note: 'Đã hoàn tiền trên cổng MoMo sandbox.' }),
    });
    assert.equal(refundRes.status, 200);
    assert.equal((await refundRes.json()).order.status, 'refunded');
  });

  it('3. Thanh toán thử mô phỏng trên NFT (demo_vietqr) tạo được ngay cả khi thiếu khóa sandbox và chuyển awaiting_settlement', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const noGatewayApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        myNftAddress: NFT_ADDR,
        marketAddress: MARKET_ADDR,
        trustProxy: false,
        publicOrigin: ORIGIN,
        captchaSecret: 'fiat-test-secret-with-at-least-32-characters-0003',
        disabledFeatures: ['kyc'],
        fiat: {
          vnpay: { tmnCode: '', hashSecret: '' },
          momo: { partnerCode: '', accessKey: '', secretKey: '' },
          vndPerEth: 80_000_000,
          fulfillmentMode: 'sandbox_hold',
        },
      },
      rateLimits: { general: { limit: 500, windowMs: 60_000 }, write: { limit: 100, windowMs: 60_000 } },
    });
    let srv;
    await new Promise((r) => {
      srv = noGatewayApp.listen(0, '127.0.0.1', r);
    });
    const url = `http://127.0.0.1:${srv.address().port}`;
    try {
      const createRes = await fetch(`${url}/api/payments/fiat/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
        body: JSON.stringify({ tokenId: 2, provider: 'demo_vietqr' }),
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal(created.order.simulated, true);
      assert.equal(created.payUrl, undefined);

      const simRes = await fetch(`${url}/api/payments/fiat/orders/${created.order.id}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
        body: JSON.stringify({ outcome: 'paid' }),
      });
      assert.equal(simRes.status, 200);
      assert.equal((await simRes.json()).order.status, 'awaiting_settlement');

      // Gửi lại simulate lần 2 -> 409 ORDER_ALREADY_FINAL
      const replay = await fetch(`${url}/api/payments/fiat/orders/${created.order.id}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: buyerCookie },
        body: JSON.stringify({ outcome: 'paid' }),
      });
      assert.equal(replay.status, 409);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });
});
