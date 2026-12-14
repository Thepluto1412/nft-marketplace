'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');

const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { createSession } = require('../src/auth/sessions');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const CAPTCHA_SECRET = 'x'.repeat(40);
const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';

const SELLER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ADMIN_ADDR = '0x1111111111111111111111111111111111111111';
const OTHER_WALLET_ADDR = '0x2222222222222222222222222222222222222222';

const tx = (n) => `0x${String(n).padStart(64, '0')}`;

async function startTestApp({ db, disabledFeatures = [], rateLimits } = {}) {
  const config = {
    chainId: 11155111,
    trustProxy: false,
    myNftAddress: NFT,
    marketAddress: MARKET,
    publicOrigin: ORIGIN,
    captchaSecret: CAPTCHA_SECRET,
    captchaDifficulty: 8,
    mode: 'IDS',
    disabledFeatures,
  };
  const limits = rateLimits || {
    general: { limit: 10_000, windowMs: 60_000 },
    write: { limit: 1000, windowMs: 60_000 },
  };
  const app = createApp({ db, config, rateLimits: limits });
  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

function hasKeyDeep(obj, targetKey) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasKeyDeep(item, targetKey));
  }
  if (Object.hasOwn(obj, targetKey)) return true;
  return Object.values(obj).some((val) => hasKeyDeep(val, targetKey));
}

describe('Trung tâm hỗ trợ, báo cáo NFT vi phạm và kiểm duyệt', () => {
  let t;
  let server;
  let baseUrl;

  let aliceId;
  let bobId;
  let adminUserId;
  let otherWalletUserId;

  let aliceCookie;
  let bobCookie;
  let adminCookie;
  let otherWalletCookie;

  let aliceTicketId;
  let token2ReportId;
  let token1ReportId;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);
    const { db } = t;

    await db.collection(COLLECTIONS.nfts).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        owner: SELLER_A,
        ownerPos: 100_000_000,
        tokenUri: 'data:application/json;base64,dG9rZW4w',
        name: 'Tác phẩm số 0',
        description: 'Mô tả số 0',
        mintedBlock: 100,
        mintedTx: tx(1),
      },
      {
        nft: NFT,
        tokenId: 1,
        owner: SELLER_A,
        ownerPos: 101_000_000,
        tokenUri: 'data:application/json;base64,dG9rZW4x',
        name: 'Tác phẩm số 1',
        description: 'Mô tả số 1',
        mintedBlock: 101,
        mintedTx: tx(2),
      },
      {
        nft: NFT,
        tokenId: 2,
        owner: SELLER_A,
        ownerPos: 102_000_000,
        tokenUri: 'data:application/json;base64,dG9rZW4y',
        name: 'Tác phẩm số 2',
        description: 'Mô tả số 2',
        mintedBlock: 102,
        mintedTx: tx(3),
      },
    ]);

    await db.collection(COLLECTIONS.listings).insertMany([
      {
        nft: NFT,
        tokenId: 1,
        active: true,
        seller: SELLER_A,
        priceWei: '2000000000000000',
        priceGwei: 2_000_000,
        listedBlock: 201,
        listedTx: tx(11),
        pos: 201_000_000,
      },
      {
        nft: NFT,
        tokenId: 2,
        active: true,
        seller: SELLER_A,
        priceWei: '1000000000000000',
        priceGwei: 1_000_000,
        listedBlock: 202,
        listedTx: tx(12),
        pos: 202_000_000,
      },
    ]);

    await db.collection(COLLECTIONS.chainState).updateOne(
      { _id: 'market' },
      { $set: { owner: ADMIN_ADDR, paused: false, feeBps: 1000 } },
      { upsert: true },
    );

    const now = new Date();
    const consent = { terms: 1, privacy: 1, at: now };
    const usersRes = await db.collection(COLLECTIONS.users).insertMany([
      {
        kind: 'password',
        username: 'alice',
        passwordHash: 'scrypt$32768$8$1$00$00',
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
      {
        kind: 'password',
        username: 'bob',
        passwordHash: 'scrypt$32768$8$1$00$00',
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
      {
        kind: 'wallet',
        address: ADMIN_ADDR,
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
      {
        kind: 'wallet',
        address: OTHER_WALLET_ADDR,
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
    ]);

    aliceId = usersRes.insertedIds[0];
    bobId = usersRes.insertedIds[1];
    adminUserId = usersRes.insertedIds[2];
    otherWalletUserId = usersRes.insertedIds[3];

    const [sAlice, sBob, sAdmin, sOther] = await Promise.all([
      createSession(db, aliceId, 'password'),
      createSession(db, bobId, 'password'),
      createSession(db, adminUserId, 'wallet'),
      createSession(db, otherWalletUserId, 'wallet'),
    ]);

    aliceCookie = `atelier_sid=${sAlice}`;
    bobCookie = `atelier_sid=${sBob}`;
    adminCookie = `atelier_sid=${sAdmin}`;
    otherWalletCookie = `atelier_sid=${sOther}`;

    ({ server, baseUrl } = await startTestApp({ db, disabledFeatures: ['kyc'] }));
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. Không cookie → 401 UNAUTHENTICATED; POST thiếu Origin → 403 CSRF_REJECTED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const r1 = await fetch(`${baseUrl}/api/support/tickets`);
    assert.equal(r1.status, 401);
    assert.equal((await r1.json()).error.code, 'UNAUTHENTICATED');

    const r2 = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ tokenId: 0, reason: 'spam' }),
    });
    assert.equal(r2.status, 401);
    assert.equal((await r2.json()).error.code, 'UNAUTHENTICATED');

    const r3 = await fetch(`${baseUrl}/api/admin/reports`);
    assert.equal(r3.status, 401);
    assert.equal((await r3.json()).error.code, 'UNAUTHENTICATED');

    const r4 = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
      body: JSON.stringify({
        category: 'transaction',
        subject: 'Yêu cầu hợp lệ',
        body: 'Nội dung dài hơn mười ký tự.',
      }),
    });
    assert.equal(r4.status, 403);
    assert.equal((await r4.json()).error.code, 'CSRF_REJECTED');
  });

  it('2. alice tạo yêu cầu hợp lệ → 201, không có userId; GET danh sách trả summary', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        category: 'transaction',
        subject: 'Giao dịch chưa hiện',
        body: 'Tôi đã mua Lot 001 nhưng chưa thấy hiển thị.',
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(hasKeyDeep(data, 'userId'), false);
    assert.equal(data.ticket.status, 'open');
    assert.equal(data.ticket.messages.length, 1);
    assert.equal(data.ticket.messages[0].from, 'user');
    aliceTicketId = data.ticket.id;

    const listRes = await fetch(`${baseUrl}/api/support/tickets`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.items.length, 1);
    assert.equal(listData.items[0].id, aliceTicketId);
    assert.equal(listData.items[0].messageCount, 1);
    assert.equal(listData.items[0].lastFrom, 'user');
    assert.equal(Object.hasOwn(listData.items[0], 'messages'), false);
  });

  it('3. Kiểm tra dữ liệu đầu vào trả 400 VALIDATION_ERROR', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const badPayloads = [
      { category: 'transaction', subject: 'Ngắn', body: 'Nội dung đủ dài rồi nhé.' },
      { category: 'transaction', subject: 'Dòng 1\nDòng 2', body: 'Nội dung đủ dài rồi nhé.' },
      { category: 'transaction', subject: 'Tiêu đề hợp lệ', body: 'Chứa ký tự\u202Eđổi chiều.' },
      { category: 'transaction', subject: 'Tiêu đề hợp lệ', body: 'Chứa ký tự\u0007điều khiển.' },
      {
        category: 'transaction',
        subject: 'Tiêu đề hợp lệ',
        body: 'Nội dung đủ dài rồi nhé.',
        status: 'closed',
      },
      { category: { $ne: null }, subject: 'Tiêu đề hợp lệ', body: 'Nội dung đủ dài rồi nhé.' },
    ];

    for (const payload of badPayloads) {
      const res = await fetch(`${baseUrl}/api/support/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Cookie: aliceCookie,
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, 'VALIDATION_ERROR');
    }
  });

  it('4. Chuẩn hóa khoảng trắng, \\r\\n và Unicode NFC', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const nfdBody = 'Hoa\u0300 bi\u0300nh va\u0300 \r\n n\u00f4\u0323i dung da\u0300i';
    const res = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        category: 'account',
        subject: '  Cần giúp đỡ  ',
        body: nfdBody,
      }),
    });
    assert.equal(res.status, 201);
    const { ticket } = await res.json();
    assert.equal(ticket.subject, 'Cần giúp đỡ');
    assert.equal(ticket.messages[0].body, nfdBody.normalize('NFC').replace(/\r\n?/g, '\n'));
  });

  it('5. Stored XSS: lưu và trả nguyên văn, Content-Type là application/json', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const xssBody = '<img src=x onerror=alert(1)> và nội dung';
    const res = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        category: 'bug',
        subject: 'Báo lỗi hiển thị',
        body: xssBody,
      }),
    });
    assert.equal(res.status, 201);
    assert.ok((res.headers.get('content-type') || '').includes('application/json'));
    const { ticket } = await res.json();
    assert.equal(ticket.messages[0].body, xssBody);
  });

  it('6. Giới hạn tối đa 5 yêu cầu chưa đóng; đóng một cái rồi tạo lại → 201', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const listRes = await fetch(`${baseUrl}/api/support/tickets`, {
      headers: { Cookie: aliceCookie },
    });
    const listData = await listRes.json();
    const createdIds = listData.items.map((x) => x.id);

    for (let i = createdIds.length; i < 5; i += 1) {
      const r = await fetch(`${baseUrl}/api/support/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Cookie: aliceCookie,
        },
        body: JSON.stringify({
          category: 'other',
          subject: `Yêu cầu số ${i + 1}`,
          body: 'Nội dung yêu cầu kiểm tra giới hạn mở.',
        }),
      });
      assert.equal(r.status, 201);
      createdIds.push((await r.json()).ticket.id);
    }

    const overRes = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        category: 'other',
        subject: 'Yêu cầu thứ 6',
        body: 'Nội dung yêu cầu thứ sáu bị chặn.',
      }),
    });
    assert.equal(overRes.status, 409);
    assert.equal((await overRes.json()).error.code, 'TOO_MANY_OPEN_TICKETS');

    const closeId = createdIds[createdIds.length - 1];
    const closeRes = await fetch(`${baseUrl}/api/support/tickets/${closeId}/close`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(closeRes.status, 200);

    const againRes = await fetch(`${baseUrl}/api/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({
        category: 'other',
        subject: 'Yêu cầu thay thế',
        body: 'Nội dung yêu cầu mới sau khi đóng bớt.',
      }),
    });
    assert.equal(againRes.status, 201);
  });

  it('7. Chống IDOR: bob truy cập ticket của alice nhận cùng 404 TICKET_NOT_FOUND; id sai dạng → 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const missingId = new ObjectId().toHexString();
    const missingRes = await fetch(`${baseUrl}/api/support/tickets/${missingId}`, {
      headers: { Cookie: bobCookie },
    });
    assert.equal(missingRes.status, 404);
    const missingErr = (await missingRes.json()).error;
    assert.equal(missingErr.code, 'TICKET_NOT_FOUND');

    const getIdor = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}`, {
      headers: { Cookie: bobCookie },
    });
    assert.equal(getIdor.status, 404);
    const getIdorErr = (await getIdor.json()).error;
    assert.equal(getIdorErr.code, 'TICKET_NOT_FOUND');
    assert.equal(getIdorErr.message, missingErr.message);

    const msgIdor = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: bobCookie,
      },
      body: JSON.stringify({ body: 'Tin nhắn xâm nhập trái phép.' }),
    });
    assert.equal(msgIdor.status, 404);
    assert.equal((await msgIdor.json()).error.code, 'TICKET_NOT_FOUND');

    const closeIdor = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/close`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: bobCookie },
    });
    assert.equal(closeIdor.status, 404);
    assert.equal((await closeIdor.json()).error.code, 'TICKET_NOT_FOUND');

    const badId = await fetch(`${baseUrl}/api/support/tickets/abc`, {
      headers: { Cookie: bobCookie },
    });
    assert.equal(badId.status, 400);
    assert.equal((await badId.json()).error.code, 'VALIDATION_ERROR');
  });

  it('8. Luồng hội thoại: alice gửi → open; ADMIN trả lời → answered; đóng → closed; gửi tiếp → 409 TICKET_CLOSED', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const r1 = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ body: 'Tôi bổ sung mã giao dịch 0x1234.' }),
    });
    assert.equal(r1.status, 201);
    assert.equal((await r1.json()).ticket.status, 'open');

    const rAdmin = await fetch(`${baseUrl}/api/admin/tickets/${aliceTicketId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: adminCookie,
      },
      body: JSON.stringify({ body: 'Nhóm hỗ trợ đã kiểm tra giao dịch của bạn.' }),
    });
    assert.equal(rAdmin.status, 201);
    assert.equal((await rAdmin.json()).ticket.status, 'answered');

    const rAliceRead = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(rAliceRead.status, 200);
    const aliceReadData = await rAliceRead.json();
    assert.equal(aliceReadData.ticket.status, 'answered');
    const staffMsg = aliceReadData.ticket.messages.find((m) => m.from === 'staff');
    assert.ok(staffMsg);
    assert.equal(Object.hasOwn(staffMsg, 'staffUserId'), false);

    const c1 = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/close`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(c1.status, 200);
    assert.equal((await c1.json()).ticket.status, 'closed');

    const c2 = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/close`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: aliceCookie },
    });
    assert.equal(c2.status, 200);
    assert.equal((await c2.json()).ticket.status, 'closed');

    const afterClose = await fetch(`${baseUrl}/api/support/tickets/${aliceTicketId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ body: 'Thử gửi sau khi yêu cầu đã đóng.' }),
    });
    assert.equal(afterClose.status, 409);
    assert.equal((await afterClose.json()).error.code, 'TICKET_CLOSED');
  });

  it('9. Yêu cầu đủ 50 tin nhắn → gửi thêm trả 409 TICKET_FULL', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const now = new Date();
    const messages = Array.from({ length: 50 }, (_, idx) => ({
      from: idx % 2 === 0 ? 'user' : 'staff',
      body: `Tin nhắn số ${idx + 1} đủ độ dài tối thiểu.`,
      at: now,
    }));
    const insertRes = await t.db.collection(COLLECTIONS.tickets).insertOne({
      userId: aliceId,
      category: 'other',
      subject: 'Yêu cầu đầy 50 tin',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      messages,
    });
    const fullId = insertRes.insertedId.toHexString();

    const res = await fetch(`${baseUrl}/api/support/tickets/${fullId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ body: 'Tin nhắn thứ 51 vượt giới hạn.' }),
    });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error.code, 'TICKET_FULL');
  });

  it('10. Phân quyền quản trị theo chain_state.owner động', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const rAlice = await fetch(`${baseUrl}/api/admin/tickets`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(rAlice.status, 403);
    assert.equal((await rAlice.json()).error.code, 'FORBIDDEN');

    const rOther = await fetch(`${baseUrl}/api/admin/tickets`, {
      headers: { Cookie: otherWalletCookie },
    });
    assert.equal(rOther.status, 403);
    assert.equal((await rOther.json()).error.code, 'FORBIDDEN');

    const rAdmin = await fetch(`${baseUrl}/api/admin/tickets`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(rAdmin.status, 200);
    const adminBody = await rAdmin.json();
    assert.ok(adminBody.items.length > 0);
    for (const item of adminBody.items) {
      assert.deepEqual(Object.keys(item.user).sort(), ['address', 'kind', 'username']);
    }

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: OTHER_WALLET_ADDR } });
    const rAdminAfterTransfer = await fetch(`${baseUrl}/api/admin/tickets`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(rAdminAfterTransfer.status, 403);

    await t.db
      .collection(COLLECTIONS.chainState)
      .updateOne({ _id: 'market' }, { $set: { owner: ADMIN_ADDR } });
    const rAdminRestored = await fetch(`${baseUrl}/api/admin/tickets`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(rAdminRestored.status, 200);
  });

  it('11. Báo cáo NFT: kiểm tra hợp lệ, trùng báo cáo và gửi đồng thời', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const notMint = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ tokenId: 99, reason: 'scam' }),
    });
    assert.equal(notMint.status, 404);
    assert.equal((await notMint.json()).error.code, 'NFT_NOT_FOUND');

    const strToken = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ tokenId: '1', reason: 'scam' }),
    });
    assert.equal(strToken.status, 400);
    assert.equal((await strToken.json()).error.code, 'VALIDATION_ERROR');

    const otherNoDetails = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ tokenId: 2, reason: 'other' }),
    });
    assert.equal(otherNoDetails.status, 400);
    assert.equal((await otherNoDetails.json()).error.code, 'VALIDATION_ERROR');

    const ok2 = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({
        tokenId: 2,
        reason: 'copyright',
        details: 'Sao chép nguyên tác phẩm của người khác.',
      }),
    });
    assert.equal(ok2.status, 201);
    token2ReportId = (await ok2.json()).report.id;

    const dup2 = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
      body: JSON.stringify({ tokenId: 2, reason: 'scam' }),
    });
    assert.equal(dup2.status, 409);
    assert.equal((await dup2.json()).error.code, 'ALREADY_REPORTED');

    const [p1, p2] = await Promise.all([
      fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ tokenId: 1, reason: 'offensive' }),
      }),
      fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: aliceCookie },
        body: JSON.stringify({ tokenId: 1, reason: 'offensive' }),
      }),
    ]);
    const statuses = [p1.status, p2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);
    const winnerBody = p1.status === 201 ? await p1.json() : await p2.json();
    token1ReportId = winnerBody.report.id;
  });

  it('12. ADMIN ẩn NFT qua báo cáo: cập nhật báo cáo, ẩn khỏi Phòng tranh và stats', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const hideNote = 'Vi phạm quyền tác giả rõ ràng';
    const resolveRes = await fetch(`${baseUrl}/api/admin/reports/${token2ReportId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ action: 'hide', note: hideNote }),
    });
    assert.equal(resolveRes.status, 200);
    const resolveBody = await resolveRes.json();
    assert.equal(resolveBody.report.status, 'resolved');
    assert.equal(resolveBody.report.nftHidden, true);
    assert.equal(resolveBody.report.note, hideNote);

    const openReportsToken2 = await t.db
      .collection(COLLECTIONS.reports)
      .countDocuments({ nft: NFT, tokenId: 2, status: 'open' });
    assert.equal(openReportsToken2, 0);

    const hiddenDoc = await t.db
      .collection(COLLECTIONS.hiddenNfts)
      .findOne({ nft: NFT, tokenId: 2 });
    assert.ok(hiddenDoc);
    assert.equal(hiddenDoc.reason, hideNote);

    const nftsRes = await fetch(`${baseUrl}/api/nfts?status=all`);
    assert.equal(nftsRes.status, 200);
    const nftsBody = await nftsRes.json();
    assert.equal(nftsBody.total, 2);
    assert.ok(!nftsBody.items.some((x) => x.tokenId === 2));

    const detailRes = await fetch(`${baseUrl}/api/nfts/2`);
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.hidden.reason, hideNote);
    assert.equal(detailBody.tokenURI, null);
    assert.equal(detailBody.name, null);
    assert.equal(detailBody.description, null);

    const ownerRes = await fetch(`${baseUrl}/api/owners/${SELLER_A}/nfts`);
    assert.equal(ownerRes.status, 200);
    const ownerItems = await ownerRes.json();
    const ownerToken2 = ownerItems.find((x) => x.tokenId === 2);
    assert.ok(ownerToken2);
    assert.equal(ownerToken2.hidden.reason, hideNote);

    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const statsBody = await statsRes.json();
    assert.equal(statsBody.activeListings, 1);
    assert.equal(statsBody.floorWei, '2000000000000000');

    const reportAgain = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: bobCookie },
      body: JSON.stringify({ tokenId: 2, reason: 'scam' }),
    });
    assert.equal(reportAgain.status, 409);
    assert.equal((await reportAgain.json()).error.code, 'ALREADY_HIDDEN');

    const resolveAgain = await fetch(`${baseUrl}/api/admin/reports/${token2ReportId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ action: 'dismiss', note: 'Thử xử lý lại báo cáo đã đóng' }),
    });
    assert.equal(resolveAgain.status, 409);
    assert.equal((await resolveAgain.json()).error.code, 'REPORT_CLOSED');
  });

  it('13. Bỏ ẩn NFT và ẩn trực tiếp qua /api/admin/hidden', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const unhideRes = await fetch(`${baseUrl}/api/admin/hidden/2`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(unhideRes.status, 204);

    const detailAfter = await fetch(`${baseUrl}/api/nfts/2`);
    assert.equal(detailAfter.status, 200);
    const detailBody = await detailAfter.json();
    assert.equal(Object.hasOwn(detailBody, 'hidden'), false);
    assert.equal(detailBody.name, 'Tác phẩm số 2');

    const unhideAgain = await fetch(`${baseUrl}/api/admin/hidden/2`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(unhideAgain.status, 404);
    assert.equal((await unhideAgain.json()).error.code, 'NFT_NOT_HIDDEN');

    const hide0 = await fetch(`${baseUrl}/api/admin/hidden`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ tokenId: 0, reason: 'Nội dung không phù hợp quy định' }),
    });
    assert.equal(hide0.status, 201);

    const hide0Dup = await fetch(`${baseUrl}/api/admin/hidden`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ tokenId: 0, reason: 'Ẩn lại lần nữa' }),
    });
    assert.equal(hide0Dup.status, 409);
    assert.equal((await hide0Dup.json()).error.code, 'ALREADY_HIDDEN');

    const shortReason = await fetch(`${baseUrl}/api/admin/hidden`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ tokenId: 1, reason: 'abc' }),
    });
    assert.equal(shortReason.status, 400);
    assert.equal((await shortReason.json()).error.code, 'VALIDATION_ERROR');
  });

  it('14. dismiss báo cáo kèm note → alice thấy status dismissed và đúng note', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const note = 'Không đủ bằng chứng vi phạm quy định.';
    const res = await fetch(`${baseUrl}/api/admin/reports/${token1ReportId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ action: 'dismiss', note }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).report.status, 'dismissed');

    const listRes = await fetch(`${baseUrl}/api/reports`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const item = listBody.items.find((r) => r.id === token1ReportId);
    assert.ok(item);
    assert.equal(item.status, 'dismissed');
    assert.equal(item.note, note);
  });

  it('15. Tắt tính năng bằng disabledFeatures cho support và reports', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const appNoSupport = await startTestApp({ db: t.db, disabledFeatures: ['support'] });
    try {
      const rUser = await fetch(`${appNoSupport.baseUrl}/api/support/tickets`, {
        headers: { Cookie: aliceCookie },
      });
      assert.equal(rUser.status, 404);
      assert.equal((await rUser.json()).error.code, 'FEATURE_DISABLED');

      const rAdmin = await fetch(`${appNoSupport.baseUrl}/api/admin/tickets`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(rAdmin.status, 404);
      assert.equal((await rAdmin.json()).error.code, 'FEATURE_DISABLED');

      const rHidden = await fetch(`${appNoSupport.baseUrl}/api/admin/hidden`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(rHidden.status, 200);

      const cfg = await (await fetch(`${appNoSupport.baseUrl}/api/config`)).json();
      assert.equal(cfg.features.support, false);
    } finally {
      await new Promise((resolve) => appNoSupport.server.close(resolve));
    }

    const appNoReports = await startTestApp({ db: t.db, disabledFeatures: ['reports'] });
    try {
      const rUser = await fetch(`${appNoReports.baseUrl}/api/reports`, {
        headers: { Cookie: aliceCookie },
      });
      assert.equal(rUser.status, 404);
      assert.equal((await rUser.json()).error.code, 'FEATURE_DISABLED');

      const rAdmin = await fetch(`${appNoReports.baseUrl}/api/admin/reports`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(rAdmin.status, 404);
      assert.equal((await rAdmin.json()).error.code, 'FEATURE_DISABLED');

      const cfg = await (await fetch(`${appNoReports.baseUrl}/api/config`)).json();
      assert.equal(cfg.features.reports, false);
    } finally {
      await new Promise((resolve) => appNoReports.server.close(resolve));
    }
  });

  it('16. alice xóa tài khoản (DELETE /api/me) → xóa hết tickets và reports của alice', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const beforeTickets = await t.db
      .collection(COLLECTIONS.tickets)
      .countDocuments({ userId: aliceId });
    const beforeReports = await t.db
      .collection(COLLECTIONS.reports)
      .countDocuments({ userId: aliceId });
    assert.ok(beforeTickets > 0);
    assert.ok(beforeReports > 0);

    const delRes = await fetch(`${baseUrl}/api/me`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: aliceCookie,
      },
      body: JSON.stringify({ confirm: 'alice' }),
    });
    assert.equal(delRes.status, 204);

    const afterTickets = await t.db
      .collection(COLLECTIONS.tickets)
      .countDocuments({ userId: aliceId });
    const afterReports = await t.db
      .collection(COLLECTIONS.reports)
      .countDocuments({ userId: aliceId });
    assert.equal(afterTickets, 0);
    assert.equal(afterReports, 0);
  });

  it('17. Giới hạn tốc độ nhóm write: lần tạo thứ 3 → 429 RATE_LIMITED, details[0].message === write', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const limitedApp = await startTestApp({
      db: t.db,
      rateLimits: {
        general: { limit: 1000, windowMs: 60_000 },
        write: { limit: 2, windowMs: 60_000 },
      },
    });
    try {
      for (let i = 0; i < 2; i += 1) {
        const okRes = await fetch(`${limitedApp.baseUrl}/api/support/tickets`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: ORIGIN,
            Cookie: bobCookie,
          },
          body: JSON.stringify({
            category: 'other',
            subject: `Kiểm tra giới hạn ${i + 1}`,
            body: 'Nội dung đủ dài để tạo yêu cầu.',
          }),
        });
        assert.equal(okRes.status, 201);
      }

      const third = await fetch(`${limitedApp.baseUrl}/api/support/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: ORIGIN,
          Cookie: bobCookie,
        },
        body: JSON.stringify({
          category: 'other',
          subject: 'Kiểm tra giới hạn 3',
          body: 'Nội dung vượt giới hạn tốc độ ghi.',
        }),
      });
      assert.equal(third.status, 429);
      const errBody = await third.json();
      assert.equal(errBody.error.code, 'RATE_LIMITED');
      assert.equal(errBody.error.details[0].message, 'write');
    } finally {
      await new Promise((resolve) => limitedApp.server.close(resolve));
    }
  });
});
