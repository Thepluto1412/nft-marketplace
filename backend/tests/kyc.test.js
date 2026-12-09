'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { Wallet } = require('ethers');

const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { solveChallenge } = require('../src/auth/captcha');
const { vnToday, KYC_MAX_IMAGE_BYTES, KYC_DRAFT_TTL_MS } = require('../src/auth/kyc');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT = '0x1111111111111111111111111111111111111111';
const MARKET = '0x3333333333333333333333333333333333333333';
const CAPTCHA_SECRET = 'k'.repeat(40);

const FAKE_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(2000, 7),
  Buffer.from([0xff, 0xd9]),
]);

const pos = (blockNumber, logIndex) => blockNumber * 1_000_000 + logIndex;
const tx = (n) => `0x${String(n).padStart(64, '0')}`;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function birthDateYearsAgo(years) {
  const { y, m, d } = vnToday();
  const targetYear = y - years;
  const targetDay = m === 2 && d === 29 ? 28 : d;
  return `${targetYear}-${pad2(m)}-${pad2(targetDay)}`;
}

async function startTestApp({ db, disabledFeatures = [] }) {
  const app = createApp({
    db,
    config: {
      chainId: 11155111,
      trustProxy: false,
      myNftAddress: NFT,
      marketAddress: MARKET,
      publicOrigin: ORIGIN,
      captchaSecret: CAPTCHA_SECRET,
      captchaDifficulty: 8,
      mode: 'IDS',
      disabledFeatures,
    },
    rateLimits: {
      auth: { limit: 1000, windowMs: 60_000 },
      general: { limit: 10_000, windowMs: 60_000 },
      search: { limit: 10_000, windowMs: 60_000 },
    },
  });
  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

function extractSidCookie(res) {
  const cookies = res.headers.getSetCookie();
  const line = cookies.find((c) => c.startsWith('atelier_sid='));
  assert.ok(line, 'Phải có cookie atelier_sid');
  const token = line.split(';')[0].slice('atelier_sid='.length);
  return `atelier_sid=${token}`;
}

async function registerPasswordUser(baseUrl, username, password) {
  const capRes = await fetch(`${baseUrl}/api/auth/captcha?purpose=register`);
  assert.equal(capRes.status, 200);
  const cap = await capRes.json();
  const nonce = solveChallenge(cap.challenge, cap.difficulty);
  assert.ok(nonce !== null);

  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({
      username,
      password,
      consentTerms: true,
      consentPrivacy: true,
      captcha: { challenge: cap.challenge, nonce },
    }),
  });
  assert.equal(res.status, 201);
  const cookie = extractSidCookie(res);
  const body = await res.json();
  return { cookie, user: body.user };
}

async function loginWalletUser(baseUrl, wallet) {
  const nonceRes = await fetch(`${baseUrl}/api/auth/siwe/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ address: wallet.address }),
  });
  assert.equal(nonceRes.status, 200);
  const nonceBody = await nonceRes.json();
  const signature = await wallet.signMessage(nonceBody.message);
  const verifyRes = await fetch(`${baseUrl}/api/auth/siwe/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({
      nonce: nonceBody.nonce,
      signature,
      consentTerms: true,
      consentPrivacy: true,
    }),
  });
  assert.equal(verifyRes.status, 200);
  const cookie = extractSidCookie(verifyRes);
  const body = await verifyRes.json();
  return { cookie, user: body.user, address: wallet.address.toLowerCase() };
}

async function waitForAlert(db, filter, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const doc = await db.collection(COLLECTIONS.alerts).findOne(filter);
    if (doc) return doc;
    await new Promise((r) => setTimeout(r, 25));
  }
  return db.collection(COLLECTIONS.alerts).findOne(filter);
}

describe('Xác minh KYC và độ tuổi 18+ (/api/me/kyc, /api/admin/kyc)', () => {
  let t;
  let server;
  let baseUrl;
  let adminWallet;
  let adminSession;
  let passSession;
  let userWallet;
  let userSession;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);

    adminWallet = Wallet.createRandom();
    await t.db.collection(COLLECTIONS.chainState).updateOne(
      { _id: 'market' },
      {
        $set: {
          feeBps: 1000,
          accumulatedFeesWei: '0',
          paused: false,
          owner: adminWallet.address.toLowerCase(),
        },
      },
      { upsert: true },
    );
    await t.db.collection(COLLECTIONS.syncState).updateOne(
      { _id: 'main' },
      { $set: { lastBlock: 500 } },
      { upsert: true },
    );

    ({ server, baseUrl } = await startTestApp({ db: t.db }));

    adminSession = await loginWalletUser(baseUrl, adminWallet);
    passSession = await registerPasswordUser(baseUrl, 'kyc_pass_user', 'MatKhauKyc!2026');
    userWallet = Wallet.createRandom();
    userSession = await loginWalletUser(baseUrl, userWallet);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('K1. Tài khoản mật khẩu không dùng KYC; ví mới ở trạng thái none', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const passRes = await fetch(`${baseUrl}/api/me/kyc`, {
      headers: { Cookie: passSession.cookie },
    });
    assert.equal(passRes.status, 400);
    assert.equal((await passRes.json()).error.code, 'KYC_WALLET_ONLY');

    const walletRes = await fetch(`${baseUrl}/api/me/kyc`, {
      headers: { Cookie: userSession.cookie },
    });
    assert.equal(walletRes.status, 200);
    const body = await walletRes.json();
    assert.equal(body.kyc.status, 'none');
    assert.equal(body.kyc.draftUploaded, false);
    assert.equal(body.kyc.submittedAt, null);
    assert.equal(body.kyc.reviewedAt, null);
    assert.equal(body.kyc.rejectReason, null);
  });

  it('K2. Tải ảnh: sai kiểu, không phải JPEG, quá lớn đều bị từ chối; JPEG hợp lệ được nhận', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const wrongType = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/png',
      },
      body: FAKE_JPEG,
    });
    assert.equal(wrongType.status, 415);
    assert.equal((await wrongType.json()).error.code, 'UNSUPPORTED_MEDIA_TYPE');

    const randomBytes = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: Buffer.alloc(2048, 0x42),
    });
    assert.equal(randomBytes.status, 400);
    assert.equal((await randomBytes.json()).error.code, 'KYC_IMAGE_INVALID');

    const tooLarge = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        Buffer.alloc(KYC_MAX_IMAGE_BYTES + 100, 1),
        Buffer.from([0xff, 0xd9]),
      ]),
    });
    assert.equal(tooLarge.status, 413);

    const beforeMs = Date.now();
    const okRes = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: FAKE_JPEG,
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.deepEqual(okBody, { uploaded: true, size: FAKE_JPEG.length });

    const doc = await t.db
      .collection(COLLECTIONS.kycDocuments)
      .findOne({ _id: new ObjectId(userSession.user.id) });
    assert.ok(doc);
    assert.ok(doc.expiresAt instanceof Date);
    const ttlDiff = doc.expiresAt.getTime() - beforeMs;
    assert.ok(ttlDiff >= KYC_DRAFT_TTL_MS - 10_000 && ttlDiff <= KYC_DRAFT_TTL_MS + 10_000);

    const meRes = await fetch(`${baseUrl}/api/me/kyc`, {
      headers: { Cookie: userSession.cookie },
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).kyc.draftUploaded, true);
  });

  it('K3. Gửi hồ sơ: dưới 18 tuổi bị từ chối và xóa ảnh; thiếu xác nhận báo 400; đủ 18 tuổi thì chờ duyệt', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const userOid = new ObjectId(userSession.user.id);

    // Dưới 18 tuổi (17 năm trước) → 400 KYC_UNDERAGE và xóa ảnh
    const underageRes = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: birthDateYearsAgo(17),
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(underageRes.status, 400);
    assert.equal((await underageRes.json()).error.code, 'KYC_UNDERAGE');
    assert.equal(
      await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: userOid }),
      null,
    );

    // Tải lại ảnh
    const reupload = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: FAKE_JPEG,
    });
    assert.equal(reupload.status, 200);

    // confirmAdult: false → 400
    const adultFalse = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: birthDateYearsAgo(18),
        confirmAdult: false,
        consent: true,
      }),
    });
    assert.equal(adultFalse.status, 400);

    // Thiếu consent → 400
    const noConsent = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: birthDateYearsAgo(18),
        confirmAdult: true,
      }),
    });
    assert.equal(noConsent.status, 400);

    // Ngày không tồn tại 2000-02-30 → 400
    const badDate = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: '2000-02-30',
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(badDate.status, 400);

    // Đúng 18 năm trước hôm nay → 200 pending
    const birth18 = birthDateYearsAgo(18);
    const okRes = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: birth18,
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.kyc.status, 'pending');
    assert.equal(okBody.kyc.draftUploaded, false);

    const doc = await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: userOid });
    assert.ok(doc);
    assert.equal(doc.fullName, 'Nguyễn Văn An');
    assert.equal(doc.birthDate, birth18);
    assert.equal('expiresAt' in doc, false);

    // Gửi lại khi đang chờ → 409 KYC_PENDING
    const dupSubmit = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Nguyễn Văn An',
        birthDate: birth18,
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(dupSubmit.status, 409);
    assert.equal((await dupSubmit.json()).error.code, 'KYC_PENDING');

    // Tải ảnh khi đang chờ → 409 KYC_PENDING
    const dupUpload = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: userSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: FAKE_JPEG,
    });
    assert.equal(dupUpload.status, 409);
    assert.equal((await dupUpload.json()).error.code, 'KYC_PENDING');
  });

  it('K4. Quản trị viên xem và duyệt; dữ liệu cá nhân bị xóa sau khi duyệt', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // Người không phải quản trị viên gọi GET /api/admin/kyc → 403
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/kyc`, {
      headers: { Cookie: userSession.cookie },
    });
    assert.equal(nonAdminRes.status, 403);

    // Quản trị viên xem danh sách chờ duyệt
    const listRes = await fetch(`${baseUrl}/api/admin/kyc?status=pending`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const item = listBody.items.find((x) => x.userId === userSession.user.id);
    assert.ok(item);
    assert.equal(item.fullName, 'Nguyễn Văn An');
    assert.equal(item.birthDate, birthDateYearsAgo(18));
    assert.ok(item.age >= 18);
    assert.equal(item.hasDocument, true);

    // Xem ảnh giấy tờ
    const docRes = await fetch(`${baseUrl}/api/admin/kyc/${userSession.user.id}/document`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(docRes.status, 200);
    assert.ok(docRes.headers.get('content-type')?.includes('image/jpeg'));
    assert.ok(docRes.headers.get('cache-control')?.includes('no-store'));
    const imgBuf = Buffer.from(await docRes.arrayBuffer());
    assert.deepEqual(imgBuf, FAKE_JPEG);

    const viewAlert = await waitForAlert(t.db, {
      sid: 'ADM-kyc.view',
      'evidence.userId': userSession.user.id,
    });
    assert.ok(viewAlert);

    // Duyệt hồ sơ
    const approveRes = await fetch(`${baseUrl}/api/admin/kyc/${userSession.user.id}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie },
    });
    assert.equal(approveRes.status, 200);
    const approveBody = await approveRes.json();
    assert.equal(approveBody.item.status, 'approved');
    assert.equal(approveBody.item.fullName, null);

    // Dữ liệu kyc_documents đã bị xóa
    assert.equal(
      await t.db
        .collection(COLLECTIONS.kycDocuments)
        .findOne({ _id: new ObjectId(userSession.user.id) }),
      null,
    );

    // GET .../document nhận 404
    const docAfter = await fetch(`${baseUrl}/api/admin/kyc/${userSession.user.id}/document`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(docAfter.status, 404);

    // Danh sách approved có mục này với fullName: null
    const approvedListRes = await fetch(`${baseUrl}/api/admin/kyc?status=approved`, {
      headers: { Cookie: adminSession.cookie },
    });
    assert.equal(approvedListRes.status, 200);
    const approvedItem = (await approvedListRes.json()).items.find(
      (x) => x.userId === userSession.user.id,
    );
    assert.ok(approvedItem);
    assert.equal(approvedItem.fullName, null);

    // Có cảnh báo ADM-kyc.approve
    const approveAlert = await waitForAlert(t.db, {
      sid: 'ADM-kyc.approve',
      'evidence.userId': userSession.user.id,
    });
    assert.ok(approveAlert);

    // Duyệt lần hai → 409 KYC_NOT_PENDING
    const approveAgain = await fetch(`${baseUrl}/api/admin/kyc/${userSession.user.id}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie },
    });
    assert.equal(approveAgain.status, 409);
    assert.equal((await approveAgain.json()).error.code, 'KYC_NOT_PENDING');

    // Quản trị viên tự gửi hồ sơ rồi tự duyệt → cảnh báo có (tự duyệt)
    const adminUpload = await fetch(`${baseUrl}/api/me/kyc/document`, {
      method: 'PUT',
      headers: {
        Origin: ORIGIN,
        Cookie: adminSession.cookie,
        'Content-Type': 'image/jpeg',
      },
      body: FAKE_JPEG,
    });
    assert.equal(adminUpload.status, 200);

    const adminSubmit = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Cookie: adminSession.cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fullName: 'Quản Trị Viên',
        birthDate: birthDateYearsAgo(25),
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(adminSubmit.status, 200);

    const selfApprove = await fetch(`${baseUrl}/api/admin/kyc/${adminSession.user.id}/approve`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie },
    });
    assert.equal(selfApprove.status, 200);

    const selfAlert = await waitForAlert(t.db, {
      sid: 'ADM-kyc.approve',
      'evidence.userId': adminSession.user.id,
    });
    assert.ok(selfAlert);
    assert.ok(selfAlert.message.includes('(tự duyệt)'));
  });

  it('K5. Trạng thái công khai và trạng thái niêm yết theo KYC', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const sellerA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const sellerB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const sellerC = '0xcccccccccccccccccccccccccccccccccccccccc';
    const otherD = '0xdddddddddddddddddddddddddddddddddddddddd';
    const now = new Date();
    const consent = { terms: 1, privacy: 1, at: now };

    await t.db.collection(COLLECTIONS.users).insertMany([
      {
        kind: 'wallet',
        address: sellerA,
        createdAt: now,
        lastLoginAt: now,
        consent,
        kyc: { status: 'approved', submittedAt: now, reviewedAt: now, reviewedBy: adminSession.address },
      },
      {
        kind: 'wallet',
        address: sellerB,
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
      {
        kind: 'wallet',
        address: sellerC,
        createdAt: now,
        lastLoginAt: now,
        consent,
        adminLock: { at: now, reason: 'Khóa thử', by: adminSession.address },
      },
    ]);

    await t.db.collection(COLLECTIONS.nfts).insertMany([
      {
        nft: NFT,
        tokenId: 10,
        owner: sellerA,
        ownerPos: pos(100, 0),
        tokenUri: 'data:application/json;base64,e30=',
        name: 'Tác phẩm A',
        mintedBlock: 100,
        mintedTx: tx(10),
      },
      {
        nft: NFT,
        tokenId: 11,
        owner: sellerB,
        ownerPos: pos(101, 0),
        tokenUri: 'data:application/json;base64,e30=',
        name: 'Tác phẩm B',
        mintedBlock: 101,
        mintedTx: tx(11),
      },
      {
        nft: NFT,
        tokenId: 12,
        owner: sellerC,
        ownerPos: pos(102, 0),
        tokenUri: 'data:application/json;base64,e30=',
        name: 'Tác phẩm C',
        mintedBlock: 102,
        mintedTx: tx(12),
      },
      {
        nft: NFT,
        tokenId: 13,
        owner: otherD,
        ownerPos: pos(103, 0),
        tokenUri: 'data:application/json;base64,e30=',
        name: 'Tác phẩm Stale',
        mintedBlock: 103,
        mintedTx: tx(13),
      },
    ]);

    await t.db.collection(COLLECTIONS.listings).insertMany([
      {
        nft: NFT,
        tokenId: 10,
        active: true,
        seller: sellerA,
        priceWei: '2000000000000000',
        priceGwei: 2_000_000,
        listedBlock: 200,
        listedTx: tx(20),
        pos: pos(200, 1),
      },
      {
        nft: NFT,
        tokenId: 11,
        active: true,
        seller: sellerB,
        priceWei: '500000000000000',
        priceGwei: 500_000,
        listedBlock: 201,
        listedTx: tx(21),
        pos: pos(201, 1),
      },
      {
        nft: NFT,
        tokenId: 12,
        active: true,
        seller: sellerC,
        priceWei: '400000000000000',
        priceGwei: 400_000,
        listedBlock: 202,
        listedTx: tx(22),
        pos: pos(202, 1),
      },
      {
        nft: NFT,
        tokenId: 13,
        active: true,
        seller: sellerB,
        priceWei: '300000000000000',
        priceGwei: 300_000,
        listedBlock: 203,
        listedTx: tx(23),
        pos: pos(203, 1),
      },
    ]);

    // GET /api/owners/A/status & B
    const statusARes = await fetch(`${baseUrl}/api/owners/${sellerA}/status`);
    assert.equal(statusARes.status, 200);
    assert.deepEqual(await statusARes.json(), {
      address: sellerA,
      locked: false,
      kycVerified: true,
      kycRequired: true,
    });

    const statusBRes = await fetch(`${baseUrl}/api/owners/${sellerB}/status`);
    assert.equal(statusBRes.status, 200);
    assert.equal((await statusBRes.json()).kycVerified, false);

    // GET /api/nfts?status=active chỉ có A
    const activeRes = await fetch(`${baseUrl}/api/nfts?status=active`);
    assert.equal(activeRes.status, 200);
    const activeBody = await activeRes.json();
    assert.deepEqual(
      activeBody.items.map((x) => x.tokenId),
      [10],
    );

    // GET /api/nfts?status=all
    const allRes = await fetch(`${baseUrl}/api/nfts?status=all`);
    assert.equal(allRes.status, 200);
    const allItems = (await allRes.json()).items;
    assert.equal(allItems.find((x) => x.tokenId === 10).listing.status, 'active');
    assert.equal(allItems.find((x) => x.tokenId === 11).listing.status, 'unverified');
    assert.equal(allItems.find((x) => x.tokenId === 12).listing.status, 'suspended');
    assert.equal(allItems.find((x) => x.tokenId === 13).listing.status, 'stale');

    // GET /api/stats
    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.activeListings, 1);
    assert.equal(stats.floorWei, '2000000000000000');
  });

  it('K6. Từ chối, gửi lại, thu hồi', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const w = Wallet.createRandom();
    const s = await loginWalletUser(baseUrl, w);

    // Tải ảnh và gửi hồ sơ
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc/document`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'image/jpeg' },
          body: FAKE_JPEG,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc`, {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: 'Trần Thị Bình',
            birthDate: birthDateYearsAgo(22),
            confirmAdult: true,
            consent: true,
          }),
        })
      ).status,
      200,
    );

    // Lý do 2 ký tự → 400
    const shortReason = await fetch(`${baseUrl}/api/admin/kyc/${s.user.id}/reject`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'ab' }),
    });
    assert.equal(shortReason.status, 400);

    // Từ chối với lý do hợp lệ → 200, rejected, xóa ảnh, cảnh báo ADM-kyc.reject
    const rejectRes = await fetch(`${baseUrl}/api/admin/kyc/${s.user.id}/reject`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Ảnh bị mờ, hãy chụp lại' }),
    });
    assert.equal(rejectRes.status, 200);
    assert.equal((await rejectRes.json()).item.status, 'rejected');
    assert.equal(
      await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: new ObjectId(s.user.id) }),
      null,
    );
    const rejectAlert = await waitForAlert(t.db, {
      sid: 'ADM-kyc.reject',
      'evidence.userId': s.user.id,
    });
    assert.ok(rejectAlert);

    // Người dùng tải ảnh và gửi lại được (về pending)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc/document`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'image/jpeg' },
          body: FAKE_JPEG,
        })
      ).status,
      200,
    );
    const resubmit = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Trần Thị Bình',
        birthDate: birthDateYearsAgo(22),
        confirmAdult: true,
        consent: true,
      }),
    });
    assert.equal(resubmit.status, 200);
    assert.equal((await resubmit.json()).kyc.status, 'pending');

    // Duyệt rồi thu hồi
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/kyc/${s.user.id}/approve`, {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: adminSession.cookie },
        })
      ).status,
      200,
    );

    const revokeRes = await fetch(`${baseUrl}/api/admin/kyc/${s.user.id}/reject`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: adminSession.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Thu hồi do phát hiện sai thông tin' }),
    });
    assert.equal(revokeRes.status, 200);
    assert.equal((await revokeRes.json()).item.status, 'rejected');

    const statusAfter = await fetch(`${baseUrl}/api/owners/${s.address}/status`);
    assert.equal(statusAfter.status, 200);
    assert.equal((await statusAfter.json()).kycVerified, false);

    const revokeAlert = await waitForAlert(t.db, {
      sid: 'ADM-kyc.revoke',
      'evidence.userId': s.user.id,
    });
    assert.ok(revokeAlert);
  });

  it('K7. Rút hồ sơ và xóa tài khoản xóa sạch dữ liệu KYC', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const w = Wallet.createRandom();
    const s = await loginWalletUser(baseUrl, w);
    const oid = new ObjectId(s.user.id);

    // Gửi hồ sơ → pending
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc/document`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'image/jpeg' },
          body: FAKE_JPEG,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc`, {
          method: 'POST',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: 'Lê Minh Cường',
            birthDate: birthDateYearsAgo(20),
            confirmAdult: true,
            consent: true,
          }),
        })
      ).status,
      200,
    );

    // Rút hồ sơ → 204, status về none, kyc_documents không còn bản ghi
    const withdrawRes = await fetch(`${baseUrl}/api/me/kyc`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: s.cookie },
    });
    assert.equal(withdrawRes.status, 204);

    const meAfter = await fetch(`${baseUrl}/api/me/kyc`, {
      headers: { Cookie: s.cookie },
    });
    assert.equal(meAfter.status, 200);
    const meBody = await meAfter.json();
    assert.equal(meBody.kyc.status, 'none');
    assert.equal(meBody.kyc.draftUploaded, false);
    assert.equal(await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: oid }), null);

    // Tải ảnh nháp rồi xóa tài khoản → kyc_documents không còn bản ghi
    assert.equal(
      (
        await fetch(`${baseUrl}/api/me/kyc/document`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'image/jpeg' },
          body: FAKE_JPEG,
        })
      ).status,
      200,
    );
    assert.ok(await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: oid }));

    const delRes = await fetch(`${baseUrl}/api/me`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: s.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: s.address }),
    });
    assert.equal(delRes.status, 204);
    assert.equal(await t.db.collection(COLLECTIONS.kycDocuments).findOne({ _id: oid }), null);
  });

  it('K8. Tắt KYC bằng DISABLED_FEATURES', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const offApp = await startTestApp({ db: t.db, disabledFeatures: ['kyc'] });
    try {
      const meKyc = await fetch(`${offApp.baseUrl}/api/me/kyc`, {
        headers: { Cookie: userSession.cookie },
      });
      assert.equal(meKyc.status, 404);
      assert.equal((await meKyc.json()).error.code, 'FEATURE_DISABLED');

      const adminKyc = await fetch(`${offApp.baseUrl}/api/admin/kyc`, {
        headers: { Cookie: adminSession.cookie },
      });
      assert.equal(adminKyc.status, 404);
      assert.equal((await adminKyc.json()).error.code, 'FEATURE_DISABLED');

      const cfgRes = await fetch(`${offApp.baseUrl}/api/config`);
      assert.equal(cfgRes.status, 200);
      assert.equal((await cfgRes.json()).features.kyc, false);

      const sellerB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
      const statusRes = await fetch(`${offApp.baseUrl}/api/owners/${sellerB}/status`);
      assert.equal(statusRes.status, 200);
      const statusBody = await statusRes.json();
      assert.equal(statusBody.kycRequired, false);

      const nftBRes = await fetch(`${offApp.baseUrl}/api/nfts/11`);
      assert.equal(nftBRes.status, 200);
      assert.equal((await nftBRes.json()).listing.status, 'active');

      const statsRes = await fetch(`${offApp.baseUrl}/api/stats`);
      assert.equal(statsRes.status, 200);
      const stats = await statsRes.json();
      assert.equal(stats.activeListings, 2);
      assert.equal(stats.floorWei, '500000000000000');
    } finally {
      await new Promise((resolve) => offApp.server.close(resolve));
    }
  });
});
