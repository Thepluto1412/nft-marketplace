'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { ApiError } = require('../api/errors');
const { parseQuery, parseJsonBody, intInRange } = require('../api/validate');
const { cleanText, jsonOneOf, parseObjectId } = require('../api/fields');
const { toTicket, toTicketSummary } = require('../api/supportFormat');
const { attachUser, requireUser } = require('../auth/sessions');
const { featureGate } = require('../security/features');
const { createRateLimiter } = require('../security/rateLimit');

const MAX_OPEN_TICKETS = 5;
const MAX_MESSAGES = 50;
const CATEGORIES = ['transaction', 'account', 'bug', 'other'];

/**
 * Router trung tâm hỗ trợ của người dùng, gắn tại /api/support.
 */
function createSupportRouter({ db, config, rateLimits = {} }) {
  const router = express.Router();
  router.use(featureGate(config, 'support'), attachUser({ db }), requireUser);

  const writeLimiter = createRateLimiter('write', {
    db,
    overrides: rateLimits,
    mode: config.mode ?? 'IDS',
  });

  router.get('/tickets', async (req, res) => {
    const q = parseQuery(req.query, {
      page: intInRange(1, 10000),
      limit: intInRange(1, 50),
    });
    const page = q.page ?? 1;
    const limit = q.limit ?? 10;
    const skip = (page - 1) * limit;
    const match = { userId: req.user._id };

    const col = db.collection(COLLECTIONS.tickets);
    const [docs, total] = await Promise.all([
      col
        .aggregate([
          { $match: match },
          { $sort: { updatedAt: -1, _id: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              category: 1,
              subject: 1,
              status: 1,
              createdAt: 1,
              updatedAt: 1,
              messageCount: { $size: '$messages' },
              lastFrom: { $arrayElemAt: ['$messages.from', -1] },
            },
          },
        ])
        .toArray(),
      col.countDocuments(match),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.json({
      items: docs.map(toTicketSummary),
      page,
      limit,
      total,
      totalPages,
    });
  });

  router.post('/tickets', writeLimiter, async (req, res) => {
    const body = parseJsonBody(req.body, {
      category: jsonOneOf(CATEGORIES),
      subject: cleanText({ min: 5, max: 120 }),
      body: cleanText({ min: 10, max: 2000, multiline: true }),
    });

    const openCount = await db.collection(COLLECTIONS.tickets).countDocuments({
      userId: req.user._id,
      status: { $in: ['open', 'answered'] },
    });
    if (openCount >= MAX_OPEN_TICKETS) {
      throw new ApiError(
        409,
        'TOO_MANY_OPEN_TICKETS',
        'Bạn đang có 5 yêu cầu chưa đóng. Hãy đóng bớt yêu cầu đã xong rồi tạo yêu cầu mới.',
      );
    }

    const now = new Date();
    const doc = {
      userId: req.user._id,
      category: body.category,
      subject: body.subject,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      messages: [{ from: 'user', body: body.body, at: now }],
    };

    const insertRes = await db.collection(COLLECTIONS.tickets).insertOne(doc);
    doc._id = insertRes.insertedId;
    res.status(201).json({ ticket: toTicket(doc) });
  });

  router.get('/tickets/:id', async (req, res) => {
    parseQuery(req.query, {});
    const _id = parseObjectId(req.params.id);
    const doc = await db.collection(COLLECTIONS.tickets).findOne({ _id, userId: req.user._id });
    if (!doc) {
      throw new ApiError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ');
    }
    res.json({ ticket: toTicket(doc) });
  });

  router.post('/tickets/:id/messages', writeLimiter, async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const body = parseJsonBody(req.body, {
      body: cleanText({ min: 10, max: 2000, multiline: true }),
    });

    const now = new Date();
    const updated = await db.collection(COLLECTIONS.tickets).findOneAndUpdate(
      {
        _id,
        userId: req.user._id,
        status: { $ne: 'closed' },
        [`messages.${MAX_MESSAGES - 1}`]: { $exists: false },
      },
      {
        $push: { messages: { from: 'user', body: body.body, at: now } },
        $set: { status: 'open', updatedAt: now },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const existing = await db
        .collection(COLLECTIONS.tickets)
        .findOne({ _id, userId: req.user._id });
      if (!existing) {
        throw new ApiError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ');
      }
      if (existing.status === 'closed') {
        throw new ApiError(409, 'TICKET_CLOSED', 'Yêu cầu này đã đóng. Hãy tạo yêu cầu mới.');
      }
      throw new ApiError(
        409,
        'TICKET_FULL',
        'Yêu cầu này đã đủ 50 tin nhắn. Hãy tạo yêu cầu mới.',
      );
    }

    res.status(201).json({ ticket: toTicket(updated) });
  });

  router.post('/tickets/:id/close', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const now = new Date();
    const updated = await db.collection(COLLECTIONS.tickets).findOneAndUpdate(
      { _id, userId: req.user._id, status: { $ne: 'closed' } },
      { $set: { status: 'closed', updatedAt: now } },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const existing = await db
        .collection(COLLECTIONS.tickets)
        .findOne({ _id, userId: req.user._id });
      if (!existing) {
        throw new ApiError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ');
      }
      return res.status(200).json({ ticket: toTicket(existing) });
    }

    res.status(200).json({ ticket: toTicket(updated) });
  });

  return router;
}

module.exports = createSupportRouter;
