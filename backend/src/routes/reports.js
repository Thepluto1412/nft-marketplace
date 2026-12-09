'use strict';

const express = require('express');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError, validationError, nftNotFound } = require('../api/errors');
const { parseQuery, parseJsonBody } = require('../api/validate');
const { cleanText, jsonOneOf, jsonTokenId } = require('../api/fields');
const { toReport } = require('../api/supportFormat');
const { attachUser, requireUser } = require('../auth/sessions');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');

const REASONS = ['illegal', 'copyright', 'offensive', 'scam', 'other'];

/**
 * Router báo cáo NFT vi phạm của người dùng, gắn tại /api/reports.
 */
function createReportsRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  router.use(featureGate(config, 'reports'), attachUser({ db }), requireUser);

  const writeLimiter = createRateLimiter('write', {
    db,
    overrides: rateLimits,
    mode: config.mode ?? 'IDS',
  });

  router.get('/', async (req, res) => {
    parseQuery(req.query, {});
    const docs = await db
      .collection(COLLECTIONS.reports)
      .find({ userId: req.user._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .toArray();

    res.json({ items: docs.map(toReport) });
  });

  router.post('/', writeLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      tokenId: jsonTokenId,
      reason: jsonOneOf(REASONS),
      details: cleanText({ max: 1000, multiline: true, optional: true }),
    });

    if (body.reason === 'other' && (!body.details || body.details.length < 10)) {
      throw validationError([
        { field: 'details', message: 'cần ít nhất 10 ký tự khi chọn lý do khác' },
      ]);
    }

    const nftFilter = { nft: config.myNftAddress, tokenId: body.tokenId };
    const [nftDoc, hiddenDoc] = await Promise.all([
      db.collection(COLLECTIONS.nfts).findOne(nftFilter, { projection: { _id: 1 } }),
      db.collection(COLLECTIONS.hiddenNfts).findOne(nftFilter, { projection: { _id: 1 } }),
    ]);

    if (!nftDoc) {
      throw nftNotFound();
    }
    if (hiddenDoc) {
      throw new ApiError(409, 'ALREADY_HIDDEN', 'NFT này đã bị ẩn');
    }

    const now = new Date();
    const doc = {
      userId: req.user._id,
      nft: config.myNftAddress,
      tokenId: body.tokenId,
      reason: body.reason,
      status: 'open',
      createdAt: now,
    };
    if (body.details !== undefined) {
      doc.details = body.details;
    }

    try {
      const insertRes = await db.collection(COLLECTIONS.reports).insertOne(doc);
      doc._id = insertRes.insertedId;
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ApiError(
          409,
          'ALREADY_REPORTED',
          'Bạn đã báo cáo NFT này và báo cáo đang chờ xử lý',
        );
      }
      throw err;
    }

    res.status(201).json({ report: toReport(doc) });
  });

  return router;
}

module.exports = createReportsRouter;
