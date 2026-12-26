'use strict';

const express = require('express');

/**
 * Creates routes for executed trade history.
 * @param {import('../services/matchingService').MatchingService} matchingService
 */
function createTradeRoutes(matchingService) {
  const router = express.Router();

  // GET /api/trades – Get all executed trades across symbols.
  router.get('/trades', (req, res, next) => {
    try {
      const trades = matchingService.getTrades();
      res.json({ trades, count: trades.length });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/trades/:symbol – Get executed trades for a specific symbol.
  router.get('/trades/:symbol', (req, res, next) => {
    try {
      const trades = matchingService.getTrades(req.params.symbol);
      res.json({ symbol: req.params.symbol.trim().toUpperCase(), trades, count: trades.length });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createTradeRoutes };
