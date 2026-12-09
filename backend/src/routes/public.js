'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError, nftNotFound } = require('../api/errors');
const { createPublicHeaders } = require('../security/headers');
const { createRateLimiter } = require('../security/rateLimit');
const { createOgService } = require('../og/service');
const { escapeHtml, buildOgMeta } = require('../og/meta');

const STATIC_SITEMAP_PATHS = ['/', '/activity', '/guide', '/support', '/about', '/terms', '/privacy'];
const MAX_SITEMAP_URLS = 50000;
const ITEM_PNG_RE = /^([0-9]{1,20})\.png$/;
const ITEM_QUERY_RE = /^[0-9]{1,20}$/;

function buildRobotsTxt(origin) {
  return [
    '# Atalier: website đồ án trên mạng thử Sepolia.',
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
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

function buildSitemapXml(origin, tokenIds) {
  const paths = [
    ...STATIC_SITEMAP_PATHS,
    ...tokenIds.map((id) => `/item/${id}`),
  ];
  const urlLines = paths.map((p) => `  <url><loc>${escapeHtml(`${origin}${p}`)}</loc></url>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlLines,
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * Router cho các đường dẫn công khai ngoài /api (SEO, ảnh OG, meta nội bộ).
 */
function createPublicRouter({ db, config, rateLimits = {}, getOgRenderer }) {
  const router = express.Router();
  const mode = config?.mode ?? 'IDS';
  const mw = [
    ...createPublicHeaders(config),
    createRateLimiter('seo', { db, overrides: rateLimits, mode }),
  ];
  const ogService = createOgService({ db, config, getRenderer: getOgRenderer });

  router.get('/robots.txt', ...mw, (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(config.publicOrigin));
  });

  router.get('/sitemap.xml', ...mw, async (_req, res) => {
    const hiddenDocs = await db
      .collection(COLLECTIONS.hiddenNfts)
      .find({ nft: config.myNftAddress }, { projection: { _id: 0, tokenId: 1 } })
      .toArray();
    const hiddenIds = hiddenDocs.map((d) => d.tokenId);

    const nftDocs = await db
      .collection(COLLECTIONS.nfts)
      .find(
        { nft: config.myNftAddress, tokenId: { $nin: hiddenIds } },
        { projection: { _id: 0, tokenId: 1 } },
      )
      .sort({ tokenId: 1 })
      .limit(MAX_SITEMAP_URLS - STATIC_SITEMAP_PATHS.length)
      .toArray();

    const tokenIds = nftDocs.map((d) => d.tokenId);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.send(buildSitemapXml(config.publicOrigin, tokenIds));
  });

  router.get('/og/default.png', ...mw, async (_req, res) => {
    const png = await ogService.defaultPng();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(png);
  });

  router.get('/og/item/:file', ...mw, async (req, res) => {
    const match = ITEM_PNG_RE.exec(req.params.file);
    if (!match) {
      throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn');
    }
    const tokenId = Number(match[1]);
    if (!Number.isSafeInteger(tokenId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn');
    }

    const result = await ogService.itemPng(tokenId);
    if (!result) {
      throw nftNotFound();
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', `public, max-age=${result.maxAge}`);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(result.png);
  });

  router.get('/internal/og-meta', ...mw, async (req, res) => {
    const rawItem = req.query.item;
    let tokenId = null;
    if (typeof rawItem === 'string' && ITEM_QUERY_RE.test(rawItem)) {
      const parsed = Number(rawItem);
      if (Number.isSafeInteger(parsed)) {
        tokenId = parsed;
      }
    }

    let nft = null;
    let hidden = false;
    if (tokenId !== null) {
      nft = await db
        .collection(COLLECTIONS.nfts)
        .findOne(
          { nft: config.myNftAddress, tokenId },
          { projection: { _id: 0, tokenId: 1, name: 1, description: 1 } },
        );
      if (nft) {
        const hiddenDoc = await db
          .collection(COLLECTIONS.hiddenNfts)
          .findOne({ nft: config.myNftAddress, tokenId }, { projection: { _id: 1 } });
        hidden = Boolean(hiddenDoc);
      }
    }

    const html = buildOgMeta({ origin: config.publicOrigin, nft, hidden });
    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.send(html);
  });

  router.use(['/og', '/internal'], ...mw, (_req, _res, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'Không tìm thấy đường dẫn'));
  });

  return router;
}

module.exports = createPublicRouter;
