'use strict';

// Kiểm thử indexer bằng một "chuỗi giả" trong bộ nhớ: log được mã hóa bằng đúng ABI của
// contract, nên phần giải mã chạy như với RPC thật, nhưng không cần mạng.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { openDb } = require('../src/db');
const { createIndexer } = require('../src/indexer/indexer');
const { nftIface, marketIface } = require('../src/indexer/decode');

const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const ZERO = '0x0000000000000000000000000000000000000000';
const A = '0x00000000000000000000000000000000000000a1';
const B = '0x00000000000000000000000000000000000000b2';
const C = '0x00000000000000000000000000000000000000c3';
const D = '0x00000000000000000000000000000000000000d4';
const OTHER = '0x00000000000000000000000000000000000000ff';

const config = { chainId: 11155111, myNftAddress: NFT, marketAddress: MARKET, startBlock: 100 };
const silent = { log() {}, warn() {}, error() {} };

const dataUri = (obj) => `data:application/json;base64,${Buffer.from(JSON.stringify(obj)).toString('base64')}`;
const hex = (n, len = 64) => `0x${n.toString(16).padStart(len, '0')}`;

// Chuỗi giả: danh sách log + block hiện tại + hash từng block (đổi được để giả lập reorg).
function makeChain() {
  const logs = [];
  const hashOverride = new Map();
  let txCounter = 0;
  const chain = {
    head: 110,
    getLogsCalls: [],
    maxSpan: Infinity, // RPC giả từ chối khoảng block rộng hơn giá trị này
    emit(iface, address, name, values, blockNumber) {
      const enc = iface.encodeEventLog(name, values);
      txCounter += 1;
      const index = logs.filter((l) => l.blockNumber === blockNumber).length;
      logs.push({ address, topics: enc.topics, data: enc.data, blockNumber, index, transactionHash: hex(txCounter) });
    },
    // Nhiều log trong cùng một giao dịch (ví dụ mua: Transfer rồi ItemSold).
    emitTx(blockNumber, parts) {
      txCounter += 1;
      const tx = hex(txCounter);
      for (const [iface, address, name, values] of parts) {
        const enc = iface.encodeEventLog(name, values);
        const index = logs.filter((l) => l.blockNumber === blockNumber).length;
        logs.push({ address, topics: enc.topics, data: enc.data, blockNumber, index, transactionHash: tx });
      }
    },
    setHash(n, h) { hashOverride.set(n, h); },
    provider: {
      async send(method) {
        if (method === 'eth_chainId') return '0xaa36a7';
        throw new Error(`không hỗ trợ ${method}`);
      },
      async getBlockNumber() { return chain.head; },
      async getBlock(n) {
        if (n > chain.head) return null;
        return { number: n, hash: hashOverride.get(n) ?? hex(n + 0xabc000), timestamp: 1_700_000_000 + n * 12 };
      },
      async getLogs({ address, fromBlock, toBlock }) {
        chain.getLogsCalls.push([fromBlock, toBlock]);
        if (toBlock - fromBlock + 1 > chain.maxSpan) throw new Error('query returned more than 10000 results');
        const wanted = address.map((a) => a.toLowerCase());
        return logs.filter((l) => l.blockNumber >= fromBlock && l.blockNumber <= toBlock && wanted.includes(l.address));
      },
    },
  };
  return chain;
}

const fakeChainState = async () => ({ fee_bps: '1000', accumulated_fees_wei: '123', paused: 'false' });

// Kịch bản gồm các tình huống khó: bán qua sàn, chuyển NFT ngoài sàn (listing cũ),
// chủ mới niêm yết đè, hủy niêm yết, NFT của contract khác, metadata hỏng.
function seedScenario(chain) {
  chain.emitTx(100, [
    [nftIface, NFT, 'Transfer', [ZERO, A, 0]],
    [nftIface, NFT, 'NFTMinted', [A, 0, dataUri({ name: 'Vịnh đá vôi', description: 'Quảng Ninh' })]],
  ]);
  chain.emitTx(100, [
    [nftIface, NFT, 'Transfer', [ZERO, B, 1]],
    [nftIface, NFT, 'NFTMinted', [B, 1, dataUri({ name: 'Ruộng bậc thang' })]],
  ]);
  chain.emitTx(100, [
    [nftIface, NFT, 'Transfer', [ZERO, A, 2]],
    [nftIface, NFT, 'NFTMinted', [A, 2, 'data:application/json;base64,khong-phai-json']],
  ]);
  chain.emit(marketIface, MARKET, 'ItemListed', [A, NFT, 0, 10n ** 15n], 101);
  chain.emit(marketIface, MARKET, 'ItemListed', [B, NFT, 1, 2n * 10n ** 15n], 101);
  chain.emit(marketIface, MARKET, 'ItemListed', [A, NFT, 2, 5n * 10n ** 15n], 101);
  // Mua token 0: NFT chuyển A → C, listing biến mất.
  chain.emitTx(102, [
    [nftIface, NFT, 'Transfer', [A, C, 0]],
    [marketIface, MARKET, 'ItemSold', [C, NFT, 0, A, 10n ** 15n]],
  ]);
  // B chuyển token 1 cho D ngoài sàn: listing của B còn trong contract nhưng đã cũ.
  chain.emit(nftIface, NFT, 'Transfer', [B, D, 1], 103);
  // A hủy niêm yết token 2.
  chain.emit(marketIface, MARKET, 'ListingCancelled', [A, NFT, 2], 104);
  // Log của contract khác: phải bị bỏ qua.
  chain.emit(nftIface, OTHER, 'Transfer', [ZERO, A, 99], 104);
}

describe('indexer', () => {
  let db;
  let chain;
  let indexer;

  beforeEach(() => {
    db = openDb({ dbPath: ':memory:', mode: 'IDS' });
    chain = makeChain();
    seedScenario(chain);
    indexer = createIndexer({ db, provider: chain.provider, config, logger: silent, confirmations: 2, readChainState: fakeChainState });
  });

  const owner = (id) => db.prepare('SELECT owner FROM nfts WHERE token_id = ?').get(id)?.owner;
  const listings = () => db.prepare('SELECT token_id, seller, price_wei, price_gwei FROM listings ORDER BY token_id').all().map((r) => ({ ...r }));
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

  it('đồng bộ đúng chủ sở hữu, metadata và listing', async () => {
    const r = await indexer.syncOnce();
    assert.equal(r.fromBlock, 100);
    assert.equal(r.toBlock, 108); // head 110 trừ 2 block xác nhận
    assert.equal(r.newEvents, 13);

    assert.equal(owner(0), C);
    assert.equal(owner(1), D);
    assert.equal(owner(2), A);
    assert.equal(count('nfts'), 3); // token 99 của contract khác không vào

    const n0 = db.prepare('SELECT name, description, minted_block FROM nfts WHERE token_id = 0').get();
    assert.equal(n0.name, 'Vịnh đá vôi');
    assert.equal(n0.description, 'Quảng Ninh');
    assert.equal(n0.minted_block, 100);
    assert.equal(db.prepare('SELECT name FROM nfts WHERE token_id = 2').get().name, null); // metadata hỏng

    // Chỉ còn listing token 1 của B; nó cũ vì chủ hiện tại là D.
    assert.deepEqual(listings(), [{ token_id: 1, seller: B, price_wei: '2000000000000000', price_gwei: 2_000_000 }]);

    const sold = db.prepare("SELECT from_address, to_address, price_wei, block_time FROM events WHERE event_name = 'ItemSold'").get();
    assert.equal(sold.from_address, A);
    assert.equal(sold.to_address, C);
    assert.equal(sold.price_wei, '1000000000000000');
    assert.equal(sold.block_time, new Date((1_700_000_000 + 102 * 12) * 1000).toISOString());

    assert.equal(db.prepare("SELECT value FROM chain_state WHERE key = 'fee_bps'").get().value, '1000');
  });

  it('chủ mới niêm yết đè listing cũ', async () => {
    chain.emit(marketIface, MARKET, 'ItemListed', [D, NFT, 1, 3n * 10n ** 15n], 105);
    await indexer.syncOnce();
    assert.deepEqual(listings(), [{ token_id: 1, seller: D, price_wei: '3000000000000000', price_gwei: 3_000_000 }]);
  });

  it('chạy lại không trùng dữ liệu, kể cả khi quét lại đoạn đã xử lý', async () => {
    await indexer.syncOnce();
    const before = { events: count('events'), listings: listings(), owner1: owner(1) };

    const again = await indexer.syncOnce();
    assert.equal(again.newEvents, 0);

    // Giả lập mất trạng thái: lùi last_block về trước điểm bắt đầu rồi quét lại toàn bộ.
    db.prepare('UPDATE sync_state SET last_block = 99, last_block_hash = NULL').run();
    const rescan = await indexer.syncOnce();
    assert.equal(rescan.newEvents, 0);
    assert.equal(count('events'), before.events);
    assert.deepEqual(listings(), before.listings);
    assert.equal(owner(1), before.owner1);
  });

  it('chỉ đọc tới block đã đủ xác nhận, block mới sẽ vào ở vòng sau', async () => {
    chain.emit(marketIface, MARKET, 'ItemListed', [D, NFT, 1, 7n * 10n ** 15n], 110);
    await indexer.syncOnce();
    assert.equal(listings()[0].seller, B);

    chain.head = 112;
    const r = await indexer.syncOnce();
    assert.equal(r.fromBlock, 109);
    assert.equal(r.newEvents, 1);
    assert.equal(listings()[0].seller, D);
  });

  it('RPC từ chối khoảng block rộng thì tự chia nhỏ lô', async () => {
    chain.maxSpan = 3;
    const r = await indexer.syncOnce();
    assert.equal(r.toBlock, 108);
    assert.equal(r.newEvents, 13);
    // Mọi lần gọi thành công đều không vượt 3 block, và các lô nối liền nhau.
    const ok = chain.getLogsCalls.filter(([f, t]) => t - f + 1 <= 3);
    assert.equal(ok[0][0], 100);
    assert.equal(ok.at(-1)[1], 108);
  });

  it('hash block cuối không còn khớp (chuỗi bị viết lại) thì quét lại từ đầu', async () => {
    await indexer.syncOnce();
    const before = { events: count('events'), listings: listings() };
    chain.setHash(108, hex(0xdead));
    const r = await indexer.syncOnce();
    assert.equal(r.fromBlock, 100);
    assert.equal(r.newEvents, before.events);
    assert.deepEqual(listings(), before.listings);
  });

  it('RPC sai mạng thì dừng, không ghi gì', async () => {
    chain.provider.send = async () => '0x1';
    await assert.rejects(indexer.syncOnce(), /chainId 1/);
    assert.equal(count('events'), 0);
    assert.match(indexer.getStatus().lastError, /chainId 1/);
  });
});
