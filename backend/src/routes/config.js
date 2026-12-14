'use strict';

const express = require('express');
const { COLLECTIONS } = require('../db');
const { parseQuery } = require('../api/validate');
const { FEATURE_NAMES } = require('../security/parseEnv');

const IMPLEMENTED_FEATURES = Object.freeze({
  liveEvents: true,
  walletLogin: true,
  passwordLogin: true,
  support: true,
  reports: true,
  kyc: true,
  email: true,
  oauthLogin: true,
  fiatSandbox: true,
});

const DEFAULT_FAUCETS = Object.freeze([
  Object.freeze({
    name: 'Google Cloud',
    url: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia',
  }),
  Object.freeze({
    name: 'Alchemy',
    url: 'https://www.alchemy.com/faucets/ethereum-sepolia',
  }),
]);

/**
 * Router GET /api/config trả cấu hình lúc chạy cho frontend (không kèm bí mật).
 */
function createConfigRouter({ db, config }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    parseQuery(req.query, {});

    const [chainDoc, modeDoc, syncDoc] = await Promise.all([
      db
        .collection(COLLECTIONS.chainState)
        .findOne({ _id: 'market' }, { projection: { paused: 1, feeBps: 1 } }),
      db.collection(COLLECTIONS.settings).findOne({ _id: 'mode' }, { projection: { value: 1 } }),
      db.collection(COLLECTIONS.syncState).findOne({ _id: 'main' }, { projection: { lastBlock: 1 } }),
    ]);

    const disabled = config.disabledFeatures ?? [];
    const features = {};
    for (const name of FEATURE_NAMES) {
      features[name] = Boolean(IMPLEMENTED_FEATURES[name]) && !disabled.includes(name);
    }

    res.json({
      chainId: config.chainId,
      network: config.chainId === 11155111 ? 'sepolia' : 'unknown',
      contracts: {
        myNft: String(config.myNftAddress ?? '').toLowerCase(),
        marketplace: String(config.marketAddress ?? '').toLowerCase(),
      },
      startBlock: config.startBlock ?? null,
      contractsVerified: config.contractsVerified === true,
      market: {
        paused: chainDoc?.paused ?? null,
        feeBps: chainDoc?.feeBps ?? null,
      },
      protection: {
        mode: modeDoc?.value ?? config.mode ?? 'IDS',
      },
      faucets: DEFAULT_FAUCETS,
      features,
      email: {
        mode: config.email?.provider === 'resend' ? 'resend' : 'mock',
        simulated: config.email?.provider !== 'resend',
      },
      oauth: {
        google: Boolean(config.oauth?.google?.clientId && config.oauth?.google?.clientSecret),
        github: Boolean(config.oauth?.github?.clientId && config.oauth?.github?.clientSecret),
      },
      captcha:
        config.captchaProvider === 'recaptcha' && config.recaptcha?.siteKey
          ? { provider: 'recaptcha', siteKey: config.recaptcha.siteKey }
          : { provider: 'pow' },
      fiatSandbox: {
        vnpay: Boolean(config.fiat?.vnpay?.tmnCode && config.fiat?.vnpay?.hashSecret),
        momo: Boolean(
          config.fiat?.momo?.partnerCode &&
            config.fiat?.momo?.accessKey &&
            config.fiat?.momo?.secretKey,
        ),
        bankTransfer: Boolean(
          config.fiat?.sepay?.bankBin &&
            config.fiat?.sepay?.accountNumber &&
            config.fiat?.sepay?.accountName &&
            config.fiat?.sepay?.webhookApiKey,
        ),
        vndPerEth: config.fiat?.vndPerEth ?? 80_000_000,
        fulfillmentMode: 'sandbox_hold',
      },
      publicOrigin: config.publicOrigin ?? 'http://localhost:5173',
      syncedToBlock: syncDoc?.lastBlock ?? null,
    });
  });

  return router;
}

module.exports = createConfigRouter;
module.exports.IMPLEMENTED_FEATURES = IMPLEMENTED_FEATURES;
