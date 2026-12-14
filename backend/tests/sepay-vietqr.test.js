'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { solveChallenge } = require('../src/auth/captcha');
const { createSession } = require('../src/auth/sessions');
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

async function waitForAlert(db, filter, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const doc = await db.collection(COLLECTIONS.alerts).findOne(filter);
    if (doc) return doc;
    await new Promise((r) => setTimeout(r, 25));
  }
  return db.collection(COLLECTIONS.alerts).findOne(filter);
}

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
    let adminCookie;
    const ADMIN_ADDR = '0x2222222222222222222222222222222222222222';

    before(async () => {
      t = await openTestDb();
      if (t.unavailable) return;
      await t.db
        .collection(COLLECTIONS.chainState)
        .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } }, { upsert: true });
      const nowDate = new Date();
      const adminInsert = await t.db.collection(COLLECTIONS.users).insertOne({
        kind: 'wallet',
        address: ADMIN_ADDR,
        createdAt: nowDate,
        lastLoginAt: nowDate,
        consent: { terms: 1, privacy: 1, at: nowDate },
      });
      const adminSid = await createSession(t.db, adminInsert.insertedId, 'wallet');
      adminCookie = `atelier_sid=${adminSid}`;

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

    it('Nội dung chuyển khoản có dấu cách hoặc dấu chấm chen giữa mã đơn vẫn khớp đơn', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const createRes = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-vinh-da-voi', provider: 'bank_transfer' }),
      });
      assert.equal(createRes.status, 201);
      const { order } = await createRes.json();
      const splitContent = `MBVCB.999.${order.id.slice(0, 7)} ${order.id.slice(7, 15)}.${order.id.slice(15)}-BANHANG`;

      const hookRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 93001,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: splitContent,
        }),
      });
      assert.equal(hookRes.status, 200);
      assert.equal((await hookRes.json()).outcome, 'ok');

      const detail = await (
        await fetch(`${baseUrl}/api/shop/orders/${order.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(detail.order.status, 'completed');
      assert.match(detail.order.claimCode, /^AT-VND-/);
    });

    it('Khoản không khớp đơn ghi unmatched + cảnh báo không lưu nội dung; trùng webhook không tạo thêm bản ghi', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const secretSenderNote = 'CHUYEN KHOAN TU NGUYEN VAN B TEST KHONG CO MA DON';
      const payload = {
        id: 93100,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: 50000,
        content: secretSenderNote,
        description: 'TEN NGUOI CHUYEN GIA',
      };

      const res1 = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify(payload),
      });
      assert.equal(res1.status, 200);
      assert.deepEqual(await res1.json(), { success: true, unmatched: true });

      const hookDoc = await t.db
        .collection(COLLECTIONS.paymentWebhooks)
        .findOne({ _id: 'bank_transfer:sepay-93100' });
      assert.ok(hookDoc);
      assert.equal(hookDoc.provider, 'bank_transfer');
      assert.equal(hookDoc.orderId, null);
      assert.equal(hookDoc.outcome, 'unmatched');
      assert.equal(hookDoc.amountVnd, 50000);
      assert.equal(hookDoc.content, undefined);
      assert.equal(hookDoc.description, undefined);
      assert.ok(!JSON.stringify(hookDoc).includes('NGUYEN VAN B'));

      const alertsBeforeDup = await t.db
        .collection(COLLECTIONS.alerts)
        .find({ type: 'FIAT_UNMATCHED_TRANSFER', 'evidence.providerTxId': 'sepay-93100' })
        .toArray();
      assert.equal(alertsBeforeDup.length, 1);
      assert.equal(alertsBeforeDup[0].evidence.amountVnd, 50000);
      assert.ok(!JSON.stringify(alertsBeforeDup[0]).includes('NGUYEN VAN B'));

      // Webhook trùng id=93100 -> không tạo thêm bản ghi hay cảnh báo
      const res2 = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify(payload),
      });
      assert.equal(res2.status, 200);
      assert.deepEqual(await res2.json(), { success: true, unmatched: true });

      const alertsAfterDup = await t.db
        .collection(COLLECTIONS.alerts)
        .find({ type: 'FIAT_UNMATCHED_TRANSFER', 'evidence.providerTxId': 'sepay-93100' })
        .toArray();
      assert.equal(alertsAfterDup.length, 1);

      // Mã đơn không tồn tại cũng ghi unmatched
      const unknownRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          referenceCode: 'FT93101',
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: 25000,
          content: 'ATS20261214010101DEADBEEF',
        }),
      });
      assert.equal(unknownRes.status, 200);
      assert.deepEqual(await unknownRes.json(), { success: true, unmatched: true });
      const unknownDoc = await t.db
        .collection(COLLECTIONS.paymentWebhooks)
        .findOne({ _id: 'bank_transfer:ref-FT93101' });
      assert.equal(unknownDoc?.outcome, 'unmatched');
    });

    it('Đơn đã hủy nhận đúng số tiền thì thành completed; hết hàng thì thành refund_required', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      // 1) Đơn đã hủy còn hàng -> completed
      const c1 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-pho-co-dem', provider: 'bank_transfer' }),
      });
      assert.equal(c1.status, 201);
      const { order: cancelledOrder } = await c1.json();

      const cancelRes = await fetch(`${baseUrl}/api/shop/orders/${cancelledOrder.id}/cancel`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: aliceCookie },
      });
      assert.equal(cancelRes.status, 200);
      assert.equal((await cancelRes.json()).order.status, 'cancelled');

      const hook1 = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 93201,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: cancelledOrder.amountVnd,
          content: cancelledOrder.id,
        }),
      });
      assert.equal(hook1.status, 200);
      assert.equal((await hook1.json()).outcome, 'ok');

      const d1 = await (
        await fetch(`${baseUrl}/api/shop/orders/${cancelledOrder.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(d1.order.status, 'completed');
      assert.match(d1.order.claimCode, /^AT-VND-/);
      assert.equal(
        d1.order.statusNote,
        'Nhận tiền sau khi đơn đã hủy; hệ thống vẫn giao vật phẩm.',
      );

      // 2) Đơn đã hủy nhưng món đã hết hàng -> refund_required + cảnh báo FIAT_REFUND_REQUIRED
      const c2 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-kiem-lam-ngoc', provider: 'bank_transfer' }),
      });
      assert.equal(c2.status, 201);
      const { order: oosOrder } = await c2.json();

      await fetch(`${baseUrl}/api/shop/orders/${oosOrder.id}/cancel`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: aliceCookie },
      });
      // Đặt tồn kho về 0
      await t.db
        .collection(COLLECTIONS.vndItems)
        .updateOne({ _id: 'vnd-kiem-lam-ngoc' }, { $set: { stock: 0 } });

      const hook2 = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 93202,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: oosOrder.amountVnd,
          content: oosOrder.id,
        }),
      });
      assert.equal(hook2.status, 200);
      assert.equal((await hook2.json()).outcome, 'ok');

      const d2 = await (
        await fetch(`${baseUrl}/api/shop/orders/${oosOrder.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(d2.order.status, 'refund_required');
      assert.equal(d2.order.claimCode, null);

      const refundAlert = await t.db
        .collection(COLLECTIONS.alerts)
        .findOne({ type: 'FIAT_REFUND_REQUIRED', 'evidence.orderId': oosOrder.id });
      assert.ok(refundAlert);

      // Khôi phục stock cho các test khác
      await t.db
        .collection(COLLECTIONS.vndItems)
        .updateOne({ _id: 'vnd-kiem-lam-ngoc' }, { $set: { stock: 8 } });
    });

    it('Đơn pending đã quá expiresAt nhận tiền vẫn thành completed', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const cRes = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-dia-mua-pho', provider: 'bank_transfer' }),
      });
      assert.equal(cRes.status, 201);
      const { order } = await cRes.json();

      // Ép expiresAt lùi về quá khứ 2 giờ
      await t.db
        .collection(COLLECTIONS.vndOrders)
        .updateOne({ _id: order.id }, { $set: { expiresAt: new Date(Date.now() - 2 * 3600_000) } });

      const hookRes = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Apikey ${SEPAY_API_KEY}` },
        body: JSON.stringify({
          id: 93301,
          gateway: 'MBBank',
          transferType: 'in',
          transferAmount: order.amountVnd,
          content: order.id,
        }),
      });
      assert.equal(hookRes.status, 200);
      assert.equal((await hookRes.json()).outcome, 'ok');

      const detail = await (
        await fetch(`${baseUrl}/api/shop/orders/${order.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(detail.order.status, 'completed');
      assert.match(detail.order.claimCode, /^AT-VND-/);
    });

    it('Cảnh báo sai khóa ghi authScheme, không lộ giá trị khóa, và settings ghi lần gọi cuối', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      const fakeSecret = 'fake_wrong_secret_never_leak_99999';
      await t.db.collection(COLLECTIONS.alerts).deleteMany({ type: 'FIAT_BAD_SIGNATURE' });

      const schemes = [
        { header: undefined, expected: 'không có' },
        { header: `Apikey ${fakeSecret}`, expected: 'Apikey' },
        { header: `Bearer ${fakeSecret}`, expected: 'Bearer' },
        { header: `Basic ${fakeSecret}`, expected: 'khác' },
      ];

      for (const s of schemes) {
        const headers = { 'Content-Type': 'application/json' };
        if (s.header) headers.Authorization = s.header;
        const r = await fetch(`${baseUrl}/api/payments/sepay/webhook`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ id: 93400, transferType: 'in', transferAmount: 25000 }),
        });
        assert.equal(r.status, 401);
      }

      const badAlerts = await t.db
        .collection(COLLECTIONS.alerts)
        .find({ type: 'FIAT_BAD_SIGNATURE' })
        .sort({ _id: 1 })
        .toArray();
      assert.equal(badAlerts.length, 4);
      assert.deepEqual(
        badAlerts.map((a) => a.evidence.authScheme),
        ['không có', 'Apikey', 'Bearer', 'khác'],
      );
      for (const a of badAlerts) {
        const raw = JSON.stringify(a);
        assert.ok(!raw.includes(fakeSecret));
        assert.ok(!raw.includes(SEPAY_API_KEY));
      }

      // Kiểm tra tài liệu settings sepay-webhook đã được cập nhật
      const setting = await t.db
        .collection(COLLECTIONS.settings)
        .findOne({ _id: 'sepay-webhook' });
      assert.ok(setting);
      assert.ok(setting.lastSeenAt instanceof Date);
      assert.equal(typeof setting.lastOutcome, 'string');
    });

    it('API quản trị /api/admin/shop-orders: phân quyền, confirm-paid không trừ kho 2 lần, mark-refunded, audit', async (ctx) => {
      if (t.unavailable) return ctx.skip(t.unavailable);

      // Tạo 1 đơn bank_transfer pending và 1 đơn cancelled
      const r1 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-mat-trong-dong', provider: 'bank_transfer' }),
      });
      const { order: orderPending } = await r1.json();

      const r2 = await fetch(`${baseUrl}/api/shop/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ itemId: 'vnd-mat-trong-dong', provider: 'bank_transfer' }),
      });
      const { order: orderCancelled } = await r2.json();
      await fetch(`${baseUrl}/api/shop/orders/${orderCancelled.id}/cancel`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: aliceCookie },
      });

      // Người dùng thường -> 403 trên cả 3 route
      assert.equal(
        (await fetch(`${baseUrl}/api/admin/shop-orders`, { headers: { Cookie: aliceCookie } })).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/admin/shop-orders/${orderPending.id}/confirm-paid`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
            body: JSON.stringify({ note: 'Thu xac nhan' }),
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/admin/shop-orders/${orderCancelled.id}/mark-refunded`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
            body: JSON.stringify({ note: 'Thu hoan tien' }),
          })
        ).status,
        403,
      );

      // Admin GET danh sách: không có userId thô, có thông tin sepay và phân trang
      const listRes = await fetch(`${baseUrl}/api/admin/shop-orders?provider=bank_transfer&limit=5&page=1`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(listRes.status, 200);
      const listBody = await listRes.json();
      assert.equal(listBody.page, 1);
      assert.equal(listBody.limit, 5);
      assert.ok(listBody.total >= 2);
      assert.ok(listBody.totalPages >= 1);
      assert.ok(listBody.sepay.lastSeenAt);
      assert.ok(listBody.sepay.unmatched30d >= 2);
      for (const item of listBody.items) {
        assert.equal(item.userId, undefined);
        assert.ok(item.user);
      }

      const itemBefore = await t.db
        .collection(COLLECTIONS.vndItems)
        .findOne({ _id: 'vnd-mat-trong-dong' });

      // Admin confirm-paid lần 1 -> 200, completed, providerCode=manual, trừ 1 stock
      const cp1 = await fetch(`${baseUrl}/api/admin/shop-orders/${orderPending.id}/confirm-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
        body: JSON.stringify({ note: 'Da kiem tra sao ke FT99901' }),
      });
      assert.equal(cp1.status, 200);
      const cp1Body = await cp1.json();
      assert.equal(cp1Body.order.status, 'completed');
      assert.equal(cp1Body.order.providerCode, 'manual');
      assert.ok(cp1Body.order.statusNote.includes('FT99901'));
      assert.match(cp1Body.order.claimCode, /^AT-VND-/);

      const itemAfter1 = await t.db
        .collection(COLLECTIONS.vndItems)
        .findOne({ _id: 'vnd-mat-trong-dong' });
      assert.equal(itemAfter1.stock, itemBefore.stock - 1);

      // Xác nhận tay lần 2 -> 409, không trừ kho lần 2
      const cp2 = await fetch(`${baseUrl}/api/admin/shop-orders/${orderPending.id}/confirm-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
        body: JSON.stringify({ note: 'Bam lai lan 2' }),
      });
      assert.equal(cp2.status, 409);
      const itemAfter2 = await t.db
        .collection(COLLECTIONS.vndItems)
        .findOne({ _id: 'vnd-mat-trong-dong' });
      assert.equal(itemAfter2.stock, itemBefore.stock - 1);

      // mark-refunded trên đơn completed -> 409
      const badRefund = await fetch(
        `${baseUrl}/api/admin/shop-orders/${orderPending.id}/mark-refunded`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
          body: JSON.stringify({ note: 'Khong duoc hoan don da giao' }),
        },
      );
      assert.equal(badRefund.status, 409);

      // mark-refunded trên đơn cancelled -> 200, refunded
      const okRefund = await fetch(
        `${baseUrl}/api/admin/shop-orders/${orderCancelled.id}/mark-refunded`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
          body: JSON.stringify({ note: 'Da chuyen hoan lai cho nguoi mua' }),
        },
      );
      assert.equal(okRefund.status, 200);
      const okRefundBody = await okRefund.json();
      assert.equal(okRefundBody.order.status, 'refunded');
      assert.ok(okRefundBody.order.refundedAt);

      // Người mua thấy trạng thái refunded
      const buyerView = await (
        await fetch(`${baseUrl}/api/shop/orders/${orderCancelled.id}`, {
          headers: { Cookie: aliceCookie },
        })
      ).json();
      assert.equal(buyerView.order.status, 'refunded');

      // Kiểm tra audit ADMIN_ACTION (audit.log ghi nền, không chờ, nên phải đợi bản ghi xuất hiện)
      const confirmAudit = await waitForAlert(t.db, {
        type: 'ADMIN_ACTION',
        sid: 'ADM-shop.confirm_paid',
        'evidence.orderId': orderPending.id,
      });
      const refundAudit = await waitForAlert(t.db, {
        type: 'ADMIN_ACTION',
        sid: 'ADM-shop.refund',
        'evidence.orderId': orderCancelled.id,
      });
      assert.ok(confirmAudit);
      assert.ok(refundAudit);
    });
  });
});

describe('Nội dung chuyển khoản SEVQR cho tài khoản VietinBank', () => {
  const { buildTransferContent, buildBankTransferDetails } = require('../src/payments/fiat');
  const { extractSepayOrderId } = require('../src/routes/payments');
  const ORDER_ID = 'ATS20261214000000C0FFEE42';

  it('1. VietinBank (BIN 970415) thêm tiền tố SEVQR vào nội dung và mã QR; ngân hàng khác giữ nguyên mã đơn', () => {
    assert.equal(buildTransferContent('970415', ORDER_ID), `SEVQR ${ORDER_ID}`);
    assert.equal(buildTransferContent('970422', ORDER_ID), ORDER_ID);

    const content = `SEVQR ${ORDER_ID}`;
    const details = buildBankTransferDetails({
      cfg: {
        bankBin: '970415',
        bankName: 'VietinBank',
        accountNumber: '0123456789',
        accountName: 'NGUYEN VAN A',
      },
      order: { _id: ORDER_ID, amountVnd: 25000 },
    });
    assert.equal(details.transferCode, content);
    // Tag con 08 (mục đích giao dịch) trong tag 62 phải mang đúng nội dung bắt đầu bằng SEVQR.
    assert.ok(details.qrPayload.includes(`08${String(content.length).padStart(2, '0')}${content}`));

    const mb = buildBankTransferDetails({
      cfg: { bankBin: '970422', bankName: 'MBBank', accountNumber: '0123456789', accountName: 'NGUYEN VAN A' },
      order: { _id: ORDER_ID, amountVnd: 25000 },
    });
    assert.equal(mb.transferCode, ORDER_ID);
    assert.ok(!mb.qrPayload.includes('SEVQR'));
  });

  it('2. Đọc đúng mã đơn dù ngân hàng bỏ dấu cách hoặc thêm chữ ngay sau mã', () => {
    assert.equal(extractSepayOrderId({ content: `SEVQR ${ORDER_ID}` }), ORDER_ID);
    assert.equal(extractSepayOrderId({ content: `SEVQR${ORDER_ID}` }), ORDER_ID);
    assert.equal(extractSepayOrderId({ content: `CT DEN:0123 SEVQR ${ORDER_ID} FT26348ABCDEF` }), ORDER_ID);
    // Chữ cái hệ 16 dính liền sau mã (sau khi bỏ dấu cách) không được nuốt vào mã đơn.
    assert.equal(extractSepayOrderId({ content: `SEVQR ${ORDER_ID}FACE` }), ORDER_ID);
    assert.equal(extractSepayOrderId({ description: `BankAPINotify SEVQR ${ORDER_ID}` }), ORDER_ID);
    assert.equal(extractSepayOrderId({ content: 'Chuyen tien an trua' }), '');
  });
});
