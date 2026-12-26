'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { runBenchmarkForSize, BENCHMARK_SIZES } = require('../benchmarks/runBenchmark');

const ALLOWED_SIZES = new Set(BENCHMARK_SIZES);
const DEFAULT_RESULTS_FILE = path.join(__dirname, '..', 'benchmarks', 'results.json');

/**
 * Executes real Naive vs Optimized matching engine benchmarks, verifies exact
 * SHA-256 parity across trade logs, order books, remaining quantities, and cancellations,
 * and persists averaged 5-iteration results to SQLite.
 */
class BenchmarkService {
  /**
   * @param {import('./database').StockXDatabase} [db]
   * @param {object} [options]
   * @param {boolean} [options.allowFileFallback=false] - Load committed results.json when DB is empty (e.g. fresh Render deploy).
   */
  constructor(db, options = {}) {
    this.db = db || null;
    this.allowFileFallback = options.allowFileFallback === true;
    this._running = false;
  }

  /**
   * Returns latest stored benchmark result per event size (ordered ascending by eventCount).
   * Falls back to committed benchmarks/results.json when allowFileFallback is enabled and DB is empty.
   */
  getResults() {
    const latestBySize = [];
    if (this.db) {
      for (const size of BENCHMARK_SIZES) {
        const latest = this.db.getLatestBenchmarkByEventCount(size);
        if (latest) latestBySize.push(latest);
      }
    }

    if (latestBySize.length === 0 && this.allowFileFallback && fs.existsSync(DEFAULT_RESULTS_FILE)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(DEFAULT_RESULTS_FILE, 'utf8'));
        if (Array.isArray(parsed.results)) {
          return parsed.results;
        }
      } catch {
        return [];
      }
    }

    return latestBySize;
  }

  getHistory(limit = 50) {
    if (!this.db) return [];
    return this.db.getBenchmarkResults(limit);
  }

  /**
   * Runs benchmarks for one or more requested event counts.
   * @param {object} [params]
   * @param {number} [params.eventCount] - Single size (e.g. 10000).
   * @param {number[]} [params.eventCounts] - Multiple sizes.
   * @param {number} [params.iterations=5] - Runs to average per size (1..10).
   * @param {number} [params.seed=20261226]
   * @param {boolean} [params.includeNaive=true]
   */
  async run(params = {}) {
    if (this._running) {
      const err = new Error('A benchmark run is already in progress. Please wait for it to finish.');
      err.statusCode = 409;
      throw err;
    }

    const iterations = Math.min(10, Math.max(1, Number(params.iterations) || 5));
    const seed = params.seed !== undefined ? Number(params.seed) : 20261226;
    const includeNaive = params.includeNaive !== false;

    let sizes;
    if (Array.isArray(params.eventCounts) && params.eventCounts.length > 0) {
      sizes = params.eventCounts.map(Number);
    } else if (params.eventCount !== undefined) {
      sizes = [Number(params.eventCount)];
    } else {
      sizes = [10_000];
    }

    for (const s of sizes) {
      if (!ALLOWED_SIZES.has(s)) {
        const err = new Error(
          `Invalid eventCount "${s}". Supported sizes: ${BENCHMARK_SIZES.join(', ')}.`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    this._running = true;
    try {
      const executed = [];
      for (const size of sizes) {
        // Yield event loop briefly between sizes so HTTP/Socket.IO remain responsive.
        await new Promise((resolve) => setImmediate(resolve));
        const res = runBenchmarkForSize(size, {
          iterations,
          seed,
          includeNaive,
        });
        const saved = this.db
          ? this.db.saveBenchmarkResult(size, iterations, seed, res)
          : { createdAt: Date.now(), ...res };
        executed.push(saved);
      }

      return {
        executed,
        results: this.getResults(),
      };
    } finally {
      this._running = false;
    }
  }
}

module.exports = { BenchmarkService, BENCHMARK_SIZES };
