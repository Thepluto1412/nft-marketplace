'use strict';

const SQLI = {
  'SQLI-1': /['"]\s*(or|and)\b\s*['"(]?\s*\w+\s*['"]?\s*(=|<|>|\blike\b)\s*['"]?\s*\w+/i,
  'SQLI-2': /\bunion\b(?:\s|\/\*.*?\*\/)+(?:all\s+|distinct\s+)?select\b/i,
  'SQLI-3': /;\s*(drop|truncate|alter)\s+(table|database|collection)\b|;\s*(delete\s+from|insert\s+into)\b|\b(sleep|benchmark|pg_sleep)\s*\(\s*\d|\bwaitfor\s+delay\s+'/i,
  'SQLI-4': /['"]\s*(?:--|#|\/\*)\s*$/,
  'SQLI-5': /\b(information_schema|sysobjects|sqlite_master|pg_catalog)\b/i,
};

const XSS = {
  'XSS-1': /<\s*\/?\s*script\b/i,
  'XSS-2': /\bjavascript\s*:/i,
  'XSS-3': /<[^>]*\bon[a-z]{3,20}\s*=/i,
  'XSS-4': /<\s*(iframe|object|embed|svg|math|base|meta)\b/i,
  'XSS-5': /\bdocument\s*\.\s*(cookie|domain)\b|\beval\s*\(/i,
};

const TRAVERSAL = {
  'TRAV-1': /(?:\.\.|%2e%2e)(?:[\/\\]|%2f|%5c)/i,
  'TRAV-2': /\/etc\/(passwd|shadow|hosts)\b|\b(boot|win)\.ini\b|c:\\windows\\/i,
};

const NOSQL_VALUE = { 'NOSQL-1': /\{\s*"?\$[a-z]+"?\s*:/i };
const NOSQL_KEY = /(^\$)|(\[\s*\$[a-z]+\s*\])/i;

const PROBE = {
  'PROBE-1': /(^|\/)\.(env|git|svn|hg|htaccess|htpasswd|ssh|aws|DS_Store)(\/|$|\.)/i,
  'PROBE-2': /(^|\/)(wp-admin|wp-login\.php|xmlrpc\.php|phpmyadmin|pma|adminer\.php|server-status|actuator)(\/|$)/i,
};

const SCANNER = /(sqlmap|nikto|nmap|masscan|zgrab|acunetix|nessus|openvas|wpscan|dirbuster|gobuster|feroxbuster|ffuf|nuclei|hydra|havij|w3af)/i;

const RULES = Object.freeze({
  SQLI,
  XSS,
  TRAVERSAL,
  NOSQL_VALUE,
  NOSQL_KEY,
  PROBE,
  SCANNER,
});

const SENSITIVE_KEY_RE = /pass|captcha|signature|secret|token|ticket|nonce|otp|recovery|^code$/i;

const CATEGORY_LABELS = Object.freeze({
  WAF_SQLI: 'SQL Injection',
  WAF_XSS: 'XSS',
  WAF_TRAVERSAL: 'duyệt thư mục (path traversal)',
  WAF_NOSQL: 'NoSQL Injection',
  WAF_PROBE: 'dò file nhạy cảm',
  WAF_SCANNER: 'công cụ quét tự động',
});

const MAX_DEPTH = 6;
const MAX_NODES = 300;
const MAX_HIT_IPS = 10_000;

function matchRuleMap(str, ruleMap, category, location, field) {
  for (const [rule, regex] of Object.entries(ruleMap)) {
    if (regex.test(str)) {
      return {
        category,
        rule,
        location,
        field,
        sample: str.slice(0, 120),
      };
    }
  }
  return null;
}

function inspectValue(raw, location, field) {
  const str = raw.slice(0, 2000);
  return (
    matchRuleMap(str, SQLI, 'WAF_SQLI', location, field) ||
    matchRuleMap(str, XSS, 'WAF_XSS', location, field) ||
    matchRuleMap(str, TRAVERSAL, 'WAF_TRAVERSAL', location, field) ||
    matchRuleMap(str, NOSQL_VALUE, 'WAF_NOSQL', location, field)
  );
}

function inspectBodyNode(node, prefix, depth, state) {
  if (depth > MAX_DEPTH || state.nodes >= MAX_NODES) {
    return null;
  }
  state.nodes += 1;

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      if (state.nodes >= MAX_NODES) break;
      const fieldPath = prefix ? `${prefix}.${i}` : String(i);
      const val = node[i];
      if (typeof val === 'string') {
        state.nodes += 1;
        const hit = inspectValue(val, 'body', fieldPath);
        if (hit) return hit;
      } else if (val !== null && typeof val === 'object' && !Buffer.isBuffer(val)) {
        const hit = inspectBodyNode(val, fieldPath, depth + 1, state);
        if (hit) return hit;
      } else {
        state.nodes += 1;
      }
    }
    return null;
  }

  for (const key of Object.keys(node)) {
    if (state.nodes >= MAX_NODES) break;
    const fieldPath = prefix ? `${prefix}.${key}` : key;

    if (NOSQL_KEY.test(key)) {
      return {
        category: 'WAF_NOSQL',
        rule: 'NOSQL-2',
        location: 'body',
        field: fieldPath,
        sample: key.slice(0, 120),
      };
    }

    if (SENSITIVE_KEY_RE.test(key)) {
      state.nodes += 1;
      continue;
    }

    const val = node[key];
    if (typeof val === 'string') {
      state.nodes += 1;
      const hit = inspectValue(val, 'body', fieldPath);
      if (hit) return hit;
    } else if (val !== null && typeof val === 'object' && !Buffer.isBuffer(val)) {
      const hit = inspectBodyNode(val, fieldPath, depth + 1, state);
      if (hit) return hit;
    } else {
      state.nodes += 1;
    }
  }

  return null;
}

/**
 * Kiểm tra request theo thứ tự ưu tiên: User-Agent, đường dẫn, query, body JSON.
 * Dừng ở luật khớp đầu tiên.
 */
function inspectRequest(req) {
  const rawUa = typeof req.get === 'function' ? req.get('user-agent') : req.headers?.['user-agent'];
  if (typeof rawUa === 'string' && rawUa.length > 0) {
    const ua = rawUa.slice(0, 300);
    if (SCANNER.test(ua)) {
      return {
        category: 'WAF_SCANNER',
        rule: 'SCAN-1',
        location: 'header',
        field: 'user-agent',
        sample: ua.slice(0, 120),
      };
    }
  }

  const rawPath = typeof req.path === 'string' ? req.path : '';
  let decodedPath = rawPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    decodedPath = rawPath;
  }
  const pathVariants = decodedPath !== rawPath ? [rawPath, decodedPath] : [rawPath];

  for (const p of pathVariants) {
    const hit = matchRuleMap(p, PROBE, 'WAF_PROBE', 'path', '');
    if (hit) return hit;
  }
  for (const p of pathVariants) {
    const hit = matchRuleMap(p, TRAVERSAL, 'WAF_TRAVERSAL', 'path', '');
    if (hit) return hit;
  }

  const query = req.query;
  if (query && typeof query === 'object') {
    for (const [key, val] of Object.entries(query)) {
      if (NOSQL_KEY.test(key)) {
        return {
          category: 'WAF_NOSQL',
          rule: 'NOSQL-2',
          location: 'query',
          field: key,
          sample: key.slice(0, 120),
        };
      }
      if (typeof val === 'string') {
        const hit = inspectValue(val, 'query', key);
        if (hit) return hit;
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === 'string') {
            const hit = inspectValue(item, 'query', key);
            if (hit) return hit;
          }
        }
      }
    }
  }

  const reqPath = rawPath || (typeof req.originalUrl === 'string' ? req.originalUrl.split('?')[0] : '');
  const skipBody = req.method === 'POST' && reqPath === '/api/auth/siwe/verify';
  if (!skipBody && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    const hit = inspectBodyNode(req.body, '', 0, { nodes: 0 });
    if (hit) return hit;
  }

  return null;
}

function formatLocation(match) {
  if (match.location === 'query') return `tham số "${match.field}"`;
  if (match.location === 'body') return `trường "${match.field}"`;
  if (match.location === 'path') return 'đường dẫn';
  return 'User-Agent';
}

/**
 * Tạo middleware tường lửa ứng dụng web (WAF) hỗ trợ chế độ IDS (ghi log) và IPS (chặn + tự động chặn IP).
 */
function createWaf({
  modeStore,
  blockStore,
  alerts,
  autoBlockHits = 5,
  autoBlockWindowMs = 10 * 60_000,
  autoBlockMinutes = 10,
  now = Date.now,
}) {
  const hitMap = new Map();

  function recordIpHit(ip, currentMs) {
    const cutoff = currentMs - autoBlockWindowMs;
    const prev = hitMap.get(ip) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    recent.push(currentMs);

    if (!hitMap.has(ip) && hitMap.size >= MAX_HIT_IPS) {
      const oldestKey = hitMap.keys().next().value;
      if (oldestKey !== undefined) {
        hitMap.delete(oldestKey);
      }
    }
    hitMap.set(ip, recent);
    return recent.length;
  }

  return async (req, res, next) => {
    const match = inspectRequest(req);
    if (!match) {
      return next();
    }

    const mode = modeStore.get();
    const action = mode === 'IPS' ? 'blocked' : 'logged';
    const label = CATEGORY_LABELS[match.category];
    const locationText = formatLocation(match);

    await alerts.record({
      ip: req.ip,
      type: match.category,
      sid: `WAF-${match.rule}`,
      message: `Phát hiện ${label} trong ${locationText}`,
      evidence: {
        method: req.method,
        path: String(req.path || '').slice(0, 200),
        location: match.location,
        field: match.field,
        sample: match.sample,
      },
      action,
      mode,
    });

    if (mode === 'IDS') {
      if (match.category === 'WAF_PROBE') {
        return res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Không tìm thấy đường dẫn',
          },
        });
      }
      return next();
    }

    const currentMs = now();
    const ip = req.ip || '';
    const hits = recordIpHit(ip, currentMs);
    if (hits >= autoBlockHits) {
      const windowMinutes = Math.max(1, Math.round(autoBlockWindowMs / 60_000));
      const reason = `Tự động: ${autoBlockHits} yêu cầu tấn công trong ${windowMinutes} phút`;
      await blockStore.block({
        ip,
        minutes: autoBlockMinutes,
        reason,
        source: 'auto',
        by: null,
      });
      await alerts.record({
        ip,
        type: 'IP_BLOCKED',
        sid: 'IPS-autoblock',
        message: `Tự động chặn IP ${ip} trong ${autoBlockMinutes} phút`,
        evidence: { hits, minutes: autoBlockMinutes },
        action: 'blocked',
        mode: 'IPS',
      });
      hitMap.delete(ip);
    }

    return res.status(403).json({
      error: {
        code: 'WAF_BLOCKED',
        message: `Yêu cầu bị tường lửa ứng dụng (WAF) chặn vì chứa mẫu tấn công: ${label}.`,
      },
    });
  };
}

module.exports = { createWaf, inspectRequest, RULES };
