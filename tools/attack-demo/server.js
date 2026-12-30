'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { classify, normalizeHeaders } = require('./classify');
const { getScenarioById, listScenarios, resolveExplain } = require('./scenarios');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 7070);
const MAX_REQUESTS_PER_RUN = 45;
const DEFAULT_DELAY_MS = 150;
const RATELIMIT_DELAY_MS = 60;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BODY_BYTES = 64 * 1024;
const DEFAULT_USER_AGENT = 'AtelierAttackDemo/1.0 (do an mon hoc)';
const PUBLIC_DIR = path.join(__dirname, 'public');

const RESPONSE_HEADER_ALLOWLIST = [
  'content-type',
  'retry-after',
  'server',
  'cf-mitigated',
];

// Địa chỉ máy chủ gốc không nằm trong kho mã: lấy từ biến ORIGIN_IP, không có thì đọc deploy/vps.local trên máy này.
const VPS_FILE = path.join(__dirname, '..', '..', 'deploy', 'vps.local');

function readOriginIp() {
  const fromEnv = (process.env.ORIGIN_IP || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const lines = fs.readFileSync(VPS_FILE, 'utf8').split(/\r?\n/).map((line) => line.trim());
    const target = lines.find((line) => line && !line.startsWith('#')) || '';
    return target.split('@').pop();
  } catch {
    return '';
  }
}

function buildLocalTarget() {
  const rawBase = (process.env.ATTACK_LOCAL_BASE || 'http://localhost:5173').replace(/\/+$/, '');
  const origin = new URL(rawBase).origin;
  return {
    id: 'local',
    label: 'Máy local',
    base: rawBase,
    origin,
  };
}

const TARGETS = {
  live: {
    id: 'live',
    label: 'Web thật (atalier.click)',
    base: 'https://atalier.click',
    origin: 'https://atalier.click',
  },
  local: buildLocalTarget(),
};

const STATIC_FILES = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'application/javascript; charset=utf-8' },
  '/style.css': { file: 'style.css', contentType: 'text/css; charset=utf-8' },
};

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  `frame-src https://atalier.click ${TARGETS.local.origin}`,
  "connect-src 'self'",
].join('; ');

let isRunActive = false;

function setCommonHeaders(res) {
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, status, data) {
  setCommonHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function sendSseEvent(res, eventName, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function delay(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

async function readBodyLimited(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

function pickResponseHeaders(normHeaders, inspectHeaders = []) {
  const allow = new Set([...RESPONSE_HEADER_ALLOWLIST, ...inspectHeaders.map((h) => h.toLowerCase())]);
  const out = {};
  for (const key of allow) {
    if (normHeaders[key] !== undefined && normHeaders[key] !== '') {
      out[key] = normHeaders[key];
    }
  }
  return out;
}

function parseApiJson(bodyText) {
  if (!bodyText) return null;
  const trimmed = bodyText.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function buildRequestSignal(abortSignal, timeoutMs) {
  if (typeof AbortSignal.any === 'function' && abortSignal) {
    return AbortSignal.any([abortSignal, AbortSignal.timeout(timeoutMs)]);
  }
  if (!abortSignal) {
    return AbortSignal.timeout(timeoutMs);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    const err = new Error('Request timed out');
    err.name = 'TimeoutError';
    ctrl.abort(err);
  }, timeoutMs);
  const onAbort = () => {
    clearTimeout(timer);
    ctrl.abort(abortSignal.reason);
  };
  if (abortSignal.aborted) {
    onAbort();
  } else {
    abortSignal.addEventListener('abort', onAbort, { once: true });
  }
  ctrl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  return ctrl.signal;
}

async function sendStandardRequest(target, step, abortSignal) {
  const url = `${target.base}${step.path}`;
  const reqHeaders = {
    'User-Agent': DEFAULT_USER_AGENT,
    Accept: 'application/json',
  };

  if (step.body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    if (!step.omitOrigin) {
      reqHeaders.Origin = target.origin;
    }
  }

  if (step.headers) {
    for (const [k, v] of Object.entries(step.headers)) {
      reqHeaders[k] = v;
    }
  }

  const signal = buildRequestSignal(abortSignal, REQUEST_TIMEOUT_MS);

  const startedAt = Date.now();
  try {
    const response = await fetch(url, {
      method: step.method,
      headers: reqHeaders,
      body: step.body,
      redirect: 'manual',
      signal,
    });
    const bodyText = await readBodyLimited(response, MAX_RESPONSE_BODY_BYTES);
    const ms = Date.now() - startedAt;
    const normHeaders = normalizeHeaders(response.headers);
    return {
      status: response.status,
      headers: normHeaders,
      bodyText,
      ms,
      error: null,
    };
  } catch (error) {
    return {
      status: null,
      headers: {},
      bodyText: '',
      ms: Date.now() - startedAt,
      error,
    };
  }
}

function sendOriginBypassRequest(abortSignal) {
  const originIp = readOriginIp();
  const displayPath = `https://${originIp || 'chưa-có-địa-chỉ'}:8443/`;

  if (!originIp) {
    return Promise.resolve({
      status: null,
      headers: {},
      bodyText: '',
      ms: 0,
      error: new Error(
        'Chưa có địa chỉ máy chủ gốc. Đặt biến ORIGIN_IP, hoặc tạo file deploy/vps.local ghi một dòng dạng root@địa-chỉ-máy-chủ.',
      ),
      displayPath,
    });
  }

  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve({ ...result, displayPath });
    };

    const req = https.request(
      {
        host: originIp,
        port: 8443,
        path: '/',
        method: 'GET',
        servername: 'atalier.click',
        rejectUnauthorized: false,
        headers: {
          Host: 'atalier.click',
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: 'application/json',
        },
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          if (total >= MAX_RESPONSE_BODY_BYTES) return;
          const remaining = MAX_RESPONSE_BODY_BYTES - total;
          const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
          chunks.push(slice);
          total += slice.length;
          if (total >= MAX_RESPONSE_BODY_BYTES) {
            res.destroy();
          }
        });
        res.on('end', () => {
          finish({
            status: res.statusCode ?? null,
            headers: normalizeHeaders(res.headers),
            bodyText: Buffer.concat(chunks).toString('utf8'),
            ms: Date.now() - startedAt,
            error: null,
          });
        });
        res.on('close', () => {
          if (!settled) {
            finish({
              status: res.statusCode ?? null,
              headers: normalizeHeaders(res.headers),
              bodyText: Buffer.concat(chunks).toString('utf8'),
              ms: Date.now() - startedAt,
              error: null,
            });
          }
        });
        res.on('error', (error) => {
          finish({
            status: null,
            headers: {},
            bodyText: '',
            ms: Date.now() - startedAt,
            error,
          });
        });
      },
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      const timeoutErr = new Error('Request timed out');
      timeoutErr.name = 'TimeoutError';
      req.destroy(timeoutErr);
    });

    if (abortSignal) {
      if (abortSignal.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        req.destroy(abortErr);
        return;
      }
      const onAbort = () => {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        req.destroy(abortErr);
      };
      abortSignal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => abortSignal.removeEventListener('abort', onAbort));
    }

    req.on('error', (error) => {
      finish({
        status: null,
        headers: {},
        bodyText: '',
        ms: Date.now() - startedAt,
        error,
      });
    });

    req.end();
  });
}

async function fetchTargetMode(target) {
  try {
    const response = await fetch(`${target.base}/api/config`, {
      method: 'GET',
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        Accept: 'application/json',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const bodyText = await readBodyLimited(response, MAX_RESPONSE_BODY_BYTES);
    const json = parseApiJson(bodyText);
    return json?.protection?.mode ?? json?.mode ?? null;
  } catch {
    return null;
  }
}

function serveStatic(res, entry) {
  const filePath = path.join(PUBLIC_DIR, entry.file);
  fs.readFile(filePath, (err, content) => {
    if (err) {
      sendJson(res, 404, { message: 'Không tìm thấy file tĩnh.' });
      return;
    }
    setCommonHeaders(res);
    res.statusCode = 200;
    res.setHeader('Content-Type', entry.contentType);
    res.end(content);
  });
}

async function handleRunScenario(req, res, scenario, target) {
  if (isRunActive) {
    sendJson(res, 409, {
      message: 'Đang chạy một kịch bản khác, chờ xong rồi chạy tiếp.',
    });
    return;
  }

  isRunActive = true;
  const runAbortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      runAbortController.abort();
    }
  });

  setCommonHeaders(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const summary = {
    total: 0,
    blocked: 0,
    limited: 0,
    rejected: 0,
    passed: 0,
    errors: 0,
  };

  try {
    if (scenario.id === 'origin-bypass' && target.id === 'local') {
      const originIp = readOriginIp() || 'chưa-có-địa-chỉ';
      const stepPayload = {
        index: 1,
        total: 1,
        label: scenario.steps[0].label,
        request: {
          method: 'GET',
          path: `https://${originIp}:8443/`,
          headers: { Host: 'atalier.click' },
        },
        response: {
          status: null,
          code: null,
          message: '',
          retryAfter: null,
          ms: 0,
          headers: {},
        },
        verdict: 'rejected',
        layer: 'Không áp dụng',
        explain: 'Chỉ áp dụng cho web thật.',
        extra: {},
      };
      summary.total = 1;
      summary.rejected = 1;
      sendSseEvent(res, 'step', stepPayload);
      sendSseEvent(res, 'done', summary);
      res.end();
      return;
    }

    const rawSteps = scenario.steps.slice(0, MAX_REQUESTS_PER_RUN);
    const totalSteps = rawSteps.length;
    const minDelay = scenario.id === 'ratelimit' ? RATELIMIT_DELAY_MS : DEFAULT_DELAY_MS;
    const stepDelayMs = Math.max(minDelay, scenario.delayMs ?? minDelay);
    const state = typeof scenario.createState === 'function' ? scenario.createState() : {};

    for (let i = 0; i < totalSteps; i += 1) {
      if (runAbortController.signal.aborted) break;

      const step = rawSteps[i];
      if (i > 0) {
        await delay(stepDelayMs, runAbortController.signal);
        if (runAbortController.signal.aborted) break;
      }

      const rawResult = step.originBypass
        ? await sendOriginBypassRequest(runAbortController.signal)
        : await sendStandardRequest(target, step, runAbortController.signal);

      if (runAbortController.signal.aborted) break;

      const json = parseApiJson(rawResult.bodyText);
      const code = json?.error?.code ?? null;
      const message =
        json?.error?.message ?? (rawResult.error ? String(rawResult.error.message || '') : '');

      const baseClassified = classify({
        status: rawResult.status,
        code,
        bodyText: rawResult.bodyText,
        headers: rawResult.headers,
        error: rawResult.error,
      });

      const responseHeaders = pickResponseHeaders(rawResult.headers, step.inspectHeaders);
      let verdict = baseClassified.verdict;
      let layer = baseClassified.layer;
      let extra = {};

      if (typeof step.evaluate === 'function') {
        const evaluated = step.evaluate({
          status: rawResult.status,
          code,
          headers: rawResult.headers,
          responseHeaders,
          bodyText: rawResult.bodyText,
          error: rawResult.error,
          verdict,
          layer,
        });
        verdict = evaluated.verdict ?? verdict;
        layer = evaluated.layer ?? layer;
        if (evaluated.extra) {
          extra = evaluated.extra;
        }
      }

      const explain = resolveExplain(step, {
        verdict,
        layer,
        status: rawResult.status,
        code,
        message,
      });

      summary.total += 1;
      if (verdict === 'blocked') summary.blocked += 1;
      else if (verdict === 'limited') summary.limited += 1;
      else if (verdict === 'rejected') summary.rejected += 1;
      else if (verdict === 'passed') summary.passed += 1;
      else summary.errors += 1;

      const stepPayload = {
        index: i + 1,
        total: totalSteps,
        label: step.label,
        request: {
          method: step.method,
          path: rawResult.displayPath || step.path,
          headers: step.headers ? { ...step.headers } : {},
          ...(step.body !== undefined ? { body: step.body } : {}),
        },
        response: {
          status: rawResult.status,
          code,
          message,
          retryAfter: rawResult.headers['retry-after'] ?? null,
          ms: rawResult.ms,
          headers: responseHeaders,
        },
        verdict,
        layer,
        explain,
        extra,
      };

      sendSseEvent(res, 'step', stepPayload);

      if (
        typeof scenario.shouldStopAfter === 'function' &&
        scenario.shouldStopAfter(
          { status: rawResult.status, code, verdict, index: i + 1 },
          state,
        )
      ) {
        break;
      }
    }

    if (!runAbortController.signal.aborted) {
      sendSseEvent(res, 'done', summary);
    }
  } catch (err) {
    if (!runAbortController.signal.aborted) {
      sendSseEvent(res, 'failed', {
        message: err?.message || 'Lỗi không xác định khi chạy kịch bản.',
      });
    }
  } finally {
    isRunActive = false;
    if (!res.writableEnded) {
      res.end();
    }
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (req.method !== 'GET') {
    sendJson(res, 405, { message: 'Chỉ hỗ trợ phương thức GET.' });
    return;
  }

  if (STATIC_FILES[pathname]) {
    serveStatic(res, STATIC_FILES[pathname]);
    return;
  }

  if (pathname === '/api/targets') {
    const list = Object.values(TARGETS).map(({ id, label, base }) => ({ id, label, base }));
    sendJson(res, 200, list);
    return;
  }

  if (pathname === '/api/scenarios') {
    sendJson(res, 200, listScenarios());
    return;
  }

  if (pathname === '/api/mode') {
    const targetId = url.searchParams.get('target') || 'live';
    const target = TARGETS[targetId];
    if (!target) {
      sendJson(res, 400, { message: 'Đích không hợp lệ.' });
      return;
    }
    fetchTargetMode(target).then((mode) => {
      sendJson(res, 200, { mode });
    });
    return;
  }

  if (pathname === '/api/run') {
    const scenarioId = url.searchParams.get('scenario');
    const targetId = url.searchParams.get('target');
    const scenario = getScenarioById(scenarioId);
    const target = TARGETS[targetId];
    if (!scenario || !target) {
      sendJson(res, 400, { message: 'Kịch bản hoặc đích không hợp lệ.' });
      return;
    }
    handleRunScenario(req, res, scenario, target);
    return;
  }

  sendJson(res, 404, { message: 'Không tìm thấy đường dẫn.' });
});

server.listen(PORT, HOST, () => {
  console.log(`Bảng điều khiển demo tấn công: http://${HOST}:${PORT}`);
});
