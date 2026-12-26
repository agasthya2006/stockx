'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { NaiveMatchingEngine } = require('../algorithms/naiveEngine');
const { OptimizedMatchingEngine } = require('../algorithms/optimizedEngine');

/**
 * Deterministic LCG PRNG so parity tests are 100% reproducible across runs.
 */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('Differential Parity: Naive and Optimized produce identical trades, order books, cancellations, and stats across 3,000 events', () => {
  const symbols = ['RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'WIPRO'];
  const basePrices = {
    RELIANCE: 245000,
    TCS: 350000,
    INFY: 150000,
    HDFCBANK: 168000,
    ICICIBANK: 112000,
    WIPRO: 46000,
  };
  const traders = ['Aarav', 'Priya', 'Rohan', 'Meera', 'Vikram', 'Ananya'];

  const rng = createRng(42069);
  const naive = new NaiveMatchingEngine();
  const optimized = new OptimizedMatchingEngine();

  const placedIds = [];
  const cancelResultsNaive = [];
  const cancelResultsOptimized = [];
  let nextOrderNum = 1;

  for (let i = 1; i <= 3000; i += 1) {
    const roll = rng();

    if (roll < 0.18 && placedIds.length > 0) {
      // Cancel a previously placed order (mix of active, filled, and repeated cancels).
      const targetId = placedIds[Math.floor(rng() * placedIds.length)];
      const cn = naive.cancelOrder(targetId);
      const co = optimized.cancelOrder(targetId);
      cancelResultsNaive.push(cn);
      cancelResultsOptimized.push(co);
    } else {
      const symbol = symbols[Math.floor(rng() * symbols.length)];
      const side = rng() < 0.5 ? 'BUY' : 'SELL';
      const base = basePrices[symbol];
      // Cluster tightly around base price with occasional wide moves so FIFO queues,
      // partial fills, multi-level sweeps, and empty-level deletions all trigger heavily.
      const offsetTicks = Math.floor((rng() - 0.5) * 30) * 10;
      const price = Math.max(100, base + offsetTicks);
      const quantity = rng() < 0.15 ? 50 + Math.floor(rng() * 150) : 1 + Math.floor(rng() * 25);
      const orderId = `EVT-${nextOrderNum}`;
      nextOrderNum += 1;
      const traderId = traders[Math.floor(rng() * traders.length)];

      const event = { orderId, symbol, side, price, quantity, traderId, timestamp: 1700000000000 + i };
      placedIds.push(orderId);

      const rn = naive.placeOrder(event);
      const ro = optimized.placeOrder(event);
      assert.deepEqual(ro, rn, `Mismatch at event #${i} (${orderId})`);
    }

    // Periodically validate internal AVL tree, doubly linked list, and Hash Map integrity.
    if (i % 150 === 0 || i === 3000) {
      assert.deepEqual(optimized.validateIntegrity(), { valid: true }, `Integrity failed at event #${i}`);
    }
  }

  // Verify 100% identical cancellation outcomes.
  assert.deepEqual(cancelResultsOptimized, cancelResultsNaive);

  // Verify 100% identical trade logs.
  assert.deepEqual(optimized.getTrades(), naive.getTrades());
  assert.ok(naive.getTrades().length > 500, 'Expected substantial trade volume for meaningful parity check');

  // Verify 100% identical aggregated and detailed FIFO order books for every symbol.
  assert.deepEqual(optimized.getSymbols(), naive.getSymbols());
  for (const symbol of symbols) {
    assert.deepEqual(optimized.getOrderBook(symbol), naive.getOrderBook(symbol), `Aggregated book mismatch for ${symbol}`);
    assert.deepEqual(
      optimized.getDetailedOrderBook(symbol),
      naive.getDetailedOrderBook(symbol),
      `Detailed FIFO book mismatch for ${symbol}`
    );
  }

  // Verify 100% identical remaining quantities and final statuses for every order.
  for (const id of placedIds) {
    assert.deepEqual(optimized.getOrder(id), naive.getOrder(id), `Order state mismatch for ${id}`);
  }

  // Verify 100% identical aggregate statistics.
  assert.deepEqual(optimized.getStats(), naive.getStats());
});
