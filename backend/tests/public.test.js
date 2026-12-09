'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { COLLECTIONS, ensureIndexes } = require('../src/db/collections');
const { createOgRenderer } = require('../src/og/renderer');
const { openTestDb } = require('./helpers/mongo');

const ORIGIN = 'http://localhost:5173';
const NFT = '0x2062f74f44642ff8c363cccf502472b9b6a64eb2';
const MARKET = '0x9fdcf5bfc84bcbd1eb73f7496b6d3bcc2fa3703e';
const OWNER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const tx = (n) => `0x${String(n).padStart(64, '0')}`;

function encodeSvgTokenUri(svg, extra = {}) {
  const image = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  const meta = JSON.stringify({ ...extra, image });
  return `data:application/json;base64,${Buffer.from(meta, 'utf8').toString('base64')}`;
}

function hasStringValue(obj, needle) {
  if (typeof obj === 'string') return obj.includes(needle);
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) return obj.some((v) => hasStringValue(v, needle));
  return Object.values(obj).some((v) => hasStringValue(v, needle));
}

describe('Đường dẫn công khai SEO/OG và báo cáo CSP', () => {
  let t;
  let server;
  let baseUrl;
  let ogRenderer;

  const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ff5500"/></svg>';
  const useSvg = '<svg xmlns="http://www.w3.org/2000/svg"><use href="#x"/></svg>';
  const desc250 = 'A'.repeat(250);

  before(async () => {
    t = await openTestDb();
    if (t.unavailable) return;

    await ensureIndexes(t.db);
    const { db } = t;

    await db.collection(COLLECTIONS.nfts).insertMany([
      {
        nft: NFT,
        tokenId: 0,
        owner: OWNER,
        ownerPos: 100_000_000,
        tokenUri: encodeSvgTokenUri(validSvg, { name: 'Token 0' }),
        name: 'Token 0',
        description: 'Mô tả token 0',
        mintedBlock: 100,
        mintedTx: tx(1),
      },
      {
        nft: NFT,
        tokenId: 1,
        owner: OWNER,
        ownerPos: 101_000_000,
        tokenUri: encodeSvgTokenUri(validSvg, { name: 'Token 1 ẩn' }),
        name: 'Token 1 ẩn',
        description: 'Bị ẩn',
        mintedBlock: 101,
        mintedTx: tx(2),
      },
      {
        nft: NFT,
        tokenId: 2,
        owner: OWNER,
        ownerPos: 102_000_000,
        tokenUri: 'https://evil.example/2.json',
        name: null,
        description: null,
        mintedBlock: 102,
        mintedTx: tx(3),
      },
      {
        nft: NFT,
        tokenId: 3,
        owner: OWNER,
        ownerPos: 103_000_000,
        tokenUri: encodeSvgTokenUri(validSvg),
        name: '  Tác phẩm "<>&\'\u202E\nxấu  ',
        description: desc250,
        mintedBlock: 103,
        mintedTx: tx(4),
      },
      {
        nft: NFT,
        tokenId: 4,
        owner: OWNER,
        ownerPos: 104_000_000,
        tokenUri: encodeSvgTokenUri(useSvg, { name: 'Token 4' }),
        name: 'Token 4',
        description: null,
        mintedBlock: 104,
        mintedTx: tx(5),
      },
    ]);

    await db.collection(COLLECTIONS.hiddenNfts).insertOne({
      nft: NFT,
      tokenId: 1,
      reason: 'Vi phạm bản quyền',
      hiddenAt: new Date(),
      hiddenBy: OWNER,
    });

    ogRenderer = createOgRenderer();
    const app = createApp({
      db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        myNftAddress: NFT,
        marketAddress: MARKET,
        publicOrigin: ORIGIN,
        mode: 'IDS',
      },
      rateLimits: {
        seo: { limit: 1000, windowMs: 60_000 },
      },
      ogRenderer,
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (ogRenderer) {
      await ogRenderer.close();
    }
    if (t && !t.unavailable) {
      await t.drop();
    }
  });

  it('GET /robots.txt trả đúng nội dung và header', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=3600');
    assert.equal(res.headers.get('x-robots-tag'), null);
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');

    const expected = [
      '# Atelier: website đồ án trên mạng thử Sepolia.',
      'User-agent: *',
      'Disallow: /api/',
      'Disallow: /account',
      'Disallow: /admin',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /portfolio',
      'Disallow: /mine',
      'Disallow: /support/',
      '',
      `Sitemap: ${ORIGIN}/sitemap.xml`,
      '',
    ].join('\n');
    assert.equal(await res.text(), expected);
  });

  it('GET /sitemap.xml trả đúng XML gồm 7 trang tĩnh và NFT không bị ẩn', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const res = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/xml; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=600');
    assert.equal(res.headers.get('x-robots-tag'), null);

    const expected = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      `  <url><loc>${ORIGIN}/</loc></url>`,
      `  <url><loc>${ORIGIN}/activity</loc></url>`,
      `  <url><loc>${ORIGIN}/guide</loc></url>`,
      `  <url><loc>${ORIGIN}/support</loc></url>`,
      `  <url><loc>${ORIGIN}/about</loc></url>`,
      `  <url><loc>${ORIGIN}/terms</loc></url>`,
      `  <url><loc>${ORIGIN}/privacy</loc></url>`,
      `  <url><loc>${ORIGIN}/item/0</loc></url>`,
      `  <url><loc>${ORIGIN}/item/2</loc></url>`,
      `  <url><loc>${ORIGIN}/item/3</loc></url>`,
      `  <url><loc>${ORIGIN}/item/4</loc></url>`,
      '</urlset>',
      '',
    ].join('\n');
    assert.equal(await res.text(), expected);
  });

  it('GET /og/default.png và /og/item/:file trả PNG, cache và lỗi đúng hợp đồng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const defRes = await fetch(`${baseUrl}/og/default.png`);
    assert.equal(defRes.status, 200);
    assert.equal(defRes.headers.get('content-type'), 'image/png');
    assert.equal(defRes.headers.get('cache-control'), 'public, max-age=86400');
    assert.equal(defRes.headers.get('cross-origin-resource-policy'), 'cross-origin');
    const defBuf = Buffer.from(await defRes.arrayBuffer());

    const item0Res = await fetch(`${baseUrl}/og/item/0.png`);
    assert.equal(item0Res.status, 200);
    assert.equal(item0Res.headers.get('content-type'), 'image/png');
    assert.equal(item0Res.headers.get('cache-control'), 'public, max-age=600');
    assert.equal(item0Res.headers.get('cross-origin-resource-policy'), 'cross-origin');
    const item0Buf = Buffer.from(await item0Res.arrayBuffer());
    assert.equal(item0Buf.equals(defBuf), false);

    for (const id of [1, 2, 4]) {
      const r = await fetch(`${baseUrl}/og/item/${id}.png`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('cache-control'), 'public, max-age=60');
      assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin');
      const buf = Buffer.from(await r.arrayBuffer());
      assert.equal(buf.equals(defBuf), true, `Token ${id} phải trả đúng thẻ chung`);
    }

    for (const badPath of [
      '/og/item/abc.png',
      '/og/item/0.jpg',
      '/og/item/123456789012345678901.png',
      '/og/item/9007199254740993.png',
      '/og/khac',
    ]) {
      const r = await fetch(`${baseUrl}${badPath}`);
      assert.equal(r.status, 404);
      const body = await r.json();
      assert.equal(body.error.code, 'NOT_FOUND');
    }

    const r999 = await fetch(`${baseUrl}/og/item/999.png`);
    assert.equal(r999.status, 404);
    assert.equal((await r999.json()).error.code, 'NFT_NOT_FOUND');
  });

  it('GET /internal/og-meta trả thẻ meta đúng từng dòng và thoát HTML', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const expectedDefault = [
      '<meta property="og:site_name" content="Atelier">',
      '<meta property="og:type" content="website">',
      '<meta property="og:title" content="Atelier — Phòng tranh NFT">',
      '<meta property="og:description" content="Phòng tranh NFT chạy trên mạng thử nghiệm Ethereum Sepolia. Đồ án môn học, không dùng tiền thật.">',
      `<meta property="og:image" content="${ORIGIN}/og/default.png">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="Atelier">',
      '<meta name="twitter:card" content="summary_large_image">',
      '',
    ].join('\n');

    const resDefault = await fetch(`${baseUrl}/internal/og-meta`);
    assert.equal(resDefault.status, 200);
    assert.equal(resDefault.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(resDefault.headers.get('cache-control'), 'no-store');
    assert.equal(resDefault.headers.get('x-robots-tag'), 'noindex');
    assert.equal(await resDefault.text(), expectedDefault);

    const res3 = await fetch(`${baseUrl}/internal/og-meta?item=3`);
    assert.equal(res3.status, 200);
    const cleanedNameEsc = 'Tác phẩm &quot;&lt;&gt;&amp;&#39; xấu';
    const expectedDesc = `${'A'.repeat(199)}…`;
    const expected3 = [
      '<meta property="og:site_name" content="Atelier">',
      '<meta property="og:type" content="website">',
      `<meta property="og:title" content="${cleanedNameEsc} · Lot 004 — Atelier">`,
      `<meta property="og:description" content="${expectedDesc}">`,
      `<meta property="og:image" content="${ORIGIN}/og/item/3.png">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      `<meta property="og:image:alt" content="${cleanedNameEsc} (Lot 004)">`,
      '<meta name="twitter:card" content="summary_large_image">',
      `<meta property="og:url" content="${ORIGIN}/item/3">`,
      `<link rel="canonical" href="${ORIGIN}/item/3">`,
      '',
    ].join('\n');
    assert.equal(await res3.text(), expected3);

    const res1 = await fetch(`${baseUrl}/internal/og-meta?item=1`);
    assert.equal(res1.status, 200);
    const body1 = await res1.text();
    assert.ok(body1.includes('<meta property="og:description" content="Nội dung NFT này đang bị ẩn trên Atelier.">'));
    assert.ok(body1.includes(`<meta property="og:image" content="${ORIGIN}/og/default.png">`));
    assert.ok(body1.includes(`<meta property="og:url" content="${ORIGIN}/item/1">`));

    for (const q of ['item=999', 'item=abc', 'item[]=1']) {
      const r = await fetch(`${baseUrl}/internal/og-meta?${q}`);
      assert.equal(r.status, 200);
      assert.equal(await r.text(), expectedDefault);
    }
  });

  it('Giới hạn tốc độ nhóm seo chặn request thứ ba khi limit=2', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const limitedApp = createApp({
      db: t.db,
      config: {
        chainId: 11155111,
        trustProxy: false,
        myNftAddress: NFT,
        marketAddress: MARKET,
        publicOrigin: ORIGIN,
        mode: 'IDS',
      },
      rateLimits: { seo: { limit: 2, windowMs: 60_000 } },
    });
    let limitedServer;
    await new Promise((resolve) => {
      limitedServer = limitedApp.listen(0, '127.0.0.1', resolve);
    });
    const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;
    try {
      assert.equal((await fetch(`${limitedUrl}/robots.txt`)).status, 200);
      assert.equal((await fetch(`${limitedUrl}/robots.txt`)).status, 200);
      const r3 = await fetch(`${limitedUrl}/robots.txt`);
      assert.equal(r3.status, 429);
      const body = await r3.json();
      assert.equal(body.error.code, 'RATE_LIMITED');
    } finally {
      await new Promise((resolve) => limitedServer.close(resolve));
    }
  });

  it('POST /api/csp-report ghi nhận, gộp trùng, lọc trường nhạy cảm và trả lỗi đúng', async (ctx) => {
    if (t.unavailable) return ctx.skip(t.unavailable);

    const alertsCol = t.db.collection(COLLECTIONS.alerts);
    await alertsCol.deleteMany({ type: 'CSP_VIOLATION' });

    const payload1 = JSON.stringify({
      'csp-report': {
        'document-uri': 'http://localhost:5173/item/5?x=1#a',
        'violated-directive': "script-src-elem 'self'",
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/x.js',
        'script-sample': 'alert(1)',
      },
    });

    const r1 = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: payload1,
    });
    assert.equal(r1.status, 204);

    let docs = await alertsCol.find({ type: 'CSP_VIOLATION' }).toArray();
    assert.equal(docs.length, 1);
    assert.equal(docs[0].type, 'CSP_VIOLATION');
    assert.equal(docs[0].sid, 'CSP-script-src-elem');
    assert.equal(docs[0].message, 'Trình duyệt chặn https://evil.example theo script-src-elem');
    assert.deepEqual(docs[0].evidence, {
      directive: 'script-src-elem',
      blocked: 'https://evil.example',
      page: '/item/5',
      count: 1,
    });
    assert.equal(docs[0].action, 'browser-blocked');
    assert.equal(hasStringValue(docs[0], 'alert(1)'), false);

    // Gửi lại y hệt -> tăng count lên 2
    const r2 = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: payload1,
    });
    assert.equal(r2.status, 204);
    docs = await alertsCol.find({ type: 'CSP_VIOLATION' }).toArray();
    assert.equal(docs.length, 1);
    assert.equal(docs[0].evidence.count, 2);

    // Có Origin khác -> vẫn 204
    const r3 = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/csp-report',
        Origin: 'https://evil.example',
      },
      body: payload1,
    });
    assert.equal(r3.status, 204);

    // application/reports+json với 12 phần tử -> chỉ ghi tối đa 10 phần tử
    await alertsCol.deleteMany({ type: 'CSP_VIOLATION' });
    const batch = Array.from({ length: 12 }, (_, idx) => ({
      type: 'csp-violation',
      body: {
        documentURL: 'http://localhost:5173/about',
        effectiveDirective: 'img-src',
        blockedURL: `https://b${idx}.example/pic.png`,
      },
    }));
    const rBatch = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify(batch),
    });
    assert.equal(rBatch.status, 204);
    assert.equal(await alertsCol.countDocuments({ type: 'CSP_VIOLATION' }), 10);

    // Chuẩn hóa inline, javascript:alert(1) -> other, Script-Src -> unknown
    await alertsCol.deleteMany({ type: 'CSP_VIOLATION' });
    for (const [dir, blk] of [
      ['script-src', 'inline'],
      ['Script-Src', 'javascript:alert(1)'],
    ]) {
      const rNorm = await fetch(`${baseUrl}/api/csp-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          'csp-report': {
            'document-uri': 'http://localhost:5173/',
            'effective-directive': dir,
            'blocked-uri': blk,
          },
        }),
      });
      assert.equal(rNorm.status, 204);
    }
    const normDocs = await alertsCol.find({ type: 'CSP_VIOLATION' }).sort({ ts: 1 }).toArray();
    assert.equal(normDocs[0].evidence.blocked, 'inline');
    assert.equal(normDocs[1].evidence.blocked, 'other');
    assert.equal(normDocs[1].evidence.directive, 'unknown');

    // Các trường hợp 400 và 413
    const badText = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: payload1,
    });
    assert.equal(badText.status, 400);
    assert.equal((await badText.json()).error.message, 'Báo cáo CSP không hợp lệ');

    const badEmptyObj = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(badEmptyObj.status, 400);
    assert.equal((await badEmptyObj.json()).error.message, 'Báo cáo CSP không hợp lệ');

    const badJson = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: '{broken',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.message, 'Báo cáo CSP không hợp lệ');

    const bigBody = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 'csp-report': { 'blocked-uri': 'x'.repeat(9 * 1024) } }),
    });
    assert.equal(bigBody.status, 413);
    assert.equal((await bigBody.json()).error.code, 'PAYLOAD_TOO_LARGE');

    const emptyArr = await fetch(`${baseUrl}/api/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify([{ type: 'other', body: {} }]),
    });
    assert.equal(emptyArr.status, 400);
    assert.equal((await emptyArr.json()).error.message, 'Báo cáo CSP không hợp lệ');
  });
});
