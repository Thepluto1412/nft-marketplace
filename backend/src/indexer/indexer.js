'use strict';

// Vòng đồng bộ: đọc event từ block đã xử lý cuối cùng tới block mới nhất (trừ vài block
// xác nhận), theo từng lô; mỗi lô ghi trong MỘT transaction cùng với sync_state, nên
// dừng giữa chừng thì lần sau chạy tiếp đúng chỗ, không mất và không trùng dữ liệu.

const { Contract } = require('ethers');
const { MARKETPLACE_ABI } = require('../chain/abi');
const { transaction } = require('../db');
const { decodeLog } = require('./decode');
const { createApplier } = require('./apply');

// Đọc 3 giá trị của sàn mà event không cho biết trực tiếp (phí tích lũy phụ thuộc feeBps
// tại thời điểm bán). Gọi 1 lần mỗi vòng có event mới, không phải mỗi request API.
async function readMarketState(provider, marketAddress) {
  const market = new Contract(marketAddress, MARKETPLACE_ABI, provider);
  const [feeBps, accumulatedFees, paused] = await Promise.all([
    market.feeBps(),
    market.accumulatedFees(),
    market.paused(),
  ]);
  return {
    fee_bps: feeBps.toString(),
    accumulated_fees_wei: accumulatedFees.toString(),
    paused: String(paused),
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
}) {
  const applier = createApplier(db);
  const scope = `${config.chainId}:${config.myNftAddress}:${config.marketAddress}:${config.startBlock}`;

  const stmt = {
    getState: db.prepare('SELECT chain_id, last_block, last_block_hash FROM sync_state WHERE id = 1'),
    setState: db.prepare(`
      INSERT INTO sync_state (id, chain_id, last_block, last_block_hash, updated_at)
      VALUES (1, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        chain_id = excluded.chain_id, last_block = excluded.last_block,
        last_block_hash = excluded.last_block_hash, updated_at = excluded.updated_at`),
    getScope: db.prepare("SELECT value FROM settings WHERE key = 'indexer_scope'"),
    setScope: db.prepare(`INSERT INTO settings (key, value) VALUES ('indexer_scope', ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`),
    setChainState: db.prepare(`INSERT INTO chain_state (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`),
    countChainState: db.prepare('SELECT COUNT(*) AS n FROM chain_state'),
  };

  const status = {
    running: false,
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    lastSyncedBlock: stmt.getState.get()?.last_block ?? null,
    headBlock: null,
  };

  let currentChunk = chunkSize;
  let timer = null;
  let stopped = true;

  // Xóa toàn bộ dữ liệu chuỗi để quét lại từ đầu (đổi contract/mạng, hoặc chuỗi bị thay đổi).
  function resetChainData(reason) {
    logger.warn(`[indexer] Xóa dữ liệu chuỗi và quét lại từ block ${config.startBlock}: ${reason}`);
    transaction(db, () => {
      db.exec('DELETE FROM events; DELETE FROM nfts; DELETE FROM listings; DELETE FROM chain_state; DELETE FROM sync_state;');
      stmt.setScope.run(scope);
    });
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
      out.set(n, block ? new Date(Number(block.timestamp) * 1000).toISOString() : null);
    }
    return out;
  }

  async function syncOnce() {
    if (status.running) return { skipped: true };
    status.running = true;
    status.lastRunAt = new Date().toISOString();
    try {
      // 1. Đúng mạng chưa? (RPC trỏ nhầm mạng sẽ cho dữ liệu sai hoàn toàn.)
      const rpcChainId = Number(await provider.send('eth_chainId', []));
      if (rpcChainId !== config.chainId) {
        throw new Error(`RPC đang ở chainId ${rpcChainId}, cấu hình yêu cầu ${config.chainId}`);
      }

      // 2. Đổi contract hoặc block bắt đầu thì dữ liệu cũ không còn đúng.
      const savedScope = stmt.getScope.get()?.value;
      if (savedScope !== scope) {
        if (savedScope) resetChainData('cấu hình contract hoặc START_BLOCK đã đổi');
        else stmt.setScope.run(scope);
      }

      const head = await provider.getBlockNumber();
      status.headBlock = head;
      const target = head - confirmations;

      // 3. Block cuối đã lưu còn nằm trên chuỗi không? Khác hash = chuỗi đã bị viết lại.
      let state = stmt.getState.get();
      if (state?.last_block_hash) {
        const saved = await provider.getBlock(state.last_block);
        if (!saved || String(saved.hash).toLowerCase() !== state.last_block_hash) {
          resetChainData(`hash của block ${state.last_block} không còn khớp`);
          state = undefined;
        }
      }

      const fromBlock = state ? state.last_block + 1 : config.startBlock;
      let from = fromBlock;
      let newEvents = 0;

      // 4. Quét từng lô.
      while (from <= target) {
        const { logs, end } = await fetchLogs(from, Math.min(from + currentChunk - 1, target));
        const events = logs
          .map((log) => decodeLog(log, config))
          .filter(Boolean)
          .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
        const times = await blockTimes([...new Set(events.map((e) => e.blockNumber))]);
        const endBlock = await provider.getBlock(end);
        if (!endBlock) throw new Error(`RPC không trả về block ${end}`);

        transaction(db, () => {
          for (const ev of events) {
            if (applier.apply(ev, times.get(ev.blockNumber))) newEvents += 1;
          }
          stmt.setState.run(config.chainId, end, String(endBlock.hash).toLowerCase(), new Date().toISOString());
        });

        status.lastSyncedBlock = end;
        from = end + 1;
      }

      // 5. Có giao dịch mới (hoặc chưa đọc lần nào) thì đọc lại phí và trạng thái tạm dừng.
      if (newEvents > 0 || stmt.countChainState.get().n === 0) {
        const values = await readChainState(provider, config.marketAddress);
        const now = new Date().toISOString();
        transaction(db, () => {
          for (const [key, value] of Object.entries(values)) stmt.setChainState.run(key, value, now);
        });
      }

      status.lastError = null;
      status.lastSuccessAt = new Date().toISOString();
      return { fromBlock, toBlock: status.lastSyncedBlock, head, newEvents };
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

  function stop() {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  return { syncOnce, start, stop, getStatus: () => ({ ...status }) };
}

module.exports = { createIndexer, readMarketState };
