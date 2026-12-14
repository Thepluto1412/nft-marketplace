'use strict';

const net = require('node:net');
const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError, validationError } = require('../api/errors');
const { parseQuery, parseJsonBody, intInRange } = require('../api/validate');
const { cleanText, jsonOneOf } = require('../api/fields');
const { attachUser } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');

const MODES = ['IDS', 'IPS'];
const BLOCKED_ACTIONS = ['blocked', 'locked', 'throttled', 'browser-blocked'];
const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

function isoDate(raw) {
  if (!ISO_DATE_PREFIX_RE.test(raw)) {
    throw new Error('phải là ngày giờ ISO hợp lệ');
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new Error('phải là ngày giờ ISO hợp lệ');
  }
  return d;
}

function validIp(raw) {
  if (raw === undefined || raw === null) {
    throw new Error('bắt buộc');
  }
  if (typeof raw !== 'string') {
    throw new Error('phải là chuỗi');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 45 || net.isIP(trimmed) === 0) {
    throw new Error('phải là địa chỉ IP hợp lệ');
  }
  return trimmed;
}

function validBlockMinutes(raw) {
  if (raw === undefined) {
    throw new Error('bắt buộc');
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0 || raw > 10080) {
    throw new Error('phải là số nguyên 0 (vĩnh viễn) hoặc từ 1 đến 10080');
  }
  return raw;
}

function formatAlert(doc) {
  return {
    id: doc._id?.toHexString ? doc._id.toHexString() : String(doc._id),
    ts: doc.ts instanceof Date ? doc.ts.toISOString() : new Date(doc.ts).toISOString(),
    ip: doc.ip ?? null,
    type: doc.type,
    sid: doc.sid,
    message: doc.message,
    action: doc.action,
    mode: doc.mode,
    evidence: doc.evidence ?? {},
  };
}

function formatBlockedItem(entry) {
  return {
    ip: entry.ip,
    reason: entry.reason,
    source: entry.source,
    createdAt:
      entry.createdAt instanceof Date ? entry.createdAt.toISOString() : String(entry.createdAt),
    expiresAt:
      entry.expiresAt instanceof Date
        ? entry.expiresAt.toISOString()
        : entry.expiresAt ?? null,
    createdBy: entry.createdBy ?? null,
  };
}

/**
 * Router giám sát và điều khiển bảo mật dành cho quản trị viên, gắn tại /api/admin/security.
 */
function createAdminSecurityRouter({ db, modeStore, blockStore, audit = null, notifier = null }) {
  const router = express.Router();
  router.use(attachUser({ db }), requireAdmin({ db }));

  router.get('/alerts', async (req, res) => {
    const q = parseQuery(req.query, {
      since: isoDate,
      page: intInRange(1, 10000),
      limit: intInRange(1, 200),
    });
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const skip = (page - 1) * limit;
    const filter = q.since ? { ts: { $gte: q.since } } : {};

    const col = db.collection(COLLECTIONS.alerts);
    const [docs, total] = await Promise.all([
      col.find(filter).sort({ ts: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);

    const items = docs.map(formatAlert);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    res.json({
      items,
      alerts: items,
      page,
      limit,
      total,
      totalPages,
      serverTime: new Date().toISOString(),
    });
  });

  router.get('/summary', async (req, res) => {
    parseQuery(req.query, {});
    const nowDate = new Date();
    const since = new Date(nowDate.getTime() - 24 * 3600_000);
    const matchWindow = { ts: { $gte: since } };
    const alertsCol = db.collection(COLLECTIONS.alerts);

    const [total, blocked, byTypeDocs, topIpDocs, blockedIps] = await Promise.all([
      alertsCol.countDocuments(matchWindow),
      alertsCol.countDocuments({ ...matchWindow, action: { $in: BLOCKED_ACTIONS } }),
      alertsCol
        .aggregate([
          { $match: matchWindow },
          { $group: { _id: '$type', count: { $sum: 1 } } },
        ])
        .toArray(),
      alertsCol
        .aggregate([
          { $match: { ...matchWindow, ip: { $nin: [null, ''] } } },
          { $group: { _id: '$ip', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 5 },
        ])
        .toArray(),
      db.collection(COLLECTIONS.blockedIps).countDocuments({
        $or: [
          { expiresAt: { $exists: false } },
          { expiresAt: null },
          { expiresAt: { $gt: nowDate } },
        ],
      }),
    ]);

    const byType = {};
    for (const d of byTypeDocs) {
      if (d._id) {
        byType[d._id] = d.count;
      }
    }

    const topIps = topIpDocs.map((d) => ({ ip: d._id, count: d.count }));

    res.json({
      mode: modeStore.get(),
      since: since.toISOString(),
      total,
      blocked,
      byType,
      topIps,
      blockedIps,
    });
  });

  router.get('/blocked-ips', async (req, res) => {
    parseQuery(req.query, {});
    const entries = await blockStore.list();
    res.json({ items: entries.map(formatBlockedItem) });
  });

  router.post('/blocked-ips', async (req, res) => {
    const body = parseJsonBody(req.body, {
      ip: validIp,
      minutes: validBlockMinutes,
      reason: cleanText({ min: 1, max: 200, optional: true }),
    });
    const reason = body.reason ?? 'Quản trị viên chặn thủ công';

    const entry = await blockStore.block({
      ip: body.ip,
      minutes: body.minutes,
      reason,
      source: 'manual',
      by: req.user.address,
    });

    const msg =
      body.minutes === 0
        ? `Chặn IP ${body.ip} vĩnh viễn`
        : `Chặn IP ${body.ip} trong ${body.minutes} phút`;
    audit?.log(req, 'security.block', msg, {
      ip: body.ip,
      minutes: body.minutes,
      reason,
    });

    res.status(201).json({ item: formatBlockedItem(entry) });
  });

  router.delete('/blocked-ips/:ip', async (req, res) => {
    const rawIp = req.params.ip;
    if (typeof rawIp !== 'string' || rawIp.length > 45 || net.isIP(rawIp) === 0) {
      throw validationError([{ field: 'ip', message: 'phải là địa chỉ IP hợp lệ' }]);
    }

    const removed = await blockStore.unblock(rawIp);
    if (!removed) {
      throw new ApiError(404, 'IP_NOT_BLOCKED', 'IP này không bị chặn');
    }

    audit?.log(req, 'security.unblock', `Bỏ chặn IP ${rawIp}`, { ip: rawIp });
    res.status(200).json({ ok: true });
  });

  router.post('/mode', async (req, res) => {
    const body = parseJsonBody(req.body, {
      mode: jsonOneOf(MODES),
    });

    const prevMode = modeStore.get();
    const nextMode = await modeStore.set(body.mode);
    audit?.log(req, 'security.mode', `Đổi chế độ bảo vệ ${prevMode} → ${nextMode}`, {
      from: prevMode,
      to: nextMode,
    });

    res.json({ mode: nextMode });
  });

  router.get('/telegram', async (req, res) => {
    parseQuery(req.query, {});
    res.json({
      configured: Boolean(notifier?.configured),
      chatIdSet: Boolean(notifier?.chatIdSet),
      types: Array.isArray(notifier?.alertTypes) ? notifier.alertTypes : [],
    });
  });

  router.post('/telegram/test', async (req, res) => {
    if (!notifier?.enabled) {
      res.status(200).json({ ok: false });
      return;
    }
    const result = await notifier.sendTest();
    audit?.log(req, 'security.telegram_test', 'Gửi tin thử kết nối Telegram', {
      ok: Boolean(result?.ok),
    });
    res.status(200).json({ ok: Boolean(result?.ok) });
  });

  router.get('/telegram/chats', async (req, res) => {
    parseQuery(req.query, {});
    if (!notifier?.configured) {
      throw new ApiError(
        400,
        'TELEGRAM_NOT_CONFIGURED',
        'Chưa cấu hình TELEGRAM_BOT_TOKEN trên máy chủ.',
      );
    }
    let items;
    try {
      items = await notifier.findChats();
    } catch (err) {
      const reasons = {
        TELEGRAM_UNAUTHORIZED:
          'Telegram không nhận token bot (sai hoặc đã bị thu hồi). Kiểm tra lại TELEGRAM_BOT_TOKEN trên máy chủ.',
        TELEGRAM_CONFLICT:
          'Bot đang dùng webhook nên không đọc được tin nhắn mới. Tắt webhook của bot rồi thử lại.',
      };
      const code = reasons[err?.code] ? err.code : 'TELEGRAM_UNAVAILABLE';
      throw new ApiError(502, code, reasons[code] ?? 'Không kết nối được Telegram. Hãy thử lại sau.');
    }
    audit?.log(req, 'security.telegram_chats', 'Tra cứu danh sách chat ID của bot Telegram', {
      count: items.length,
    });
    res.status(200).json({ items });
  });

  return router;
}

module.exports = createAdminSecurityRouter;
