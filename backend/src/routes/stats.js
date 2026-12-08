'use strict';

const express = require('express');
const { parseQuery } = require('../api/validate');
const { getStats } = require('../api/queries');

function createStatsRouter({ db, config }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    parseQuery(req.query, {});
    const stats = await getStats(db, config);
    res.json(stats);
  });

  return router;
}

module.exports = createStatsRouter;
