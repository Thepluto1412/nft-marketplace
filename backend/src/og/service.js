'use strict';

const crypto = require('node:crypto');
const { COLLECTIONS } = require('../db');
const { checkSvg } = require('./svgCheck');
const { extractEmbeddedSvg } = require('./image');
const { defaultCardSvg, itemCardSvg } = require('./card');

const MAX_IMAGE_CACHE = 64;
const MAX_ERROR_CACHE = 256;
const ERROR_TTL_MS = 10 * 60 * 1000;

/**
 * Dịch vụ tạo và lưu đệm ảnh thẻ chia sẻ OG cho trang chung và từng NFT.
 */
function createOgService({ db, config, getRenderer }) {
  let cachedDefaultPng = null;
  let defaultPromise = null;
  const imageCache = new Map();
  const errorCache = new Map();

  function setImageCache(key, png) {
    if (imageCache.has(key)) {
      imageCache.delete(key);
    } else if (imageCache.size >= MAX_IMAGE_CACHE) {
      const oldestKey = imageCache.keys().next().value;
      imageCache.delete(oldestKey);
    }
    imageCache.set(key, png);
  }

  function setErrorCache(key) {
    if (errorCache.has(key)) {
      errorCache.delete(key);
    } else if (errorCache.size >= MAX_ERROR_CACHE) {
      const oldestKey = errorCache.keys().next().value;
      errorCache.delete(oldestKey);
    }
    errorCache.set(key, Date.now());
  }

  async function defaultPng() {
    if (cachedDefaultPng) return cachedDefaultPng;
    if (!defaultPromise) {
      defaultPromise = (async () => {
        try {
          const renderer = getRenderer();
          const result = await renderer.render(defaultCardSvg(), { priority: true });
          if (!result.ok) {
            throw new Error('Không vẽ được thẻ chung');
          }
          cachedDefaultPng = result.png;
          return cachedDefaultPng;
        } finally {
          defaultPromise = null;
        }
      })();
    }
    return defaultPromise;
  }

  async function itemPng(tokenId) {
    const doc = await db.collection(COLLECTIONS.nfts).findOne(
      { nft: config.myNftAddress, tokenId },
      { projection: { _id: 0, tokenId: 1, tokenUri: 1 } },
    );
    if (!doc) return null;

    const hiddenDoc = await db.collection(COLLECTIONS.hiddenNfts).findOne(
      { nft: config.myNftAddress, tokenId },
      { projection: { _id: 1 } },
    );
    if (hiddenDoc) {
      return { png: await defaultPng(), maxAge: 60 };
    }

    const svg = extractEmbeddedSvg(doc.tokenUri);
    if (!svg || !checkSvg(svg)) {
      return { png: await defaultPng(), maxAge: 60 };
    }

    const key = crypto.createHash('sha256').update(svg, 'utf8').digest('hex');

    const failedAt = errorCache.get(key);
    if (failedAt !== undefined) {
      if (Date.now() - failedAt < ERROR_TTL_MS) {
        return { png: await defaultPng(), maxAge: 60 };
      }
      errorCache.delete(key);
    }

    if (imageCache.has(key)) {
      const png = imageCache.get(key);
      imageCache.delete(key);
      imageCache.set(key, png);
      return { png, maxAge: 600 };
    }

    const result = await getRenderer().render(itemCardSvg(svg));
    if (result.ok) {
      setImageCache(key, result.png);
      return { png: result.png, maxAge: 600 };
    }

    if (result.reason === 'failed') {
      setErrorCache(key);
    }
    return { png: await defaultPng(), maxAge: 60 };
  }

  return { defaultPng, itemPng };
}

module.exports = { createOgService };
