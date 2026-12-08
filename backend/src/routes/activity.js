'use strict';

const express = require('express');
const { parseQuery, intInRange, address, oneOf } = require('../api/validate');
const { toActivityEvent } = require('../api/format');
const { findActivity } = require('../api/queries');

const ACTIVITY_SPEC = {
  type: oneOf(['mint', 'list', 'cancel', 'sale', 'transfer']),
  address: address(),
  beforeBlock: intInRange(0, Number.MAX_SAFE_INTEGER),
  limit: intInRange(1, 100),
};

function createActivityRouter({ db, config }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const q = parseQuery(req.query, ACTIVITY_SPEC);
    const events = await findActivity(db, config, { ...q, limit: q.limit ?? 50 });
    res.json(events.map(toActivityEvent).filter(Boolean));
  });

  return router;
}

module.exports = createActivityRouter;
