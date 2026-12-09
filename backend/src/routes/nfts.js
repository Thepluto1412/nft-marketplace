'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { nftNotFound } = require('../api/errors');
const { createRateLimiter } = require('../security/rateLimit');
const {
  parseQuery,
  intInRange,
  uintString,
  address,
  oneOf,
  text,
  parseTokenId,
} = require('../api/validate');
const { toNftItem, toActivityEvent } = require('../api/format');
const { findNfts, findNft, findHistory, getSyncedToBlock } = require('../api/queries');
const { CATEGORY_IDS } = require('../indexer/categories');

const NFT_LIST_SPEC = {
  q: text(64),
  status: oneOf(['active', 'invalid', 'all']),
  category: oneOf(CATEGORY_IDS),
  minWei: uintString(),
  maxWei: uintString(),
  seller: address(),
  owner: address(),
  sort: oneOf(['lot', 'price_asc', 'price_desc', 'recent']),
  page: intInRange(1, Number.MAX_SAFE_INTEGER),
  limit: intInRange(1, 100),
};

const HISTORY_SPEC = {
  limit: intInRange(1, 100),
};

function createNftsRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();

  // Chỉ tính lượt tìm kiếm khi tham số q là chuỗi khác rỗng
  const searchLimiter = createRateLimiter('search', {
    db,
    overrides: rateLimits,
    mode: config.mode ?? 'IDS',
    skip: (req) => typeof req.query.q !== 'string' || req.query.q.trim() === '',
  });

  router.get('/', searchLimiter, async (req, res) => {
    const q = parseQuery(req.query, NFT_LIST_SPEC);
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;

    const [{ items, total }, syncedToBlock] = await Promise.all([
      findNfts(db, config, { ...q, page, limit }),
      getSyncedToBlock(db),
    ]);

    res.json({
      items: items.map(toNftItem),
      total,
      page,
      limit,
      syncedToBlock,
    });
  });

  router.get('/:tokenId', async (req, res) => {
    parseQuery(req.query, {});
    const tokenId = parseTokenId(req.params.tokenId);

    const doc = await findNft(db, config, tokenId);
    if (!doc) throw nftNotFound();

    res.json(toNftItem(doc));
  });

  router.get('/:tokenId/history', async (req, res) => {
    const { limit = 50 } = parseQuery(req.query, HISTORY_SPEC);
    const tokenId = parseTokenId(req.params.tokenId);

    const exists = await db
      .collection(COLLECTIONS.nfts)
      .findOne({ nft: config.myNftAddress, tokenId }, { projection: { _id: 1 } });
    if (!exists) throw nftNotFound();

    const events = await findHistory(db, config, tokenId, limit);
    res.json(events.map(toActivityEvent).filter(Boolean));
  });

  return router;
}

module.exports = createNftsRouter;
