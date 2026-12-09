'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const WORKER_FILE = path.join(__dirname, 'renderWorker.js');

/**
 * Tạo bộ vẽ SVG -> PNG chạy trong worker_threads, giới hạn hàng chờ và thời gian xử lý.
 */
function createOgRenderer({ timeoutMs = 2000, maxQueue = 4 } = {}) {
  let closed = false;
  let worker = null;
  let workerReady = false;
  let activeJob = null;
  const queue = [];
  let nextId = 1;
  let closingPromise = null;

  function settle(job, result) {
    if (job.settled) return;
    job.settled = true;
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }
    job.resolve(result);
  }

  function drainQueueBusy() {
    while (queue.length > 0) {
      const job = queue.shift();
      settle(job, { ok: false, reason: 'busy' });
    }
  }

  function sendActiveJob() {
    if (!worker || !workerReady || !activeJob || activeJob.sent || closed) return;
    const job = activeJob;
    const w = worker;
    job.sent = true;
    // Đồng hồ timeout bắt đầu từ lúc gửi việc cho worker, không tính thời gian khởi tạo wasm.
    job.timer = setTimeout(() => {
      if (worker !== w || activeJob !== job) return;
      activeJob = null;
      worker = null;
      workerReady = false;
      settle(job, { ok: false, reason: 'failed' });
      w.terminate().catch(() => {});
      pump();
    }, timeoutMs);
    w.postMessage({ id: job.id, svg: job.svg });
  }

  function ensureWorker() {
    if (worker || closed) return;
    const w = new Worker(WORKER_FILE);
    w.unref();
    worker = w;
    workerReady = false;

    const handleWorkerFailure = () => {
      if (worker !== w) return;
      worker = null;
      workerReady = false;
      if (activeJob) {
        const job = activeJob;
        activeJob = null;
        settle(job, { ok: false, reason: 'failed' });
      }
      drainQueueBusy();
      w.terminate().catch(() => {});
    };

    w.on('message', (msg) => {
      if (worker !== w || !msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        workerReady = true;
        sendActiveJob();
        return;
      }
      if (msg.type === 'init-error') {
        handleWorkerFailure();
        return;
      }
      if (msg.type === 'done' || msg.type === 'fail') {
        if (!activeJob || activeJob.id !== msg.id) return;
        const job = activeJob;
        activeJob = null;
        if (msg.type === 'done' && msg.png) {
          settle(job, { ok: true, png: Buffer.from(msg.png) });
        } else {
          settle(job, { ok: false, reason: 'failed' });
        }
        pump();
      }
    });

    w.on('error', () => {
      handleWorkerFailure();
    });

    w.on('exit', () => {
      if (worker !== w) return;
      handleWorkerFailure();
    });
  }

  function pump() {
    if (closed) return;
    if (!activeJob && queue.length > 0) {
      activeJob = queue.shift();
    }
    if (!activeJob) return;
    if (!worker) {
      ensureWorker();
      return;
    }
    if (workerReady && !activeJob.sent) {
      sendActiveJob();
    }
  }

  function render(svg, { priority = false } = {}) {
    if (closed) {
      return Promise.resolve({ ok: false, reason: 'busy' });
    }
    if (!priority && queue.length >= maxQueue) {
      return Promise.resolve({ ok: false, reason: 'busy' });
    }

    return new Promise((resolve) => {
      const job = {
        id: nextId++,
        svg,
        resolve,
        timer: null,
        sent: false,
        settled: false,
      };
      if (priority) {
        queue.unshift(job);
      } else {
        queue.push(job);
      }
      pump();
    });
  }

  function close() {
    if (closingPromise) return closingPromise;
    closed = true;
    if (activeJob) {
      const job = activeJob;
      activeJob = null;
      settle(job, { ok: false, reason: 'busy' });
    }
    drainQueueBusy();
    const w = worker;
    worker = null;
    workerReady = false;
    if (!w) {
      closingPromise = Promise.resolve();
      return closingPromise;
    }
    closingPromise = w.terminate().then(
      () => undefined,
      () => undefined,
    );
    return closingPromise;
  }

  return { render, close };
}

module.exports = { createOgRenderer };
