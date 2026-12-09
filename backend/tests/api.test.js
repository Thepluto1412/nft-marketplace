'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

const NFT = '0x1111111111111111111111111111111111111111';
const OTHER_NFT = '0x2222222222222222222222222222222222222222';
const MARKET = '0x3333333333333333333333333333333333333333';
const ZERO = '0x0000000000000000000000000000000000000000';

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const B = '0xbbbb1234bbbb1234bbbb1234bbbb1234bbbb1234';
const C = '0xcccccccccccccccccccccccccccccccccccccccc';

const pos = (blockNumber, logIndex) => blockNumber * 1_000_000 + logIndex;
const ts = (sec) => new Date(sec * 1000);
const tx = (n) => `0x${String(n).padStart(64, '0')}`;

describe('REST API đọc dữ liệu (/api/*)', () => {
  let t;
  let server;
  let baseUrl;

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);

    const { db } = t;

    await db.collection(COLLECTIONS.nfts).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        owner: A,
        ownerPos: pos(100, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4w',
        name: 'Vịnh đá vôi',
        description: 'Vịnh đẹp',
        mintedBlock: 100,
        mintedTx: tx(1),
      },
      {
        nft: NFT,
        tokenId: 1,
        owner: A,
        ownerPos: pos(101, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4x',
        name: 'Ruộng bậc thang',
        description: 'Mùa lúa chín',
        mintedBlock: 101,
        mintedTx: tx(2),
      },
      {
        nft: NFT,
        tokenId: 2,
        owner: B,
        ownerPos: pos(260, 0),
        tokenUri: 'data:application/json;base64,dG9rZW4y',
        name: 'Cửu Long',
        description: 'Chín nhánh sông',
        mintedBlock: 102,
        mintedTx: tx(3),
      },
      {
        nft: NFT,
        tokenId: 3,
        owner: C,
        ownerPos: pos(250, 1),
        tokenUri: 'data:application/json;base64,dG9rZW4z',
        name: 'Mái ngói',
        description: 'Phố cổ',
        mintedBlock: 103,
        mintedTx: tx(4),
      },
      {
        nft: NFT,
        tokenId: 4,
        owner: A,
        ownerPos: pos(104, 0),
        tokenUri: 'data:text/plain,broken',
        name: null,
        description: null,
        mintedBlock: 104,
        mintedTx: tx(5),
      },
      {
        nft: OTHER_NFT,
        tokenId: 99,
        owner: A,
        ownerPos: pos(105, 0),
        tokenUri: 'data:application/json;base64,b3RoZXI=',
        name: 'Hợp đồng khác',
        description: 'Không được xuất hiện',
        mintedBlock: 105,
        mintedTx: tx(6),
      },
    ]);

    await db.collection(COLLECTIONS.listings).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        active: true,
        seller: A,
        priceWei: '2000000000000000',
        priceGwei: 2_000_000,
        listedBlock: 200,
        listedTx: tx(10),
        pos: pos(200, 1),
      },
      {
        nft: NFT,
        tokenId: 1,
        active: true,
        seller: A,
        priceWei: '500000000000000',
        priceGwei: 500_000,
        listedBlock: 210,
        listedTx: tx(11),
        pos: pos(210, 1),
      },
      {
        nft: NFT,
        tokenId: 2,
        active: true,
        seller: A,
        priceWei: '1000000000000000',
        priceGwei: 1_000_000,
        listedBlock: 205,
        listedTx: tx(12),
        pos: pos(205, 1),
      },
      {
        nft: NFT,
        tokenId: 3,
        active: false,
        seller: A,
        priceWei: '3000000000000000',
        priceGwei: 3_000_000,
        listedBlock: 220,
        listedTx: tx(13),
        pos: pos(230, 0),
      },
    ]);

    await db.collection(COLLECTIONS.events).insertMany([
      ...[0, 1, 2, 3, 4].map((id) => ({
        blockNumber: 100 + id,
        blockTime: ts(1_700_000_000 + id * 10),
        txHash: tx(1 + id),
        logIndex: 0,
        pos: pos(100 + id, 0),
        contract: NFT,
        event: 'Transfer',
        nft: NFT,
        tokenId: id,
        from: ZERO,
        to: id === 2 ? A : id === 3 ? A : A,
        priceWei: null,
        priceGwei: null,
        args: { from: ZERO, to: A, tokenId: String(id) },
      })),
      {
        blockNumber: 200,
        blockTime: ts(1_700_001_000),
        txHash: tx(10),
        logIndex: 1,
        pos: pos(200, 1),
        contract: MARKET,
        event: 'ItemListed',
        nft: NFT,
        tokenId: 0,
        from: A,
        to: null,
        priceWei: '2000000000000000',
        priceGwei: 2_000_000,
        args: { seller: A, nft: NFT, tokenId: '0', price: '2000000000000000' },
      },
      {
        blockNumber: 230,
        blockTime: ts(1_700_002_000),
        txHash: tx(14),
        logIndex: 0,
        pos: pos(230, 0),
        contract: MARKET,
        event: 'ListingCancelled',
        nft: NFT,
        tokenId: 3,
        from: A,
        to: null,
        priceWei: null,
        priceGwei: null,
        args: { seller: A, nft: NFT, tokenId: '3' },
      },
      // Bán token 3: cùng txHash có cả Transfer A->C và ItemSold
      {
        blockNumber: 250,
        blockTime: ts(1_700_003_000),
        txHash: tx(15),
        logIndex: 1,
        pos: pos(250, 1),
        contract: NFT,
        event: 'Transfer',
        nft: NFT,
        tokenId: 3,
        from: A,
        to: C,
        priceWei: null,
        priceGwei: null,
        args: { from: A, to: C, tokenId: '3' },
      },
      {
        blockNumber: 250,
        blockTime: ts(1_700_003_000),
        txHash: tx(15),
        logIndex: 2,
        pos: pos(250, 2),
        contract: MARKET,
        event: 'ItemSold',
        nft: NFT,
        tokenId: 3,
        from: A,
        to: C,
        priceWei: '3000000000000000',
        priceGwei: 3_000_000,
        args: { buyer: C, nft: NFT, tokenId: '3', seller: A, price: '3000000000000000' },
      },
      // Transfer ngoài sàn A -> B của token 2 (txHash riêng)
      {
        blockNumber: 260,
        blockTime: ts(1_700_004_000),
        txHash: tx(16),
        logIndex: 0,
        pos: pos(260, 0),
        contract: NFT,
        event: 'Transfer',
        nft: NFT,
        tokenId: 2,
        from: A,
        to: B,
        priceWei: null,
        priceGwei: null,
        args: { from: A, to: B, tokenId: '2' },
      },
      // Sự kiện quản trị sàn
      {
        blockNumber: 270,
        blockTime: ts(1_700_005_000),
        txHash: tx(17),
        logIndex: 0,
        pos: pos(270, 0),
        contract: MARKET,
        event: 'FeeUpdated',
        nft: null,
        tokenId: null,
        from: null,
        to: null,
        priceWei: null,
        priceGwei: null,
        args: { newFeeBps: '1000' },
      },
    ]);

    await db.collection(COLLECTIONS.chainState).insertOne({
      _id: 'market',
      feeBps: 1000,
      accumulatedFeesWei: '300000000000000',
      paused: false,
      owner: A,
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

  it('1. GET /api/nfts mặc định trả listing active sắp theo lot', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/nfts`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.total, 2);
    assert.equal(body.page, 1);
    assert.equal(body.limit, 50);
    assert.equal(body.syncedToBlock, 300);
    assert.deepEqual(
      body.items.map((x) => x.tokenId),
      [0, 1],
    );
    assert.equal(body.items[0].lot, 'Lot 001');
    assert.equal(body.items[0].name, 'Vịnh đá vôi');
    assert.equal(body.items[0].tokenURI, 'data:application/json;base64,dG9rZW4w');
    assert.equal(typeof body.items[0].listing.priceWei, 'string');
    assert.equal(body.items[0].listing.priceWei, '2000000000000000');
    assert.equal(body.items[0].listing.status, 'active');
  });

  it('2. GET /api/nfts với status=all và status=invalid lọc đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const allRes = await fetch(`${baseUrl}/api/nfts?status=all`);
    assert.equal(allRes.status, 200);
    const allBody = await allRes.json();
    assert.equal(allBody.total, 5);
    assert.deepEqual(
      allBody.items.map((x) => x.tokenId),
      [0, 1, 2, 3, 4],
    );
    assert.ok(!allBody.items.some((x) => x.tokenId === 99));

    const invRes = await fetch(`${baseUrl}/api/nfts?status=invalid`);
    assert.equal(invRes.status, 200);
    const invBody = await invRes.json();
    assert.equal(invBody.total, 1);
    assert.equal(invBody.items[0].tokenId, 2);
    assert.equal(invBody.items[0].listing.status, 'stale');
  });

  it('3. GET /api/nfts sắp xếp price_asc, price_desc, recent đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const asc = await (await fetch(`${baseUrl}/api/nfts?status=all&sort=price_asc`)).json();
    assert.deepEqual(
      asc.items.map((x) => x.tokenId),
      [1, 2, 0, 3, 4],
    );

    const desc = await (await fetch(`${baseUrl}/api/nfts?status=all&sort=price_desc`)).json();
    assert.deepEqual(
      desc.items.map((x) => x.tokenId),
      [0, 2, 1, 3, 4],
    );

    const recent = await (await fetch(`${baseUrl}/api/nfts?status=all&sort=recent`)).json();
    assert.deepEqual(
      recent.items.map((x) => x.tokenId),
      [1, 2, 0, 3, 4],
    );
  });

  it('4. GET /api/nfts lọc theo minWei và maxWei đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const minRes = await (await fetch(`${baseUrl}/api/nfts?minWei=1000000000000000`)).json();
    assert.deepEqual(
      minRes.items.map((x) => x.tokenId),
      [0],
    );

    const maxRes = await (await fetch(`${baseUrl}/api/nfts?maxWei=600000000000000`)).json();
    assert.deepEqual(
      maxRes.items.map((x) => x.tokenId),
      [1],
    );
  });

  it('5. GET /api/nfts tìm kiếm q theo tên, lot, số, hex ví và ký tự đặc biệt regex', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const byName = await (await fetch(`${baseUrl}/api/nfts?q=${encodeURIComponent('vịnh')}`)).json();
    assert.deepEqual(byName.items.map((x) => x.tokenId), [0]);

    const byLot = await (await fetch(`${baseUrl}/api/nfts?q=${encodeURIComponent('lot 2')}`)).json();
    assert.deepEqual(byLot.items.map((x) => x.tokenId), [1]);

    const byNum = await (await fetch(`${baseUrl}/api/nfts?status=all&q=3`)).json();
    assert.deepEqual(byNum.items.map((x) => x.tokenId), [2, 3]);

    const byHex = await (await fetch(`${baseUrl}/api/nfts?status=all&q=bbbb1234`)).json();
    assert.deepEqual(byHex.items.map((x) => x.tokenId), [2]);

    const regexRes = await fetch(`${baseUrl}/api/nfts?status=all&q=${encodeURIComponent('(.*')}`);
    assert.equal(regexRes.status, 200);
    const regexBody = await regexRes.json();
    assert.equal(regexBody.total, 0);
    assert.deepEqual(regexBody.items, []);
  });

  it('6. GET /api/nfts phân trang status=all&limit=2&page=2 đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const body = await (await fetch(`${baseUrl}/api/nfts?status=all&limit=2&page=2`)).json();
    assert.equal(body.total, 5);
    assert.equal(body.page, 2);
    assert.equal(body.limit, 2);
    assert.deepEqual(
      body.items.map((x) => x.tokenId),
      [2, 3],
    );
  });

  it('7. Kiểm tra tham số sai trả 400 VALIDATION_ERROR kèm details[0].field', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const cases = [
      ['limit=0', 'limit'],
      ['limit=abc', 'limit'],
      ['page=-1', 'page'],
      ['foo=1', 'foo'],
      ['owner[$ne]=x', 'owner[$ne]'],
      ['page=1&page=2', 'page'],
      ['owner=0x123', 'owner'],
      ['sort=hack', 'sort'],
    ];

    for (const [qs, expectedField] of cases) {
      const res = await fetch(`${baseUrl}/api/nfts?${qs}`);
      assert.equal(res.status, 400, `Query "${qs}" phải trả 400`);
      const body = await res.json();
      assert.equal(body.error.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(body.error.details) && body.error.details.length >= 1);
      assert.equal(body.error.details[0].field, expectedField);
    }
  });

  it('8. GET /api/nfts/:tokenId trả 200, 404 NFT_NOT_FOUND, và 400 khi sai định dạng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const ok = await fetch(`${baseUrl}/api/nfts/0`);
    assert.equal(ok.status, 200);
    const item = await ok.json();
    assert.equal(item.tokenId, 0);
    assert.equal(item.lot, 'Lot 001');
    assert.equal(item.owner, A);

    const missing = await fetch(`${baseUrl}/api/nfts/77`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NFT_NOT_FOUND');

    const otherContract = await fetch(`${baseUrl}/api/nfts/99`);
    assert.equal(otherContract.status, 404);
    assert.equal((await otherContract.json()).error.code, 'NFT_NOT_FOUND');

    for (const badId of ['abc', '-1']) {
      const bad = await fetch(`${baseUrl}/api/nfts/${badId}`);
      assert.equal(bad.status, 400);
      assert.equal((await bad.json()).error.code, 'VALIDATION_ERROR');
    }
  });

  it('9. GET /api/nfts/3/history trả mới nhất trước và loại transfer thuộc giao dịch bán', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/nfts/3/history`);
    assert.equal(res.status, 200);
    const history = await res.json();

    assert.deepEqual(
      history.map((e) => e.type),
      ['sale', 'cancel', 'mint'],
    );
    assert.equal(history[0].priceWei, '3000000000000000');
    assert.equal(history[0].from, A);
    assert.equal(history[0].to, C);
    assert.equal(history[0].block, 250);
    assert.ok(!history.some((e) => e.type === 'transfer'));
  });

  it('10. GET /api/owners/:address/nfts chấp nhận địa chỉ viết hoa và từ chối địa chỉ sai', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const upperA = `0x${A.slice(2).toUpperCase()}`;
    const res = await fetch(`${baseUrl}/api/owners/${upperA}/nfts`);
    assert.equal(res.status, 200);
    const items = await res.json();
    assert.deepEqual(
      items.map((x) => x.tokenId),
      [0, 1, 4],
    );

    const bad = await fetch(`${baseUrl}/api/owners/0xabc/nfts`);
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, 'VALIDATION_ERROR');
  });

  it('11. GET /api/activity lọc theo type, address, beforeBlock, limit đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const transfers = await (await fetch(`${baseUrl}/api/activity?type=transfer`)).json();
    assert.equal(transfers.length, 1);
    assert.equal(transfers[0].tokenId, 2);
    assert.equal(transfers[0].from, A);
    assert.equal(transfers[0].to, B);

    const sales = await (await fetch(`${baseUrl}/api/activity?type=sale`)).json();
    assert.equal(sales.length, 1);
    assert.equal(sales[0].tokenId, 3);

    const byB = await (await fetch(`${baseUrl}/api/activity?address=${B}`)).json();
    assert.ok(byB.length >= 1);
    assert.ok(byB.some((e) => e.to === B || e.from === B));

    const before = await (await fetch(`${baseUrl}/api/activity?beforeBlock=240`)).json();
    assert.ok(before.every((e) => e.block < 240));
    assert.ok(!before.some((e) => e.block >= 240));

    const limited = await (await fetch(`${baseUrl}/api/activity?limit=1`)).json();
    assert.equal(limited.length, 1);
  });

  it('12. GET /api/stats trả đúng thống kê tổng hợp', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/stats`);
    assert.equal(res.status, 200);
    const stats = await res.json();

    assert.equal(stats.activeListings, 2);
    assert.equal(stats.staleListings, 1);
    assert.equal(stats.floorWei, '500000000000000');
    assert.equal(stats.volumeWei, '3000000000000000');
    assert.equal(stats.salesCount, 1);
    assert.equal(stats.totalMinted, 5);
    assert.equal(stats.feeBps, 1000);
    assert.equal(stats.accumulatedFeesWei, '300000000000000');
    assert.equal(stats.paused, false);
    assert.equal(stats.owner, A);
    assert.equal(stats.syncedToBlock, 300);
  });

  it('13. GET /api/market-events trả FeeUpdated với newFeeBps dạng số', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/market-events`);
    assert.equal(res.status, 200);
    const events = await res.json();

    assert.equal(events.length, 1);
    assert.equal(events[0].name, 'FeeUpdated');
    assert.strictEqual(events[0].newFeeBps, 1000);
    assert.equal(events[0].blockNumber, 270);
  });

  it('14. Endpoint không có tham số vẫn từ chối tham số lạ với 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);
    const res = await fetch(`${baseUrl}/api/stats?x=1`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.details[0].field, 'x');
  });
});
