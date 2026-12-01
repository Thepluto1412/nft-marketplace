'use strict';

// Giải mã log thô từ RPC thành một object sự kiện thống nhất, khớp các trường của collection events.

const { Interface } = require('ethers');
const { MY_NFT_ABI, MARKETPLACE_ABI } = require('../chain/abi');

const nftIface = new Interface(MY_NFT_ABI);
const marketIface = new Interface(MARKETPLACE_ABI);
const GWEI = 10n ** 9n;

function toSafeNumber(value, field) {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    throw new Error(`${field} vượt quá số nguyên an toàn của JavaScript: ${value}`);
  }
  return n;
}

const lower = (addr) => (addr ? String(addr).toLowerCase() : null);

// Chuyển toàn bộ tham số event sang object thường (bigint → chuỗi, địa chỉ → chữ thường).
function argsToObject(desc) {
  const out = {};
  desc.fragment.inputs.forEach((input, i) => {
    const v = desc.args[i];
    if (typeof v === 'bigint') out[input.name] = v.toString();
    else if (input.type === 'address') out[input.name] = lower(v);
    else out[input.name] = v;
  });
  return out;
}

/**
 * Trả về null nếu log không thuộc 2 contract của dự án hoặc là event không có trong
 * ABI rút gọn (ví dụ Approval, MetadataUpdate): những event đó không ảnh hưởng dữ liệu.
 */
function decodeLog(log, { myNftAddress, marketAddress }) {
  const address = lower(log.address);
  let iface;
  if (address === myNftAddress) iface = nftIface;
  else if (address === marketAddress) iface = marketIface;
  else return null;

  const desc = iface.parseLog({ topics: log.topics, data: log.data });
  if (!desc) return null;
  const a = desc.args;

  const ev = {
    blockNumber: log.blockNumber,
    txHash: lower(log.transactionHash),
    logIndex: log.index,
    contract: address,
    name: desc.name,
    nftAddress: null,
    tokenId: null,
    from: null,
    to: null,
    priceWei: null,
    priceGwei: null,
    tokenUri: null,
    args: argsToObject(desc),
  };

  switch (desc.name) {
    case 'Transfer':
      ev.nftAddress = address;
      ev.tokenId = toSafeNumber(a.tokenId, 'tokenId');
      ev.from = lower(a.from);
      ev.to = lower(a.to);
      break;
    case 'NFTMinted':
      ev.nftAddress = address;
      ev.tokenId = toSafeNumber(a.tokenId, 'tokenId');
      ev.to = lower(a.to);
      ev.tokenUri = a.tokenURI;
      break;
    case 'ItemListed':
    case 'ListingCancelled':
      ev.nftAddress = lower(a.nft);
      ev.tokenId = toSafeNumber(a.tokenId, 'tokenId');
      ev.from = lower(a.seller);
      break;
    case 'ItemSold':
      ev.nftAddress = lower(a.nft);
      ev.tokenId = toSafeNumber(a.tokenId, 'tokenId');
      ev.from = lower(a.seller);
      ev.to = lower(a.buyer);
      break;
    case 'ProceedsWithdrawn':
      ev.to = lower(a.seller);
      break;
    case 'FeesWithdrawn':
      ev.to = lower(a.to);
      break;
    default:
      // FeeUpdated, Paused, Unpaused: chỉ lưu nhật ký.
      break;
  }

  if (desc.name === 'ItemListed' || desc.name === 'ItemSold') {
    ev.priceWei = a.price.toString();
    // Làm tròn xuống tới gwei: chỉ dùng để lọc và sắp xếp, giá chính xác nằm ở priceWei.
    ev.priceGwei = toSafeNumber(a.price / GWEI, 'price_gwei');
  }
  return ev;
}

module.exports = { decodeLog, nftIface, marketIface };
