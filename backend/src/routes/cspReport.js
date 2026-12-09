'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { createRateLimiter } = require('../security/rateLimit');

const DIRECTIVE_RE = /^[a-z-]{1,40}$/;
const SPECIAL_BLOCKED = new Set([
  'inline',
  'eval',
  'wasm-eval',
  'data',
  'blob',
  'self',
  'trusted-types-policy',
  'trusted-types-sink',
]);
const DEDUP_WINDOW_MS = 10 * 60 * 1000;
const MAX_REPORTS_BATCH = 10;

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function normalizeDirective(raw) {
  if (typeof raw !== 'string') return 'unknown';
  const trimmed = raw.trim();
  return DIRECTIVE_RE.test(trimmed) ? trimmed : 'unknown';
}

function normalizeBlocked(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (SPECIAL_BLOCKED.has(s)) return s;
  try {
    const url = new URL(s);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.origin.slice(0, 200);
    }
  } catch {
    // Giá trị không phải URL hợp lệ -> trả 'other'
  }
  return 'other';
}

function normalizePage(raw) {
  if (typeof raw !== 'string') return '/';
  try {
    const url = new URL(raw);
    return (url.pathname || '/').slice(0, 200);
  } catch {
    return '/';
  }
}

function extractReports(body) {
  if (isPlainObject(body) && isPlainObject(body['csp-report'])) {
    const r = body['csp-report'];
    let rawDirective = r['effective-directive'];
    if (typeof rawDirective !== 'string' || rawDirective.trim() === '') {
      rawDirective =
        typeof r['violated-directive'] === 'string'
          ? r['violated-directive'].trim().split(/\s+/)[0]
          : '';
    }
    return [
      {
        directive: normalizeDirective(rawDirective),
        blocked: normalizeBlocked(r['blocked-uri']),
        page: normalizePage(r['document-uri']),
      },
    ];
  }

  if (Array.isArray(body)) {
    const reports = [];
    for (const el of body) {
      if (isPlainObject(el) && el.type === 'csp-violation' && isPlainObject(el.body)) {
        const b = el.body;
        reports.push({
          directive: normalizeDirective(b.effectiveDirective),
          blocked: normalizeBlocked(b.blockedURL),
          page: normalizePage(b.documentURL),
        });
        if (reports.length >= MAX_REPORTS_BATCH) break;
      }
    }
    return reports;
  }

  return [];
}

/**
 * Router nhận báo cáo vi phạm CSP từ trình duyệt (POST /api/csp-report).
 */
function createCspReportRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const limiter = createRateLimiter('report', { db, overrides: rateLimits, mode });

  const jsonParser = express.json({
    type: ['application/csp-report', 'application/reports+json', 'application/json'],
    limit: '8kb',
  });

  function parseCspBody(req, res, next) {
    jsonParser(req, res, (err) => {
      if (!err) return next();
      if (err.status === 400) {
        return next(new ApiError(400, 'BAD_REQUEST', 'Báo cáo CSP không hợp lệ'));
      }
      return next(err);
    });
  }

  router.post('/', limiter, parseCspBody, async (req, res) => {
    const reports = extractReports(req.body);
    if (reports.length === 0) {
      throw new ApiError(400, 'BAD_REQUEST', 'Báo cáo CSP không hợp lệ');
    }

    const alerts = db.collection(COLLECTIONS.alerts);
    const since = new Date(Date.now() - DEDUP_WINDOW_MS);

    for (const { directive, blocked, page } of reports) {
      const sid = `CSP-${directive}`;
      const result = await alerts.updateOne(
        {
          type: 'CSP_VIOLATION',
          ip: req.ip,
          sid,
          'evidence.blocked': blocked,
          'evidence.page': page,
          ts: { $gte: since },
        },
        { $inc: { 'evidence.count': 1 } },
      );

      if (result.matchedCount === 0) {
        await alerts.insertOne({
          ts: new Date(),
          ip: req.ip,
          type: 'CSP_VIOLATION',
          sid,
          message: `Trình duyệt chặn ${blocked} theo ${directive}`,
          evidence: { directive, blocked, page, count: 1 },
          mode,
          action: 'browser-blocked',
        });
      }
    }

    res.status(204).end();
  });

  return router;
}

module.exports = createCspReportRouter;
