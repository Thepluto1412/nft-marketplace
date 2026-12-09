'use strict';

const { COLLECTIONS } = require('../db');

const MAX_CACHE_KEYS = 10_000;

function toEntry(doc) {
  return {
    ip: doc._id,
    reason: doc.reason,
    source: doc.source,
    createdAt: doc.createdAt,
    expiresAt: doc.expiresAt ?? null,
    createdBy: doc.createdBy ?? null,
  };
}

/**
 * Kho lưu trữ IP bị chặn (bảng blocked_ips) kèm cache ngắn hạn theo IP trong bộ nhớ.
 */
function createBlockStore({ db, cacheMs = 5000, now = Date.now }) {
  const cache = new Map();

  function setCache(ip, value, cachedAt) {
    if (!cache.has(ip) && cache.size >= MAX_CACHE_KEYS) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(ip, { value, cachedAt });
  }

  async function check(ip) {
    if (!ip) return null;
    const currentMs = now();
    const cached = cache.get(ip);

    if (cached && cached.cachedAt + cacheMs > currentMs) {
      if (cached.value && cached.value.until && cached.value.until.getTime() <= currentMs) {
        setCache(ip, null, currentMs);
        return null;
      }
      return cached.value;
    }

    const doc = await db.collection(COLLECTIONS.blockedIps).findOne({ _id: ip });
    if (!doc || (doc.expiresAt && doc.expiresAt.getTime() <= currentMs)) {
      setCache(ip, null, currentMs);
      return null;
    }

    const result = {
      ip: doc._id,
      reason: doc.reason,
      source: doc.source,
      until: doc.expiresAt ?? null,
    };
    setCache(ip, result, currentMs);
    return result;
  }

  async function block({ ip, minutes, reason, source, by = null }) {
    const currentMs = now();
    const createdAt = new Date(currentMs);
    const createdBy = by ?? null;
    const doc = {
      _id: ip,
      reason,
      source,
      createdAt,
      createdBy,
    };

    if (minutes > 0) {
      doc.expiresAt = new Date(currentMs + minutes * 60_000);
    }

    await db.collection(COLLECTIONS.blockedIps).replaceOne({ _id: ip }, doc, { upsert: true });

    const entry = toEntry(doc);
    setCache(
      ip,
      {
        ip: entry.ip,
        reason: entry.reason,
        source: entry.source,
        until: entry.expiresAt,
      },
      currentMs,
    );
    return entry;
  }

  async function unblock(ip) {
    const res = await db.collection(COLLECTIONS.blockedIps).deleteOne({ _id: ip });
    setCache(ip, null, now());
    return res.deletedCount > 0;
  }

  async function list() {
    const currentDate = new Date(now());
    const docs = await db
      .collection(COLLECTIONS.blockedIps)
      .find({
        $or: [
          { expiresAt: { $exists: false } },
          { expiresAt: null },
          { expiresAt: { $gt: currentDate } },
        ],
      })
      .sort({ createdAt: -1, _id: 1 })
      .toArray();

    return docs.map(toEntry);
  }

  return { check, block, unblock, list };
}

module.exports = { createBlockStore };
