'use strict';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/**
 * Định dạng tên lô từ tokenId (ví dụ 3 -> "Lot 004").
 */
function formatLot(tokenId) {
  return `Lot ${String(tokenId + 1).padStart(3, '0')}`;
}

function toTimestamp(blockTime) {
  if (blockTime == null) return null;
  const ms = blockTime instanceof Date ? blockTime.getTime() : new Date(blockTime).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * Chuyển document NFT đã ghép listing + lastSale sang NftItem theo docs/API.md.
 */
function toNftItem(doc) {
  const isHidden = Boolean(doc.hidden);
  const item = {
    tokenId: doc.tokenId,
    lot: formatLot(doc.tokenId),
    owner: doc.owner ?? null,
    tokenURI: isHidden ? null : (doc.tokenUri ?? null),
    name: isHidden ? null : (doc.name ?? null),
    description: isHidden ? null : (doc.description ?? null),
    category: isHidden ? null : (doc.category ?? 'khac'),
    listing: doc.listing
      ? {
          seller: doc.listing.seller,
          priceWei: doc.listing.priceWei,
          status:
            doc.listingStatus ||
            (doc.listing.seller === doc.owner ? 'active' : 'stale'),
          listedAtBlock: doc.listing.listedBlock,
          txHash: doc.listing.listedTx,
        }
      : null,
  };

  if (doc.lastSale) {
    item.lastSale = {
      priceWei: doc.lastSale.priceWei,
      block: doc.lastSale.blockNumber,
    };
  }

  if (isHidden) {
    item.hidden = {
      reason: doc.hidden.reason,
      hiddenAt:
        doc.hidden.hiddenAt instanceof Date
          ? doc.hidden.hiddenAt.toISOString()
          : new Date(doc.hidden.hiddenAt).toISOString(),
    };
  }
  return item;
}

/**
 * Chuyển document event sang ActivityEvent, bỏ các trường "không có".
 */
function toActivityEvent(ev) {
  const tail = {
    txHash: ev.txHash,
    block: ev.blockNumber,
    logIndex: ev.logIndex,
    timestamp: toTimestamp(ev.blockTime),
  };

  switch (ev.event) {
    case 'Transfer':
      if (ev.from === ZERO_ADDRESS) {
        return { type: 'mint', tokenId: ev.tokenId, to: ev.to, ...tail };
      }
      return { type: 'transfer', tokenId: ev.tokenId, from: ev.from, to: ev.to, ...tail };
    case 'ItemListed':
      return {
        type: 'list',
        tokenId: ev.tokenId,
        from: ev.from,
        priceWei: ev.priceWei,
        ...tail,
      };
    case 'ListingCancelled':
      return { type: 'cancel', tokenId: ev.tokenId, from: ev.from, ...tail };
    case 'ItemSold':
      return {
        type: 'sale',
        tokenId: ev.tokenId,
        from: ev.from,
        to: ev.to,
        priceWei: ev.priceWei,
        ...tail,
      };
    default:
      return null;
  }
}

/**
 * Chuyển document sự kiện quản trị sàn sang MarketEvent.
 */
function toMarketEvent(ev) {
  const args = ev.args || {};
  const out = {
    name: ev.event,
    blockNumber: ev.blockNumber,
    txHash: ev.txHash,
    logIndex: ev.logIndex,
    timestamp: toTimestamp(ev.blockTime),
  };

  switch (ev.event) {
    case 'FeeUpdated':
      out.newFeeBps = Number(args.newFeeBps);
      break;
    case 'FeesWithdrawn': {
      const to = args.to ?? ev.to;
      out.to = to ? String(to).toLowerCase() : null;
      const amount = args.amountWei ?? args.amount;
      out.amountWei = amount != null ? String(amount) : '0';
      break;
    }
    case 'Paused':
    case 'Unpaused':
      out.account = args.account ? String(args.account).toLowerCase() : null;
      break;
    default:
      break;
  }
  return out;
}

module.exports = { ZERO_ADDRESS, formatLot, toNftItem, toActivityEvent, toMarketEvent };
