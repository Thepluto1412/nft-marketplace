'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

const NFT = '0x1111111111111111111111111111111111111111';
const MARKET = '0x3333333333333333333333333333333333333333';

const SELLER_S = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SELLER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OTHER_C = '0xcccccccccccccccccccccccccccccccccccccccc';
const NO_ACCOUNT = '0xdddddddddddddddddddddddddddddddddddddddd';

const PRICE_S_WEI = '500000000000000';
const PRICE_S_GWEI = 500_000;
const PRICE_B_WEI = '2000000000000000';
const PRICE_B_GWEI = 2_000_000;
const PRICE_STALE_WEI = '1000000000000000';
const PRICE_STALE_GWEI = 1_000_000;

const pos = (blockNumber, logIndex) => blockNumber * 1_000_000 + logIndex;
const tx = (n) => `0x${String(n).padStart(64, '0')}`;

describe('Khóa ví trên website (GET /api/owners/:address/status và listing suspended)', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);

    const { db } = t;
    const now = new Date();
    const consent = { terms: 1, privacy: 1, at: now };

    await db.collection(COLLECTIONS.users).insertMany([
      {
        kind: 'wallet',
        address: SELLER_S,
        createdAt: now,
        lastLoginAt: now,
        consent,
        adminLock: { at: now, reason: 'Lý do thử', by: null },
      },
      {
        kind: 'wallet',
        address: SELLER_B,
        createdAt: now,
        lastLoginAt: now,
        consent,
      },
    ]);

    await db.collection(COLLECTIONS.nfts).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        owner: SELLER_S,
        ownerPos: pos(100, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4w',
        name: 'Tác phẩm của S',
        description: 'Đang bị tạm ngừng bán',
        mintedBlock: 100,
        mintedTx: tx(1),
      },
      {
        nft: NFT,
        tokenId: 1,
        owner: SELLER_B,
        ownerPos: pos(101, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4x',
        name: 'Tác phẩm của B',
        description: 'Đang bán bình thường',
        mintedBlock: 101,
        mintedTx: tx(2),
      },
      {
        nft: NFT,
        tokenId: 2,
        owner: OTHER_C,
        ownerPos: pos(260, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4y',
        name: 'Tác phẩm đã chuyển chủ',
        description: 'Niêm yết cũ của S',
        mintedBlock: 102,
        mintedTx: tx(3),
      },
    ]);

    await db.collection(COLLECTIONS.listings).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        active: true,
        seller: SELLER_S,
        priceWei: PRICE_S_WEI,
        priceGwei: PRICE_S_GWEI,
        listedBlock: 200,
        listedTx: tx(10),
        pos: pos(200, 1),
      },
      {
        nft: NFT,
        tokenId: 1,
        active: true,
        seller: SELLER_B,
        priceWei: PRICE_B_WEI,
        priceGwei: PRICE_B_GWEI,
        listedBlock: 201,
        listedTx: tx(11),
        pos: pos(201, 1),
      },
      {
        nft: NFT,
        tokenId: 2,
        active: true,
        seller: SELLER_S,
        priceWei: PRICE_STALE_WEI,
        priceGwei: PRICE_STALE_GWEI,
        listedBlock: 202,
        listedTx: tx(12),
        pos: pos(202, 1),
      },
    ]);

    await db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      feeBps: 1000,
      accumulatedFeesWei: '0',
      paused: false,
      owner: SELLER_B,
    });

    await db.collection(COLLECTIONS.syncState).insertOne({
      _id: 'main',
      lastBlock: 300,
    });

    const config = {
      chainId: 11155111,
      trustProxy: false,
      myNftAddress: NFT,
      marketAddress: MARKET,
      disabledFeatures: ['kyc'],
    };
    const app = createApp({ db, config });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('1. GET /api/owners/:address/status trả đúng trạng thái khóa và không lộ lý do', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // Ví bị khóa
    const lockedRes = await fetch(`${baseUrl}/api/owners/${SELLER_S}/status`);
    assert.equal(lockedRes.status, 200);
    const lockedBody = await lockedRes.json();
    assert.deepEqual(lockedBody, {
      address: SELLER_S,
      locked: true,
      kycVerified: false,
      kycRequired: false,
    });
    assert.equal('reason' in lockedBody, false);

    // Địa chỉ có chữ hoa → trả về chữ thường
    const upperS = `0x${SELLER_S.slice(2).toUpperCase()}`;
    const upperRes = await fetch(`${baseUrl}/api/owners/${upperS}/status`);
    assert.equal(upperRes.status, 200);
    const upperBody = await upperRes.json();
    assert.deepEqual(upperBody, {
      address: SELLER_S,
      locked: true,
      kycVerified: false,
      kycRequired: false,
    });
    assert.equal('reason' in upperBody, false);

    // Ví chưa có tài khoản
    const noAccRes = await fetch(`${baseUrl}/api/owners/${NO_ACCOUNT}/status`);
    assert.equal(noAccRes.status, 200);
    const noAccBody = await noAccRes.json();
    assert.deepEqual(noAccBody, {
      address: NO_ACCOUNT,
      locked: false,
      kycVerified: false,
      kycRequired: false,
    });

    // Địa chỉ sai định dạng → 400
    const badRes = await fetch(`${baseUrl}/api/owners/0x1234/status`);
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.error.code, 'VALIDATION_ERROR');
  });

  it('2. Niêm yết hợp lệ của ví bị khóa chuyển sang suspended và bị loại khỏi active/stats', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    // status=active: có token của B (1), không có token của S (0)
    const activeRes = await fetch(`${baseUrl}/api/nfts?status=active`);
    assert.equal(activeRes.status, 200);
    const activeBody = await activeRes.json();
    assert.deepEqual(
      activeBody.items.map((x) => x.tokenId),
      [1],
    );
    assert.equal(activeBody.items[0].listing.status, 'active');

    // status=all: có token của S với listing.status === 'suspended'
    const allRes = await fetch(`${baseUrl}/api/nfts?status=all`);
    assert.equal(allRes.status, 200);
    const allBody = await allRes.json();
    const tokenS = allBody.items.find((x) => x.tokenId === 0);
    assert.ok(tokenS);
    assert.equal(tokenS.listing.status, 'suspended');
    assert.equal('listingStatus' in tokenS, false);

    // status=invalid: không có token 0 của S (chỉ có token 2 stale)
    const invRes = await fetch(`${baseUrl}/api/nfts?status=invalid`);
    assert.equal(invRes.status, 200);
    const invBody = await invRes.json();
    assert.ok(!invBody.items.some((x) => x.tokenId === 0));

    // GET /api/nfts/:tokenId cho token của S
    const detailRes = await fetch(`${baseUrl}/api/nfts/0`);
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.listing.status, 'suspended');
    assert.equal('listingStatus' in detailBody, false);

    // GET /api/owners/:S/nfts
    const ownerRes = await fetch(`${baseUrl}/api/owners/${SELLER_S}/nfts`);
    assert.equal(ownerRes.status, 200);
    const ownerItems = await ownerRes.json();
    assert.equal(ownerItems.length, 1);
    assert.equal(ownerItems[0].tokenId, 0);
    assert.equal(ownerItems[0].listing.status, 'suspended');
    assert.equal('listingStatus' in ownerItems[0], false);

    // GET /api/stats: chỉ tính niêm yết của B, floorWei bằng giá của B
    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.activeListings, 1);
    assert.equal(stats.staleListings, 1);
    assert.equal(stats.floorWei, PRICE_B_WEI);
  });

  it('3. S bị khóa nhưng NFT đã chuyển sang ví khác → stale ưu tiên hơn suspended', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const detailRes = await fetch(`${baseUrl}/api/nfts/2`);
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.equal(detailBody.listing.status, 'stale');

    const invRes = await fetch(`${baseUrl}/api/nfts?status=invalid`);
    assert.equal(invRes.status, 200);
    const invBody = await invRes.json();
    assert.deepEqual(
      invBody.items.map((x) => x.tokenId),
      [2],
    );
    assert.equal(invBody.items[0].listing.status, 'stale');
  });

  it('4. Gỡ khóa S → mọi endpoint trả lại active, stats đếm cả S và status trả locked: false', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    await t.db
      .collection(COLLECTIONS.users)
      .updateOne({ kind: 'wallet', address: SELLER_S }, { $unset: { adminLock: '' } });

    const statusRes = await fetch(`${baseUrl}/api/owners/${SELLER_S}/status`);
    assert.equal(statusRes.status, 200);
    assert.deepEqual(await statusRes.json(), {
      address: SELLER_S,
      locked: false,
      kycVerified: false,
      kycRequired: false,
    });

    const activeRes = await fetch(`${baseUrl}/api/nfts?status=active`);
    assert.equal(activeRes.status, 200);
    const activeBody = await activeRes.json();
    assert.deepEqual(
      activeBody.items.map((x) => x.tokenId),
      [0, 1],
    );
    assert.equal(activeBody.items[0].listing.status, 'active');

    const allRes = await fetch(`${baseUrl}/api/nfts?status=all`);
    assert.equal(allRes.status, 200);
    const allBody = await allRes.json();
    const tokenS = allBody.items.find((x) => x.tokenId === 0);
    assert.equal(tokenS.listing.status, 'active');

    const detailRes = await fetch(`${baseUrl}/api/nfts/0`);
    assert.equal(detailRes.status, 200);
    assert.equal((await detailRes.json()).listing.status, 'active');

    const ownerRes = await fetch(`${baseUrl}/api/owners/${SELLER_S}/nfts`);
    assert.equal(ownerRes.status, 200);
    const ownerItems = await ownerRes.json();
    assert.equal(ownerItems[0].listing.status, 'active');

    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.activeListings, 2);
    assert.equal(stats.staleListings, 1);
    assert.equal(stats.floorWei, PRICE_S_WEI);
  });
});
