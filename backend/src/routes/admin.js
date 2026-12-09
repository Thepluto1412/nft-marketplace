'use strict';

const express = require('express');
const { COLLECTIONS, isDuplicateKey } = require('../db');
const { ApiError, nftNotFound } = require('../api/errors');
const { parseQuery, parseJsonBody, oneOf, intInRange, parseTokenId } = require('../api/validate');
const { cleanText, jsonOneOf, jsonTokenId, parseObjectId } = require('../api/fields');
const {
  toAdminTicket,
  toAdminTicketSummary,
  toAdminReport,
  toHiddenNft,
} = require('../api/supportFormat');
const { attachUser } = require('../auth/sessions');
const { requireAdmin } = require('../auth/admin');
const { featureGate } = require('../security/features');

const MAX_MESSAGES = 50;
const TICKET_STATUSES = ['open', 'answered', 'closed'];
const REPORT_STATUSES = ['open', 'resolved', 'dismissed'];
const RESOLVE_ACTIONS = ['hide', 'dismiss'];

const LIST_QUERY_SPEC_TICKETS = {
  status: oneOf(TICKET_STATUSES),
  page: intInRange(1, 10000),
  limit: intInRange(1, 50),
};

const LIST_QUERY_SPEC_REPORTS = {
  status: oneOf(REPORT_STATUSES),
  page: intInRange(1, 10000),
  limit: intInRange(1, 50),
};

const USER_REF_PROJECTION = { _id: 0, kind: 1, username: 1, address: 1 };

function buildReportPipeline(matchStage, tailStages = []) {
  return [
    { $match: matchStage },
    ...tailStages,
    {
      $lookup: {
        from: COLLECTIONS.users,
        localField: 'userId',
        foreignField: '_id',
        as: '_reporters',
      },
    },
    {
      $lookup: {
        from: COLLECTIONS.hiddenNfts,
        let: { nft: '$nft', tokenId: '$tokenId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$nft', '$$nft'] }, { $eq: ['$tokenId', '$$tokenId'] }],
              },
            },
          },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: '_hidden',
      },
    },
    {
      $addFields: {
        _reporterDoc: { $arrayElemAt: ['$_reporters', 0] },
      },
    },
    {
      $project: {
        tokenId: 1,
        reason: 1,
        details: 1,
        status: 1,
        createdAt: 1,
        resolvedAt: 1,
        note: 1,
        nftHidden: { $gt: [{ $size: '$_hidden' }, 0] },
        reporter: {
          $cond: [
            { $eq: [{ $ifNull: ['$_reporterDoc', null] }, null] },
            null,
            {
              kind: '$_reporterDoc.kind',
              username: '$_reporterDoc.username',
              address: '$_reporterDoc.address',
            },
          ],
        },
      },
    },
  ];
}

/**
 * Router kiểm duyệt và hỗ trợ dành cho quản trị viên, gắn tại /api/admin.
 */
function createAdminRouter({ db, config, audit = null }) {
  const router = express.Router();

  router.use('/tickets', featureGate(config, 'support'));
  router.use('/reports', featureGate(config, 'reports'));
  router.use(attachUser({ db }), requireAdmin({ db }));

  router.get('/tickets', async (req, res) => {
    const q = parseQuery(req.query, LIST_QUERY_SPEC_TICKETS);
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const filter = q.status ? { status: q.status } : {};
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      db
        .collection(COLLECTIONS.tickets)
        .aggregate([
          { $match: filter },
          { $sort: { updatedAt: -1, _id: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: COLLECTIONS.users,
              localField: 'userId',
              foreignField: '_id',
              as: '_users',
            },
          },
          {
            $addFields: {
              _userDoc: { $arrayElemAt: ['$_users', 0] },
            },
          },
          {
            $project: {
              category: 1,
              subject: 1,
              status: 1,
              createdAt: 1,
              updatedAt: 1,
              messageCount: { $size: '$messages' },
              lastFrom: { $arrayElemAt: ['$messages.from', -1] },
              user: {
                $cond: [
                  { $eq: [{ $ifNull: ['$_userDoc', null] }, null] },
                  null,
                  {
                    kind: '$_userDoc.kind',
                    username: '$_userDoc.username',
                    address: '$_userDoc.address',
                  },
                ],
              },
            },
          },
        ])
        .toArray(),
      db.collection(COLLECTIONS.tickets).countDocuments(filter),
    ]);

    res.json({
      items: docs.map(toAdminTicketSummary),
      total,
      page,
      limit,
    });
  });

  router.get('/tickets/:id', async (req, res) => {
    parseQuery(req.query, {});
    const _id = parseObjectId(req.params.id);
    const doc = await db.collection(COLLECTIONS.tickets).findOne({ _id });
    if (!doc) {
      throw new ApiError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ');
    }
    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id: doc.userId }, { projection: USER_REF_PROJECTION });

    res.json({ ticket: toAdminTicket(doc, user) });
  });

  router.post('/tickets/:id/messages', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const body = parseJsonBody(req.body, {
      body: cleanText({ min: 10, max: 2000, multiline: true }),
    });

    const now = new Date();
    const updated = await db.collection(COLLECTIONS.tickets).findOneAndUpdate(
      {
        _id,
        status: { $ne: 'closed' },
        [`messages.${MAX_MESSAGES - 1}`]: { $exists: false },
      },
      {
        $push: {
          messages: {
            from: 'staff',
            body: body.body,
            at: now,
            staffUserId: req.user._id,
          },
        },
        $set: { status: 'answered', updatedAt: now },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const existing = await db.collection(COLLECTIONS.tickets).findOne({ _id });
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

    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id: updated.userId }, { projection: USER_REF_PROJECTION });

    audit?.log(req, 'ticket.reply', `Trả lời yêu cầu hỗ trợ ${_id.toHexString()}`, {
      ticketId: _id.toHexString(),
    });
    res.status(201).json({ ticket: toAdminTicket(updated, user) });
  });

  router.post('/tickets/:id/close', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const now = new Date();
    const updated = await db.collection(COLLECTIONS.tickets).findOneAndUpdate(
      { _id, status: { $ne: 'closed' } },
      { $set: { status: 'closed', updatedAt: now } },
      { returnDocument: 'after' },
    );

    const doc = updated || (await db.collection(COLLECTIONS.tickets).findOne({ _id }));
    if (!doc) {
      throw new ApiError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy yêu cầu hỗ trợ');
    }

    const user = await db
      .collection(COLLECTIONS.users)
      .findOne({ _id: doc.userId }, { projection: USER_REF_PROJECTION });

    audit?.log(req, 'ticket.close', `Đóng yêu cầu hỗ trợ ${_id.toHexString()}`, {
      ticketId: _id.toHexString(),
    });
    res.status(200).json({ ticket: toAdminTicket(doc, user) });
  });

  router.get('/reports', async (req, res) => {
    const q = parseQuery(req.query, LIST_QUERY_SPEC_REPORTS);
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const filter = q.status ? { status: q.status } : {};
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      db
        .collection(COLLECTIONS.reports)
        .aggregate(
          buildReportPipeline(filter, [
            { $sort: { createdAt: -1, _id: -1 } },
            { $skip: skip },
            { $limit: limit },
          ]),
        )
        .toArray(),
      db.collection(COLLECTIONS.reports).countDocuments(filter),
    ]);

    res.json({
      items: docs.map(toAdminReport),
      total,
      page,
      limit,
    });
  });

  router.post('/reports/:id/resolve', async (req, res) => {
    const _id = parseObjectId(req.params.id);
    const body = parseJsonBody(req.body, {
      action: jsonOneOf(RESOLVE_ACTIONS),
      note: cleanText({ min: 5, max: 200 }),
    });

    const report = await db.collection(COLLECTIONS.reports).findOne({ _id });
    if (!report) {
      throw new ApiError(404, 'REPORT_NOT_FOUND', 'Không tìm thấy báo cáo');
    }
    if (report.status !== 'open') {
      throw new ApiError(409, 'REPORT_CLOSED', 'Báo cáo này đã được xử lý');
    }

    const now = new Date();
    if (body.action === 'hide') {
      try {
        await db.collection(COLLECTIONS.hiddenNfts).updateOne(
          { nft: report.nft, tokenId: report.tokenId },
          {
            $setOnInsert: {
              nft: report.nft,
              tokenId: report.tokenId,
              reason: body.note,
              hiddenAt: now,
              hiddenBy: req.user._id,
            },
          },
          { upsert: true },
        );
      } catch (err) {
        if (!isDuplicateKey(err)) {
          throw err;
        }
      }

      await db.collection(COLLECTIONS.reports).updateMany(
        { nft: report.nft, tokenId: report.tokenId, status: 'open' },
        {
          $set: {
            status: 'resolved',
            resolvedAt: now,
            resolvedBy: req.user._id,
            note: body.note,
          },
        },
      );
    } else {
      const updateRes = await db.collection(COLLECTIONS.reports).updateOne(
        { _id, status: 'open' },
        {
          $set: {
            status: 'dismissed',
            resolvedAt: now,
            resolvedBy: req.user._id,
            note: body.note,
          },
        },
      );
      if (updateRes.modifiedCount === 0) {
        throw new ApiError(409, 'REPORT_CLOSED', 'Báo cáo này đã được xử lý');
      }
    }

    const [fresh] = await db
      .collection(COLLECTIONS.reports)
      .aggregate(buildReportPipeline({ _id }, [{ $limit: 1 }]))
      .toArray();
    // Người báo cáo có thể vừa xóa tài khoản (kéo theo báo cáo) ngay sau bước cập nhật ở trên.
    if (!fresh) {
      throw new ApiError(404, 'REPORT_NOT_FOUND', 'Không tìm thấy báo cáo');
    }

    const actionLabel = body.action === 'hide' ? 'ẩn NFT' : 'bỏ qua';
    audit?.log(req, 'report.resolve', `Xử lý báo cáo ${_id.toHexString()}: ${actionLabel}`, {
      reportId: _id.toHexString(),
      action: body.action,
      tokenId: fresh.tokenId,
    });
    res.json({ report: toAdminReport(fresh) });
  });

  router.get('/hidden', async (req, res) => {
    parseQuery(req.query, {});
    const docs = await db
      .collection(COLLECTIONS.hiddenNfts)
      .find({ nft: config.myNftAddress })
      .sort({ hiddenAt: -1, _id: -1 })
      .limit(500)
      .toArray();

    res.json({ items: docs.map(toHiddenNft) });
  });

  router.post('/hidden', async (req, res) => {
    const body = parseJsonBody(req.body, {
      tokenId: jsonTokenId,
      reason: cleanText({ min: 5, max: 200 }),
    });

    const nftDoc = await db
      .collection(COLLECTIONS.nfts)
      .findOne({ nft: config.myNftAddress, tokenId: body.tokenId }, { projection: { _id: 1 } });
    if (!nftDoc) {
      throw nftNotFound();
    }

    const now = new Date();
    const hiddenDoc = {
      nft: config.myNftAddress,
      tokenId: body.tokenId,
      reason: body.reason,
      hiddenAt: now,
      hiddenBy: req.user._id,
    };

    try {
      await db.collection(COLLECTIONS.hiddenNfts).insertOne(hiddenDoc);
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ApiError(409, 'ALREADY_HIDDEN', 'NFT này đã bị ẩn');
      }
      throw err;
    }

    await db.collection(COLLECTIONS.reports).updateMany(
      { nft: config.myNftAddress, tokenId: body.tokenId, status: 'open' },
      {
        $set: {
          status: 'resolved',
          resolvedAt: now,
          resolvedBy: req.user._id,
          note: body.reason,
        },
      },
    );

    audit?.log(req, 'nft.hide', `Ẩn NFT #${body.tokenId}`, { tokenId: body.tokenId });
    res.status(201).json({ hidden: toHiddenNft(hiddenDoc) });
  });

  router.delete('/hidden/:tokenId', async (req, res) => {
    const tokenId = parseTokenId(req.params.tokenId);
    const delRes = await db
      .collection(COLLECTIONS.hiddenNfts)
      .deleteOne({ nft: config.myNftAddress, tokenId });
    if (delRes.deletedCount === 0) {
      throw new ApiError(404, 'NFT_NOT_HIDDEN', 'NFT này không bị ẩn');
    }
    audit?.log(req, 'nft.unhide', `Bỏ ẩn NFT #${tokenId}`, { tokenId });
    res.status(204).end();
  });

  return router;
}

module.exports = createAdminRouter;
