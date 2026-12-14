'use strict';

const { COLLECTIONS } = require('../db');

const WINDOW_MS = 60_000;
const MAX_MAP_KEYS = 5000;
const CTRL_RE = /[\u0000-\u001f\u007f]/g;

function cleanString(val, maxLen) {
  const s = String(val).replace(CTRL_RE, '');
  return maxLen !== undefined ? s.slice(0, maxLen) : s;
}

function sanitizeEvidence(evidence) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return {};
  }
  const out = {};
  for (const [k, v] of Object.entries(evidence)) {
    const key = cleanString(k, 80);
    if (v === null || typeof v === 'boolean') {
      out[key] = v;
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) {
        out[key] = v;
      }
    } else if (typeof v === 'string') {
      out[key] = cleanString(v, 200);
    }
  }
  return out;
}

/**
 * Tạo bộ ghi cảnh báo vào bảng alerts có giới hạn tốc độ theo IP và toàn hệ thống.
 */
function createAlertSink({
  db,
  logger = console,
  perIpPerMin = 30,
  globalPerMin = 300,
  notifier = null,
  now = Date.now,
}) {
  const ipCounts = new Map();
  let globalBucket = -1;
  let globalCount = 0;

  function pruneOldBuckets(currentBucket) {
    for (const [key, entry] of ipCounts.entries()) {
      if (entry.bucket !== currentBucket) {
        ipCounts.delete(key);
      }
    }
    if (ipCounts.size > MAX_MAP_KEYS) {
      ipCounts.clear();
    }
  }

  async function record(alert) {
    try {
      const tsMs = now();
      const bucket = Math.floor(tsMs / WINDOW_MS);

      if (bucket !== globalBucket) {
        globalBucket = bucket;
        globalCount = 0;
      }

      if (globalCount >= globalPerMin) {
        return false;
      }

      const ipKey = alert?.ip ? cleanString(alert.ip, 100) : '';
      const existingIp = ipCounts.get(ipKey);
      const currentIpCount = existingIp && existingIp.bucket === bucket ? existingIp.count : 0;

      if (currentIpCount >= perIpPerMin) {
        return false;
      }

      if (ipCounts.size > MAX_MAP_KEYS) {
        pruneOldBuckets(bucket);
      }

      globalCount += 1;
      ipCounts.set(ipKey, { bucket, count: currentIpCount + 1 });

      const doc = {
        ts: new Date(tsMs),
        ip: alert?.ip == null ? null : cleanString(alert.ip, 100),
        type: cleanString(alert?.type ?? '', 64),
        sid: cleanString(alert?.sid ?? '', 64),
        message: cleanString(alert?.message ?? '', 300),
        evidence: sanitizeEvidence(alert?.evidence),
        action: cleanString(alert?.action ?? '', 32),
        mode: cleanString(alert?.mode ?? '', 16),
      };

      await db.collection(COLLECTIONS.alerts).insertOne(doc);
      if (notifier && typeof notifier.notifyAlert === 'function') {
        Promise.resolve(notifier.notifyAlert(doc)).catch(() => {});
      }
      return true;
    } catch (err) {
      logger.error('[alerts] Lỗi ghi cảnh báo:', err);
      return false;
    }
  }

  return { record };
}

module.exports = { createAlertSink };
