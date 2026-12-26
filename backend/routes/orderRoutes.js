'use strict';

const express = require('express');

/**
 * Creates routes for orders, order book snapshots, market quotes, and simulated portfolio.
 * @param {import('../services/matchingService').MatchingService} matchingService
 */
function createOrderRoutes(matchingService) {
  const router = express.Router();

  // POST /api/orders – Place a new BUY or SELL limit order.
  router.post('/orders', (req, res, next) => {
    try {
      const result = matchingService.placeOrder(req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/orders/:id – Cancel an active resting order.
  router.delete('/orders/:id', (req, res, next) => {
    try {
      const result = matchingService.cancelOrder(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/orders – Get active and historical orders (optional filters: symbol, traderId, status, includeSystem).
  router.get('/orders', (req, res, next) => {
    try {
      const orders = matchingService.getOrders({
        symbol: req.query.symbol,
        traderId: req.query.traderId,
        status: req.query.status,
        includeSystem: req.query.includeSystem === 'true',
      });
      res.json({ orders, count: orders.length });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/orderbook/:symbol – Get current aggregated order book snapshot.
  router.get('/orderbook/:symbol', (req, res, next) => {
    try {
      const orderBook = matchingService.getOrderBook(req.params.symbol);
      res.json(orderBook);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/portfolio – Get simulated portfolio, cash, holdings, and transaction history.
  router.get('/portfolio', (req, res, next) => {
    try {
      const portfolio = matchingService.getPortfolio(req.query.traderId);
      res.json(portfolio);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/market/quotes – Live quotes for all 6 NSE stocks + simulated NIFTY 50 / SENSEX summary.
  router.get('/market/quotes', (req, res, next) => {
    try {
      res.json(matchingService.getAllQuotes());
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createOrderRoutes };
