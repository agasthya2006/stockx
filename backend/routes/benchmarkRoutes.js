'use strict';

const express = require('express');

/**
 * Creates routes for executing and retrieving algorithm benchmarks.
 * @param {import('../services/benchmarkService').BenchmarkService} benchmarkService
 */
function createBenchmarkRoutes(benchmarkService) {
  const router = express.Router();

  // POST /api/benchmark/run – Execute benchmark suite.
  router.post('/benchmark/run', async (req, res, next) => {
    try {
      const result = await benchmarkService.run(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/benchmark/results – Retrieve saved benchmark results (latest per size + optional history).
  router.get('/benchmark/results', (req, res, next) => {
    try {
      const results = benchmarkService.getResults();
      const response = { results, count: results.length };
      if (req.query.history === 'true' && typeof benchmarkService.getHistory === 'function') {
        response.history = benchmarkService.getHistory(50);
      }
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createBenchmarkRoutes };
