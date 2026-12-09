'use strict';

// Vòng đồng bộ: đọc event từ block đã xử lý cuối cùng tới block mới nhất (trừ vài block
// xác nhận), theo từng lô. Mỗi lô: ghi hết event và trạng thái trước, rồi MỚI lưu
// lastBlock. Dừng giữa chừng thì lần sau quét lại cả lô; nhờ điều kiện vị trí trong
// apply.js, quét lại không làm sai dữ liệu.

const { Contract } = require('ethers');
const { MARKETPLACE_ABI } = require('../chain/abi');
const { COLLECTIONS } = require('../db');
const { decodeLog } = require('./decode');
const { createApplier } = require('./apply');
const { backfillCategories } = require('./categories');

// Đọc 4 giá trị của sàn mà event không cho biết trực tiếp (phí tích lũy phụ thuộc feeBps
// tại thời điểm bán). Gọi 1 lần mỗi vòng có event mới, không phải mỗi request API.
async function readMarketState(provider, marketAddress) {
  const market = new Contract(marketAddress, MARKETPLACE_ABI, provider);
  const [feeBps, accumulatedFees, paused, owner] = await Promise.all([
    market.feeBps(),
    market.accumulatedFees(),
    market.paused(),
    market.owner(),
  ]);
  return {
    feeBps: Number(feeBps),
    accumulatedFeesWei: accumulatedFees.toString(),
    paused: Boolean(paused),
    owner: owner.toLowerCase(),
  };
}

function createIndexer({
  db,
  provider,
  config,
  logger = console,
  chunkSize = 9000,
  confirmations = 2,
  readChainState = readMarketState,
  onCommit = null,
}) {
  const applier = createApplier(db);
  const scope = `${config.chainId}:${config.myNftAddress}:${config.marketAddress}:${config.startBlock}`;
  const syncState = db.collection(COLLECTIONS.syncState);
  const chainState = db.collection(COLLECTIONS.chainState);

  function signalCommit() {
    if (!onCommit) return;
    Promise.resolve()
      .then(onCommit)
      .catch((err) => logger.error('[indexer] onCommit lỗi: ' + err.message));
  }

  const status = {
    running: false,
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    lastSyncedBlock: null,
    headBlock: null,
  };

  let currentChunk = chunkSize;
  let timer = null;
  let stopped = true;
  let didBackfillCategories = false;

  // Xóa toàn bộ dữ liệu chuỗi để quét lại từ đầu (đổi contract/mạng, hoặc chuỗi bị thay đổi).
  async function resetChainData(reason) {
    if (reason) logger.warn(`[indexer] Xóa dữ liệu chuỗi và quét lại từ block ${config.startBlock}: ${reason}`);
    await Promise.all(
      [COLLECTIONS.events, COLLECTIONS.nfts, COLLECTIONS.listings, COLLECTIONS.chainState]
        .map((name) => db.collection(name).deleteMany({})),
    );
    await syncState.replaceOne(
      { _id: 'main' },
      { chainId: config.chainId, scope, lastBlock: null, lastBlockHash: null, updatedAt: new Date() },
      { upsert: true },
    );
  }

  // getLogs cho 2 contract trong [from, to]. RPC lỗi (khoảng quá rộng, giới hạn tốc độ)
  // thì chia đôi khoảng và thử lại; thành công thì nới lại dần tới chunkSize.
  async function fetchLogs(from, to) {
    let end = to;
    for (;;) {
      try {
        const logs = await provider.getLogs({
          address: [config.myNftAddress, config.marketAddress],
          fromBlock: from,
          toBlock: end,
        });
        currentChunk = Math.min(chunkSize, currentChunk * 2);
        return { logs, end };
      } catch (err) {
        const span = end - from + 1;
        if (span <= 1) throw err;
        currentChunk = Math.max(1, Math.floor(span / 2));
        end = from + currentChunk - 1;
        logger.warn(`[indexer] getLogs lỗi (${err.shortMessage || err.message}); thu nhỏ lô còn ${currentChunk} block`);
      }
    }
  }

  async function blockTimes(numbers) {
    const out = new Map();
    for (const n of numbers) {
      const block = await provider.getBlock(n);
      out.set(n, block ? new Date(Number(block.timestamp) * 1000) : null);
    }
    return out;
  }

  async function syncOnce() {
    if (status.running) return { skipped: true };
    status.running = true;
    status.lastRunAt = new Date();
    try {
      // 1. Đúng mạng chưa? (RPC trỏ nhầm mạng sẽ cho dữ liệu sai hoàn toàn.)
      const rpcChainId = Number(await provider.send('eth_chainId', []));
      if (rpcChainId !== config.chainId) {
        throw new Error(`RPC đang ở chainId ${rpcChainId}, cấu hình yêu cầu ${config.chainId}`);
      }

      // Điền danh mục một lần cho dữ liệu NFT cũ trước khi đồng bộ tiếp
      if (!didBackfillCategories) {
        didBackfillCategories = true;
        try {
          const updated = await backfillCategories(db);
          if (updated > 0) logger.log(`[indexer] Đã điền danh mục cho ${updated} NFT cũ`);
        } catch (err) {
          logger.warn(`[indexer] Điền danh mục NFT cũ thất bại: ${err.message}`);
        }
      }

      // 2. Đổi contract hoặc block bắt đầu thì dữ liệu cũ không còn đúng.
      let state = await syncState.findOne({ _id: 'main' });
      if (!state || state.scope !== scope) {
        // Lần đầu (chưa có state) chỉ khởi tạo, không cần cảnh báo.
        await resetChainData(state ? 'cấu hình contract hoặc START_BLOCK đã đổi' : null);
        state = await syncState.findOne({ _id: 'main' });
      }

      const head = await provider.getBlockNumber();
      status.headBlock = head;
      const target = head - confirmations;

      // 3. Block cuối đã lưu còn nằm trên chuỗi không? Khác hash = chuỗi đã bị viết lại.
      if (state.lastBlockHash) {
        const saved = await provider.getBlock(state.lastBlock);
        if (!saved || String(saved.hash).toLowerCase() !== state.lastBlockHash) {
          await resetChainData(`hash của block ${state.lastBlock} không còn khớp`);
          state = await syncState.findOne({ _id: 'main' });
        }
      }

      const fromBlock = state.lastBlock == null ? config.startBlock : state.lastBlock + 1;
      let from = fromBlock;
      let newEvents = 0;

      // 4. Quét từng lô, áp dụng event theo đúng thứ tự trên chuỗi.
      while (from <= target) {
        const { logs, end } = await fetchLogs(from, Math.min(from + currentChunk - 1, target));
        const events = logs
          .map((log) => decodeLog(log, config))
          .filter(Boolean)
          .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
        const times = await blockTimes([...new Set(events.map((e) => e.blockNumber))]);
        const endBlock = await provider.getBlock(end);
        if (!endBlock) throw new Error(`RPC không trả về block ${end}`);

        for (const ev of events) {
          if (await applier.apply(ev, times.get(ev.blockNumber))) newEvents += 1;
        }
        // Chỉ lưu tiến độ SAU khi cả lô đã ghi xong.
        await syncState.updateOne(
          { _id: 'main' },
          { $set: { lastBlock: end, lastBlockHash: String(endBlock.hash).toLowerCase(), updatedAt: new Date() } },
        );
        signalCommit();

        status.lastSyncedBlock = end;
        from = end + 1;
      }

      // 5. Có giao dịch mới (hoặc chưa đọc lần nào) thì đọc lại phí và trạng thái tạm dừng.
      if (newEvents > 0 || (await chainState.countDocuments({ _id: 'market' })) === 0) {
        const values = await readChainState(provider, config.marketAddress);
        await chainState.replaceOne({ _id: 'market' }, { ...values, updatedAt: new Date() }, { upsert: true });
        signalCommit();
      }

      status.lastError = null;
      status.lastSuccessAt = new Date();
      return { fromBlock, toBlock: status.lastSyncedBlock ?? state.lastBlock, head, newEvents };
    } catch (err) {
      status.lastError = err.shortMessage || err.message;
      throw err;
    } finally {
      status.running = false;
    }
  }

  // Chạy định kỳ. Dùng setTimeout sau khi vòng trước xong để hai vòng không chồng nhau.
  function start(intervalMs) {
    stopped = false;
    const tick = async () => {
      try {
        const r = await syncOnce();
        if (r.newEvents) logger.log(`[indexer] +${r.newEvents} event, tới block ${r.toBlock}`);
      } catch (err) {
        logger.error(`[indexer] Lỗi đồng bộ: ${err.shortMessage || err.message}`);
      }
      if (!stopped) timer = setTimeout(tick, intervalMs);
    };
    tick();
  }

  // Dừng vòng định kỳ; chờ vòng đang chạy (nếu có) xong để không đóng kết nối giữa chừng.
  async function stop() {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
    while (status.running) await new Promise((r) => setTimeout(r, 50));
  }

  return { syncOnce, start, stop, getStatus: () => ({ ...status }) };
}

module.exports = { createIndexer, readMarketState };
