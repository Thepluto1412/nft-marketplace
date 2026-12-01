'use strict';

// Ghi một sự kiện vào CSDL. Quy tắc quan trọng nhất: chỉ cập nhật nfts/listings khi
// event được chèn MỚI vào bảng events. Nhờ vậy quét lại một đoạn block đã xử lý
// (chạy lại indexer, mất điện giữa chừng) không làm sai trạng thái.

const { parseMetadata } = require('./metadata');

const ZERO = '0x0000000000000000000000000000000000000000';

function createApplier(db) {
  const insertEvent = db.prepare(`
    INSERT OR IGNORE INTO events
      (block_number, block_time, tx_hash, log_index, contract, event_name,
       nft_address, token_id, from_address, to_address, price_wei, price_gwei, args_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  // Transfer: cập nhật chủ sở hữu. Lần mint (from = 0x0) thì ghi thêm block và tx mint.
  const upsertOwner = db.prepare(`
    INSERT INTO nfts (nft_address, token_id, owner, minted_block, minted_tx, updated_block)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (nft_address, token_id) DO UPDATE SET
      owner = excluded.owner,
      updated_block = excluded.updated_block,
      minted_block = COALESCE(nfts.minted_block, excluded.minted_block),
      minted_tx = COALESCE(nfts.minted_tx, excluded.minted_tx)`);

  // NFTMinted: ghi tokenURI và metadata. Không đổi owner nếu dòng đã có (Transfer đã ghi).
  const upsertUri = db.prepare(`
    INSERT INTO nfts (nft_address, token_id, owner, token_uri, name, description,
                      minted_block, minted_tx, updated_block)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (nft_address, token_id) DO UPDATE SET
      token_uri = excluded.token_uri,
      name = excluded.name,
      description = excluded.description`);

  // ItemListed ghi đè: contract cho phép chủ mới niêm yết đè listing cũ của chủ trước.
  const upsertListing = db.prepare(`
    INSERT INTO listings (nft_address, token_id, seller, price_wei, price_gwei, listed_block, listed_tx)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (nft_address, token_id) DO UPDATE SET
      seller = excluded.seller,
      price_wei = excluded.price_wei,
      price_gwei = excluded.price_gwei,
      listed_block = excluded.listed_block,
      listed_tx = excluded.listed_tx`);

  const deleteListing = db.prepare('DELETE FROM listings WHERE nft_address = ? AND token_id = ?');

  /** Trả về true nếu event mới được chèn (và đã cập nhật trạng thái). */
  function apply(ev, blockTime) {
    const res = insertEvent.run(
      ev.blockNumber, blockTime ?? null, ev.txHash, ev.logIndex, ev.contract, ev.name,
      ev.nftAddress, ev.tokenId, ev.from, ev.to, ev.priceWei, ev.priceGwei, ev.argsJson,
    );
    if (res.changes === 0) return false;

    switch (ev.name) {
      case 'Transfer': {
        const isMint = ev.from === ZERO;
        upsertOwner.run(
          ev.nftAddress, ev.tokenId, ev.to,
          isMint ? ev.blockNumber : null, isMint ? ev.txHash : null, ev.blockNumber,
        );
        break;
      }
      case 'NFTMinted': {
        const meta = parseMetadata(ev.tokenUri);
        upsertUri.run(
          ev.nftAddress, ev.tokenId, ev.to, ev.tokenUri, meta.name, meta.description,
          ev.blockNumber, ev.txHash, ev.blockNumber,
        );
        break;
      }
      case 'ItemListed':
        upsertListing.run(ev.nftAddress, ev.tokenId, ev.from, ev.priceWei, ev.priceGwei, ev.blockNumber, ev.txHash);
        break;
      case 'ListingCancelled':
      case 'ItemSold':
        deleteListing.run(ev.nftAddress, ev.tokenId);
        break;
      default:
        break;
    }
    return true;
  }

  return { apply };
}

module.exports = { createApplier };
