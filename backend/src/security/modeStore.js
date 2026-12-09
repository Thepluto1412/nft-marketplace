'use strict';

const { COLLECTIONS } = require('../db');

const VALID_MODES = new Set(['IDS', 'IPS']);

/**
 * Lưu trữ chế độ IDS/IPS trong bộ nhớ, đồng bộ định kỳ theo TTL với bảng settings.
 */
function createModeStore({ db, fallback = 'IDS', ttlMs = 5000, now = Date.now }) {
  let currentMode = VALID_MODES.has(fallback) ? fallback : 'IDS';
  let lastFetchedAt = 0;
  let inflight = null;

  async function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const doc = await db.collection(COLLECTIONS.settings).findOne({ _id: 'mode' });
        if (doc && VALID_MODES.has(doc.value)) {
          currentMode = doc.value;
        }
        lastFetchedAt = now();
        return currentMode;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  function get() {
    if (now() - lastFetchedAt > ttlMs && !inflight) {
      refresh().catch(() => {});
    }
    return currentMode;
  }

  async function set(mode) {
    if (!VALID_MODES.has(mode)) {
      throw new Error(`Chế độ bảo vệ không hợp lệ: ${mode}`);
    }
    await db.collection(COLLECTIONS.settings).updateOne(
      { _id: 'mode' },
      { $set: { value: mode, updatedAt: new Date(now()) } },
      { upsert: true },
    );
    currentMode = mode;
    lastFetchedAt = now();
    return currentMode;
  }

  // Đọc giá trị từ CSDL ngay khi khởi tạo (chạy nền, không chặn)
  refresh().catch(() => {});

  return { get, refresh, set };
}

module.exports = { createModeStore };
