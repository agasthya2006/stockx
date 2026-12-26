'use strict';

const { STOCK_CATALOG } = require('../config/marketConfig');

const BENCHMARK_SIZES = [10_000, 50_000, 100_000, 500_000, 1_000_000];

/**
 * Fast deterministic PRNG (Mulberry32).
 * Produces reproducible event streams for any given integer seed.
 * @param {number} seed
 * @returns {() => number} Float in [0, 1)
 */
function createSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a deterministic order-event stream matching StockX benchmark specs:
 *  - 40% limit orders that initially rest (wide spread / distinct + clustered price levels)
 *  - 30% marketable orders (crossing spread; includes large sweeps & small partial fills)
 *  - 15% cancellations (targeting previously placed order IDs)
 *  - 15% additional limit orders (near-touch, identical price clustering, mixed sizes)
 *
 * All prices are strictly positive safe integer ticks.
 *
 * @param {number} eventCount - Total number of events to generate.
 * @param {object} [options]
 * @param {number} [options.seed=20261226]
 * @returns {object[]} Array of deterministic events `{ type, orderId, symbol, ... }`
 */
function generateEvents(eventCount, options = {}) {
  const seed = options.seed !== undefined ? Number(options.seed) : 20261226;
  const rng = createSeededRng(seed);
  const events = new Array(eventCount);

  const symbolCount = STOCK_CATALOG.length;
  // Track placed order IDs by simple integer count (`EVT-1` .. `EVT-k`) so we avoid
  // holding massive extra string arrays for 1,000,000-event generation.
  let placedCount = 0;

  // Track a gentle random-walk reference price per symbol so books stay active across runs.
  const refPrices = STOCK_CATALOG.map((s) => s.basePriceTicks);
  const stepSizes = STOCK_CATALOG.map((s) => s.lotStepTicks);

  // Hot price offsets encourage multiple orders at identical price levels (testing FIFO queues)
  // while outer range creates many distinct price levels (testing AVL tree depth & rebalancing).
  const hotLevels = [1, 1, 2, 2, 3, 4, 5, 8, 12, 20];

  for (let i = 0; i < eventCount; i += 1) {
    const roll = rng();
    const timestamp = 1700000000000 + i;

    if (roll >= 0.70 && roll < 0.85 && placedCount > 0) {
      // 15% Cancellations — bias toward recent orders so real active orders get cancelled.
      const windowSize = Math.min(placedCount, 20000);
      const pick =
        rng() < 0.85
          ? placedCount - Math.floor(rng() * windowSize)
          : 1 + Math.floor(rng() * placedCount);
      events[i] = {
        type: 'CANCEL',
        orderId: `EVT-${pick}`,
        timestamp,
      };
      continue;
    }

    placedCount += 1;
    const orderId = `EVT-${placedCount}`;
    const symIdx = Math.floor(rng() * symbolCount);
    const symbol = STOCK_CATALOG[symIdx].symbol;
    const side = rng() < 0.5 ? 'BUY' : 'SELL';
    const step = stepSizes[symIdx];

    // Occasional tiny drift in reference price.
    if ((i & 63) === 0) {
      refPrices[symIdx] += Math.floor((rng() - 0.5) * 4) * step;
      if (refPrices[symIdx] < STOCK_CATALOG[symIdx].basePriceTicks * 0.5) {
        refPrices[symIdx] = STOCK_CATALOG[symIdx].basePriceTicks;
      }
    }
    const ref = refPrices[symIdx];

    let price;
    let quantity;

    if (roll < 0.40) {
      // 40% Limit orders that initially rest (passive side away from touch).
      const bucket = rng();
      const levelOffset =
        bucket < 0.65
          ? hotLevels[Math.floor(rng() * hotLevels.length)]
          : 5 + Math.floor(rng() * 120); // many distinct price levels
      price = side === 'BUY' ? ref - levelOffset * step : ref + levelOffset * step;
      quantity = rng() < 0.2 ? 1 + Math.floor(rng() * 15) : 10 + Math.floor(rng() * 80);
    } else if (roll < 0.70) {
      // 30% Marketable orders (crossing spread aggressively).
      const aggressiveOffset = 1 + Math.floor(rng() * 15);
      price = side === 'BUY' ? ref + aggressiveOffset * step : ref - aggressiveOffset * step;
      const sizeRoll = rng();
      if (sizeRoll < 0.20) {
        // Large sweep order consuming multiple resting orders & levels.
        quantity = 120 + Math.floor(rng() * 380);
      } else if (sizeRoll < 0.55) {
        // Small order producing partial fills on resting orders.
        quantity = 1 + Math.floor(rng() * 12);
      } else {
        quantity = 15 + Math.floor(rng() * 60);
      }
    } else {
      // 15% Additional limit orders (near the touch; mix of identical prices & fresh levels).
      const nearOffset = Math.floor((rng() - 0.5) * 14);
      price = ref + nearOffset * step;
      quantity = 5 + Math.floor(rng() * 95);
    }

    if (price <= step) {
      price = step * 10;
    }

    events[i] = {
      type: 'PLACE',
      orderId,
      symbol,
      side,
      price,
      quantity,
      traderId: `T${(i % 12) + 1}`,
      timestamp,
    };
  }

  return events;
}

module.exports = { generateEvents, createSeededRng, BENCHMARK_SIZES };
