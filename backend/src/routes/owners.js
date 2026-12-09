'use strict';

const express = require('express');
const { parseQuery, parseAddressParam } = require('../api/validate');
const { toNftItem } = require('../api/format');
const { findNftsByOwner } = require('../api/queries');
const { isWalletLocked } = require('../auth/accountLock');
const { isWalletKycVerified, kycRequired } = require('../auth/kyc');

function createOwnersRouter({ db, config }) {
  const router = express.Router();

  router.get('/:address/status', async (req, res) => {
    parseQuery(req.query, {});
    const address = parseAddressParam(req.params.address);

    const [locked, kycVerified] = await Promise.all([
      isWalletLocked(db, address),
      isWalletKycVerified(db, address),
    ]);
    res.json({ address, locked, kycVerified, kycRequired: kycRequired(config) });
  });

  router.get('/:address/nfts', async (req, res) => {
    parseQuery(req.query, {});
    const owner = parseAddressParam(req.params.address);

    const docs = await findNftsByOwner(db, config, owner);
    res.json(docs.map(toNftItem));
  });

  return router;
}

module.exports = createOwnersRouter;
