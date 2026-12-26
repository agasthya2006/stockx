'use strict';

const express = require('express');

/**
 * Creates routes for StockX Ask AI live order-book & timing assistant.
 * @param {import('../services/aiAssistantService').AiAssistantService} aiService
 */
function createAiRoutes(aiService) {
  const router = express.Router();

  // GET /api/ai/insights – Live heuristic signals for all 6 NSE stocks + NSE session timing guide.
  router.get('/ai/insights', (req, res, next) => {
    try {
      res.json(aiService.getAllInsights());
    } catch (err) {
      next(err);
    }
  });

  // POST /api/ai/ask – Answer a trading/timing/portfolio/engine query using real live state.
  router.post('/ai/ask', (req, res, next) => {
    try {
      const { question, traderId } = req.body || {};
      const answer = aiService.ask(question, traderId);
      res.json(answer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAiRoutes };
