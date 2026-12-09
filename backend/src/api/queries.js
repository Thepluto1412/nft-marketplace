'use strict';

const { COLLECTIONS } = require('../db');
const { getLockedWalletAddresses } = require('../auth/accountLock');
const { getVerifiedWalletAddresses, kycRequired } = require('../auth/kyc');
const { ZERO_ADDRESS } = require('./format');

const GWEI = 1_000_000_000n;
const ACTIVITY_EVENTS = ['Transfer', 'ItemListed', 'ListingCancelled', 'ItemSold'];
const MARKET_EVENTS = ['FeeUpdated', 'FeesWithdrawn', 'Paused', 'Unpaused'];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Các bước $lookup dùng chung để ghép listing đang hiệu lực, lần bán gần nhất và listingStatus.
 */
function nftJoinStages(lockedSellers = [], verifiedSellers = null) {
  const verifiedExpr = Array.isArray(verifiedSellers)
    ? {
        $cond: [
          { $in: [{ $toLower: '$listing.seller' }, verifiedSellers] },
          'active',
          'unverified',
        ],
      }
    : 'active';

  return [
    {
      $lookup: {
        from: COLLECTIONS.listings,
        let: { nft: '$nft', tokenId: '$tokenId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$nft', '$$nft'] },
                  { $eq: ['$tokenId', '$$tokenId'] },
                  { $eq: ['$active', true] },
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: '_listings',
      },
    },
    {
      $lookup: {
        from: COLLECTIONS.events,
        let: { nft: '$nft', tokenId: '$tokenId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$nft', '$$nft'] },
                  { $eq: ['$tokenId', '$$tokenId'] },
                  { $eq: ['$event', 'ItemSold'] },
                ],
              },
            },
          },
          { $sort: { pos: -1 } },
          { $limit: 1 },
          { $project: { _id: 0, priceWei: 1, blockNumber: 1 } },
        ],
        as: '_lastSales',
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
                $and: [
                  { $eq: ['$nft', '$$nft'] },
                  { $eq: ['$tokenId', '$$tokenId'] },
                ],
              },
            },
          },
          { $limit: 1 },
          { $project: { _id: 0, reason: 1, hiddenAt: 1 } },
        ],
        as: '_hidden',
      },
    },
    {
      $addFields: {
        listing: { $ifNull: [{ $arrayElemAt: ['$_listings', 0] }, null] },
        lastSale: { $ifNull: [{ $arrayElemAt: ['$_lastSales', 0] }, null] },
        hidden: { $ifNull: [{ $arrayElemAt: ['$_hidden', 0] }, null] },
      },
    },
    {
      $addFields: {
        listingStatus: {
          $cond: [
            { $eq: ['$listing', null] },
            null,
            {
              $cond: [
                { $eq: ['$listing.seller', '$owner'] },
                {
                  $cond: [
                    { $in: [{ $toLower: '$listing.seller' }, lockedSellers] },
                    'suspended',
                    verifiedExpr,
                  ],
                },
                'stale',
              ],
            },
          ],
        },
      },
    },
  ];
}

/**
 * Chuyển chuỗi tìm kiếm q thành điều kiện $match theo đúng 4 luật trong docs/API.md.
 */
function buildSearchFilter(q) {
  const lotMatch = /^lot\s+(\d+)$/i.exec(q);
  if (lotMatch) {
    const num = Number(lotMatch[1]);
    return { tokenId: Number.isSafeInteger(num) && num >= 1 ? num - 1 : -1 };
  }

  if (/^\d+$/.test(q)) {
    const num = Number(q);
    return Number.isSafeInteger(num)
      ? { tokenId: { $in: [num, num - 1] } }
      : { tokenId: -1 };
  }

  if (/^(?:0x)?[0-9a-fA-F]{4,40}$/.test(q)) {
    const pattern = escapeRegex(q.toLowerCase());
    return {
      $or: [
        { owner: { $regex: pattern } },
        { 'listing.seller': { $regex: pattern } },
      ],
    };
  }

  return { name: { $regex: escapeRegex(q), $options: 'i' } };
}

function buildSortStages(sort) {
  if (sort === 'lot') {
    return [{ $sort: { tokenId: 1 } }];
  }

  const sortDoc =
    sort === 'price_asc'
      ? { hasListing: -1, 'listing.priceGwei': 1, tokenId: 1 }
      : sort === 'price_desc'
        ? { hasListing: -1, 'listing.priceGwei': -1, tokenId: 1 }
        : { hasListing: -1, 'listing.listedBlock': -1, tokenId: 1 };

  return [
    { $addFields: { hasListing: { $cond: [{ $ne: ['$listing', null] }, 1, 0] } } },
    { $sort: sortDoc },
  ];
}

async function getSyncedToBlock(db) {
  const syncDoc = await db
    .collection(COLLECTIONS.syncState)
    .findOne({ _id: 'main' }, { projection: { lastBlock: 1 } });
  return syncDoc?.lastBlock ?? null;
}

/**
 * Tìm kiếm, lọc, sắp xếp và phân trang danh sách NFT bằng một pipeline duy nhất.
 */
async function findNfts(db, config, filters = {}) {
  const [lockedSellers, verifiedSellers] = await Promise.all([
    getLockedWalletAddresses(db),
    kycRequired(config) ? getVerifiedWalletAddresses(db) : null,
  ]);
  const {
    q,
    status = 'active',
    category,
    minWei,
    maxWei,
    seller,
    owner,
    sort = 'lot',
    page = 1,
    limit = 50,
  } = filters;

  const initialMatch = { nft: config.myNftAddress };
  if (owner) initialMatch.owner = owner;
  if (category === 'khac') {
    initialMatch.$or = [{ category: 'khac' }, { category: { $exists: false } }];
  } else if (category) {
    initialMatch.category = category;
  }

  const postMatch = { hidden: null };
  if (status === 'active') postMatch.listingStatus = 'active';
  else if (status === 'invalid') postMatch.listingStatus = 'stale';

  if (seller) postMatch['listing.seller'] = seller;

  if (minWei !== undefined || maxWei !== undefined) {
    postMatch.listing = { $ne: null };
    const priceCond = {};
    if (minWei !== undefined) {
      priceCond.$gte = Number((minWei + GWEI - 1n) / GWEI);
    }
    if (maxWei !== undefined) {
      priceCond.$lte = Number(maxWei / GWEI);
    }
    postMatch['listing.priceGwei'] = priceCond;
  }

  const pipeline = [{ $match: initialMatch }, ...nftJoinStages(lockedSellers, verifiedSellers)];

  const postConditions = [];
  if (Object.keys(postMatch).length > 0) postConditions.push(postMatch);
  if (q !== undefined) postConditions.push(buildSearchFilter(q));

  if (postConditions.length === 1) {
    pipeline.push({ $match: postConditions[0] });
  } else if (postConditions.length > 1) {
    pipeline.push({ $match: { $and: postConditions } });
  }

  pipeline.push(...buildSortStages(sort));

  const rawSkip = (page - 1) * limit;
  const skip = Number.isSafeInteger(rawSkip) && rawSkip <= 1_000_000_000 ? rawSkip : 1_000_000_000;

  pipeline.push({
    $facet: {
      items: [
        { $skip: skip },
        { $limit: limit },
        { $project: { _id: 0, _listings: 0, _lastSales: 0, _hidden: 0, hasListing: 0 } },
      ],
      total: [{ $count: 'count' }],
    },
  });

  const [res] = await db.collection(COLLECTIONS.nfts).aggregate(pipeline).toArray();
  return {
    items: res?.items ?? [],
    total: res?.total?.[0]?.count ?? 0,
  };
}

/**
 * Lấy thông tin chi tiết một NFT; trả về null nếu chưa mint trong bộ sưu tập.
 */
async function findNft(db, config, tokenId) {
  const [lockedSellers, verifiedSellers] = await Promise.all([
    getLockedWalletAddresses(db),
    kycRequired(config) ? getVerifiedWalletAddresses(db) : null,
  ]);
  const pipeline = [
    { $match: { nft: config.myNftAddress, tokenId } },
    { $limit: 1 },
    ...nftJoinStages(lockedSellers, verifiedSellers),
    { $project: { _id: 0, _listings: 0, _lastSales: 0, _hidden: 0 } },
  ];
  const docs = await db.collection(COLLECTIONS.nfts).aggregate(pipeline).toArray();
  return docs[0] ?? null;
}

/**
 * Lấy tất cả NFT của một ví (tối đa 500, sắp theo tokenId tăng dần).
 */
async function findNftsByOwner(db, config, owner) {
  const [lockedSellers, verifiedSellers] = await Promise.all([
    getLockedWalletAddresses(db),
    kycRequired(config) ? getVerifiedWalletAddresses(db) : null,
  ]);
  const pipeline = [
    { $match: { nft: config.myNftAddress, owner } },
    { $sort: { tokenId: 1 } },
    { $limit: 500 },
    ...nftJoinStages(lockedSellers, verifiedSellers),
    { $project: { _id: 0, _listings: 0, _lastSales: 0, _hidden: 0 } },
  ];
  return db.collection(COLLECTIONS.nfts).aggregate(pipeline).toArray();
}

/**
 * Truy vấn sự kiện hoạt động (lịch sử token hoặc toàn sàn), loại Transfer thuộc giao dịch bán.
 */
function buildActivityPipeline(config, { tokenId, type, address, beforeBlock, afterPos, order = 'desc', limit }) {
  const match = { nft: config.myNftAddress };
  if (tokenId !== undefined) match.tokenId = tokenId;
  if (beforeBlock !== undefined) match.blockNumber = { $lt: beforeBlock };
  if (afterPos !== undefined) match.pos = { $gt: afterPos };

  switch (type) {
    case 'mint':
      match.event = 'Transfer';
      match.from = ZERO_ADDRESS;
      break;
    case 'list':
      match.event = 'ItemListed';
      break;
    case 'cancel':
      match.event = 'ListingCancelled';
      break;
    case 'sale':
      match.event = 'ItemSold';
      break;
    case 'transfer':
      match.event = 'Transfer';
      match.from = { $ne: ZERO_ADDRESS };
      break;
    default:
      match.event = { $in: ACTIVITY_EVENTS };
      break;
  }

  const pipeline = [{ $match: match }];

  if (address !== undefined) {
    // Mint không có trường from trong ActivityEvent nên không khớp from = 0x0.
    const fromMatch =
      address === ZERO_ADDRESS
        ? { from: address, $nor: [{ event: 'Transfer', from: ZERO_ADDRESS }] }
        : { from: address };
    pipeline.push({ $match: { $or: [fromMatch, { to: address }] } });
  }

  pipeline.push(
    { $sort: { pos: order === 'asc' ? 1 : -1 } },
    {
      $lookup: {
        from: COLLECTIONS.events,
        let: { txHash: '$txHash' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$txHash', '$$txHash'] },
                  { $eq: ['$event', 'ItemSold'] },
                  { $eq: ['$nft', config.myNftAddress] },
                ],
              },
            },
          },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: '_soldInTx',
      },
    },
    {
      $match: {
        $nor: [
          {
            event: 'Transfer',
            from: { $ne: ZERO_ADDRESS },
            '_soldInTx.0': { $exists: true },
          },
        ],
      },
    },
    { $limit: limit },
    { $project: { _id: 0, _soldInTx: 0 } },
  );

  return pipeline;
}

async function findHistory(db, config, tokenId, limit = 50) {
  const pipeline = buildActivityPipeline(config, { tokenId, limit });
  return db.collection(COLLECTIONS.events).aggregate(pipeline).toArray();
}

async function findActivity(db, config, { type, address, beforeBlock, limit = 50 } = {}) {
  const pipeline = buildActivityPipeline(config, { type, address, beforeBlock, limit });
  return db.collection(COLLECTIONS.events).aggregate(pipeline).toArray();
}

/**
 * Lấy sự kiện hoạt động mới hơn afterPos, sắp theo pos tăng dần để phát qua SSE.
 */
async function findActivitySince(db, config, afterPos, limit = 200) {
  const pipeline = buildActivityPipeline(config, { afterPos, order: 'asc', limit });
  return db.collection(COLLECTIONS.events).aggregate(pipeline).toArray();
}

/**
 * Lấy pos lớn nhất trong events của bộ sưu tập; không có thì trả về 0.
 */
async function getLatestEventPos(db, config) {
  const doc = await db
    .collection(COLLECTIONS.events)
    .findOne({ nft: config.myNftAddress }, { sort: { pos: -1 }, projection: { _id: 0, pos: 1 } });
  return doc?.pos ?? 0;
}

/**
 * Thống kê tổng quan của sàn và bộ sưu tập.
 */
async function getStats(db, config) {
  const [hiddenDocs, lockedList, verifiedList] = await Promise.all([
    db
      .collection(COLLECTIONS.hiddenNfts)
      .find({ nft: config.myNftAddress }, { projection: { _id: 0, tokenId: 1 } })
      .toArray(),
    getLockedWalletAddresses(db),
    kycRequired(config) ? getVerifiedWalletAddresses(db) : null,
  ]);
  const hiddenIds = new Set(hiddenDocs.map((d) => d.tokenId));
  const lockedSellers = new Set(lockedList);
  const verifiedSellers = verifiedList ? new Set(verifiedList) : null;

  const listingCursor = db.collection(COLLECTIONS.listings).aggregate([
    { $match: { nft: config.myNftAddress, active: true } },
    {
      $lookup: {
        from: COLLECTIONS.nfts,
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
          { $project: { _id: 0, owner: 1 } },
        ],
        as: '_nfts',
      },
    },
    {
      $project: {
        _id: 0,
        tokenId: 1,
        seller: 1,
        priceWei: 1,
        priceGwei: 1,
        nftOwner: { $arrayElemAt: ['$_nfts.owner', 0] },
      },
    },
  ]);

  let activeListings = 0;
  let staleListings = 0;
  let floorGwei = null;
  let floorWei = null;

  for await (const doc of listingCursor) {
    if (hiddenIds.has(doc.tokenId)) continue;
    if (doc.seller && doc.seller === doc.nftOwner) {
      const sellerLower = doc.seller.toLowerCase();
      if (lockedSellers.has(sellerLower)) continue;
      if (verifiedSellers && !verifiedSellers.has(sellerLower)) continue;
      activeListings += 1;
      if (
        floorGwei === null ||
        doc.priceGwei < floorGwei ||
        (doc.priceGwei === floorGwei && BigInt(doc.priceWei) < BigInt(floorWei))
      ) {
        floorGwei = doc.priceGwei;
        floorWei = doc.priceWei;
      }
    } else {
      staleListings += 1;
    }
  }

  let volume = 0n;
  let salesCount = 0;
  const salesCursor = db
    .collection(COLLECTIONS.events)
    .find({ nft: config.myNftAddress, event: 'ItemSold' }, { projection: { _id: 0, priceWei: 1 } });

  for await (const ev of salesCursor) {
    salesCount += 1;
    if (ev.priceWei != null) {
      volume += BigInt(ev.priceWei);
    }
  }

  const [totalMinted, marketState, syncedToBlock] = await Promise.all([
    db.collection(COLLECTIONS.nfts).countDocuments({ nft: config.myNftAddress }),
    db.collection(COLLECTIONS.chainState).findOne({ _id: 'market' }),
    getSyncedToBlock(db),
  ]);

  return {
    activeListings,
    staleListings,
    floorWei,
    volumeWei: volume.toString(),
    salesCount,
    totalMinted,
    feeBps: marketState?.feeBps ?? null,
    accumulatedFeesWei: marketState?.accumulatedFeesWei ?? null,
    paused: marketState?.paused ?? null,
    owner: marketState?.owner ?? null,
    syncedToBlock,
  };
}

/**
 * Sự kiện quản trị sàn (FeeUpdated, FeesWithdrawn, Paused, Unpaused), mới nhất trước.
 */
async function findMarketEvents(db, config, limit = 20) {
  const filter = { event: { $in: MARKET_EVENTS } };
  if (config.marketAddress) {
    filter.$or = [{ contract: config.marketAddress }, { contract: { $exists: false } }];
  }
  return db
    .collection(COLLECTIONS.events)
    .find(filter, { projection: { _id: 0 } })
    .sort({ pos: -1 })
    .limit(limit)
    .toArray();
}

module.exports = {
  getSyncedToBlock,
  findNfts,
  findNft,
  findNftsByOwner,
  findHistory,
  findActivity,
  findActivitySince,
  getLatestEventPos,
  getStats,
  findMarketEvents,
};
