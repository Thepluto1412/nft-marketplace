'use strict';

// Ghi một sự kiện vào MongoDB và cập nhật trạng thái nfts/listings.
//
// Không dùng transaction. Thay vào đó mọi cập nhật trạng thái đều "có điều kiện vị trí":
// chỉ ghi khi pos của event lớn hơn pos đang lưu. Hệ quả:
//   * Quét lại một đoạn đã xử lý: event cũ có pos nhỏ hơn → không ghi đè gì.
//   * Dừng giữa chừng (event đã lưu nhưng trạng thái chưa cập nhật): lần sau quét lại,
//     trạng thái vẫn được cập nhật vì bước này chạy cho MỌI event, không chỉ event mới.

const { COLLECTIONS, isDuplicateKey } = require('../db');
const { parseMetadata } = require('./metadata');

const ZERO = '0x0000000000000000000000000000000000000000';
const POS_FACTOR = 1_000_000; // logIndex trong một block luôn nhỏ hơn 1 triệu

const positionOf = (ev) => ev.blockNumber * POS_FACTOR + ev.logIndex;

/**
 * Upsert chỉ khi document chưa có hoặc có posField nhỏ hơn pos.
 * Nếu document đã có pos mới hơn, bộ lọc không khớp nên MongoDB thử chèn document mới
 * và vấp unique index (lỗi 11000): đó chính là trường hợp "bỏ qua", không phải lỗi.
 */
async function guardedUpsert(coll, key, posField, pos, fields) {
  try {
    await coll.updateOne(
      { ...key, $or: [{ [posField]: { $lt: pos } }, { [posField]: { $exists: false } }] },
      { $set: { ...fields, [posField]: pos } },
      { upsert: true },
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
}

function createApplier(db) {
  const events = db.collection(COLLECTIONS.events);
  const nfts = db.collection(COLLECTIONS.nfts);
  const listings = db.collection(COLLECTIONS.listings);

  /** Trả về true nếu event mới được lưu lần đầu. */
  async function apply(ev, blockTime) {
    const pos = positionOf(ev);
    const res = await events.updateOne(
      { txHash: ev.txHash, logIndex: ev.logIndex },
      {
        $setOnInsert: {
          blockNumber: ev.blockNumber,
          blockTime: blockTime ?? null,
          pos,
          contract: ev.contract,
          event: ev.name,
          nft: ev.nftAddress,
          tokenId: ev.tokenId,
          from: ev.from,
          to: ev.to,
          priceWei: ev.priceWei,
          priceGwei: ev.priceGwei,
          args: ev.args,
        },
      },
      { upsert: true },
    );
    const isNew = res.upsertedCount === 1;
    const token = { nft: ev.nftAddress, tokenId: ev.tokenId };

    switch (ev.name) {
      case 'Transfer':
        if (ev.from === ZERO) {
          // Thông tin mint không bao giờ đổi nên ghi lại bao nhiêu lần cũng như nhau.
          await nfts.updateOne(token, { $set: { mintedBlock: ev.blockNumber, mintedTx: ev.txHash } }, { upsert: true });
        }
        await guardedUpsert(nfts, token, 'ownerPos', pos, { owner: ev.to, updatedBlock: ev.blockNumber });
        break;
      case 'NFTMinted': {
        const meta = parseMetadata(ev.tokenUri);
        await nfts.updateOne(
          token,
          {
            $set: {
              tokenUri: ev.tokenUri,
              name: meta.name,
              description: meta.description,
              category: meta.category,
            },
          },
          { upsert: true },
        );
        break;
      }
      case 'ItemListed':
        // Ghi đè: contract cho phép chủ mới niêm yết đè listing của chủ trước.
        await guardedUpsert(listings, token, 'pos', pos, {
          active: true,
          seller: ev.from,
          priceWei: ev.priceWei,
          priceGwei: ev.priceGwei,
          listedBlock: ev.blockNumber,
          listedTx: ev.txHash,
        });
        break;
      case 'ListingCancelled':
      case 'ItemSold':
        await guardedUpsert(listings, token, 'pos', pos, { active: false });
        break;
      default:
        break;
    }
    return isNew;
  }

  return { apply };
}

module.exports = { createApplier, positionOf };
