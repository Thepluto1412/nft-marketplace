'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { categoryFromMetadata, backfillCategories } = require('../src/indexer/categories');
const { parseMetadata } = require('../src/indexer/metadata');
const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { openTestDb } = require('./helpers/mongo');

const NFT = '0x1111111111111111111111111111111111111111';
const MARKET = '0x3333333333333333333333333333333333333333';
const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const dataUri = (obj) =>
  `data:application/json;base64,${Buffer.from(JSON.stringify(obj), 'utf8').toString('base64')}`;

describe('categoryFromMetadata & parseMetadata', () => {
  it('suy ra đúng danh mục từ metadata', () => {
    assert.equal(
      categoryFromMetadata({ attributes: [{ trait_type: 'Danh mục', value: 'Vật phẩm game' }] }),
      'game',
    );
    assert.equal(
      categoryFromMetadata({ attributes: [{ trait_type: 'Danh mục', value: '  vật phẩm GAME ' }] }),
      'game',
    );
    assert.equal(
      categoryFromMetadata({ attributes: [{ trait_type: 'Danh mục', value: 'game' }] }),
      'game',
    );
    assert.equal(
      categoryFromMetadata({ attributes: [{ trait_type: 'Danh mục', value: 'Lạ' }] }),
      'khac',
    );
    assert.equal(
      categoryFromMetadata({ attributes: [{ trait_type: 'Bộ sưu tập', value: 'Địa hình' }] }),
      'nghe-thuat-sinh',
    );
    assert.equal(categoryFromMetadata(null), 'khac');
  });

  it('parseMetadata trả về category đúng với data URI và ipfs://', () => {
    const uri = dataUri({
      name: 'Kiếm bạc',
      description: 'Vũ khí hiếm',
      attributes: [{ trait_type: 'Danh mục', value: 'Vật phẩm game' }],
    });
    const parsed = parseMetadata(uri);
    assert.equal(parsed.name, 'Kiếm bạc');
    assert.equal(parsed.category, 'game');

    const ipfs = parseMetadata('ipfs://bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku');
    assert.equal(ipfs.name, null);
    assert.equal(ipfs.category, 'khac');
  });
});

describe('API & backfillCategories (MongoDB)', () => {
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
        tokenUri: dataUri({
          name: 'Kiếm lửa',
          attributes: [{ trait_type: 'Danh mục', value: 'Vật phẩm game' }],
        }),
        name: 'Kiếm lửa',
        description: null,
        category: 'game',
        mintedBlock: 100,
      },
      {
        nft: NFT,
        tokenId: 1,
        owner: A,
        tokenUri: dataUri({
          name: 'Vé VIP',
          attributes: [{ trait_type: 'Danh mục', value: 'Vé sự kiện, thẻ thành viên' }],
        }),
        name: 'Vé VIP',
        description: null,
        category: 've-su-kien',
        mintedBlock: 101,
      },
      {
        nft: NFT,
        tokenId: 2,
        owner: A,
        tokenUri: dataUri({ name: 'Không rõ' }),
        name: 'Không rõ',
        description: null,
        category: 'khac',
        mintedBlock: 102,
      },
      {
        nft: NFT,
        tokenId: 3,
        owner: A,
        tokenUri: 'ipfs://bafybeih/meta.json',
        name: null,
        description: null,
        // Cố tình thiếu trường category để kiểm tra ?category=khac và backfillCategories
        mintedBlock: 103,
      },
      {
        nft: NFT,
        tokenId: 4,
        owner: A,
        tokenUri: dataUri({
          name: 'Vịnh Hạ Long',
          attributes: [{ trait_type: 'Bộ sưu tập', value: 'Địa hình' }],
        }),
        name: 'Vịnh Hạ Long',
        description: null,
        // Cố tình thiếu trường category để kiểm tra backfillCategories
        mintedBlock: 104,
      },
    ]);

    const app = createApp({
      db,
      config: { chainId: 11155111, trustProxy: false, myNftAddress: NFT, marketAddress: MARKET },
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (t && !t.unavailable) await t.drop();
  });

  it('GET /api/nfts?category= lọc đúng và từ chối giá trị sai với 400', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const gameRes = await fetch(`${baseUrl}/api/nfts?status=all&category=game`);
    assert.equal(gameRes.status, 200);
    const gameBody = await gameRes.json();
    assert.deepEqual(
      gameBody.items.map((x) => x.tokenId),
      [0],
    );
    assert.equal(gameBody.items[0].category, 'game');

    const khacRes = await fetch(`${baseUrl}/api/nfts?status=all&category=khac`);
    assert.equal(khacRes.status, 200);
    const khacBody = await khacRes.json();
    assert.deepEqual(
      khacBody.items.map((x) => x.tokenId),
      [2, 3, 4],
    );

    const badRes = await fetch(`${baseUrl}/api/nfts?category=xyz`);
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.error.code, 'VALIDATION_ERROR');
  });

  it('backfillCategories điền đúng danh mục cho bản ghi cũ', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const updated = await backfillCategories(t.db);
    assert.equal(updated, 2);

    const doc3 = await t.db.collection(COLLECTIONS.nfts).findOne({ tokenId: 3 });
    const doc4 = await t.db.collection(COLLECTIONS.nfts).findOne({ tokenId: 4 });
    assert.equal(doc3.category, 'khac');
    assert.equal(doc4.category, 'nghe-thuat-sinh');
  });
});
