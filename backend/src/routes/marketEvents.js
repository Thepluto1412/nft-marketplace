'use strict';

const express = require('express');
const { parseQuery, intInRange } = require('../api/validate');
const { toMarketEvent } = require('../api/format');
const { findMarketEvents } = require('../api/queries');

const MARKET_EVENTS_SPEC = {
  limit: intInRange(1, 100),
};

function createMarketEventsRouter({ db, config }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { limit = 20 } = parseQuery(req.query, MARKET_EVENTS_SPEC);
    const events = await findMarketEvents(db, config, limit);
    res.json(events.map(toMarketEvent));
  });

  return router;
}

module.exports = createMarketEventsRouter;
