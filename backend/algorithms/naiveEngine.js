'use strict';

/**
 * Naive Price-Time Priority Matching Engine (Baseline Implementation).
 *
 * Uses plain JavaScript arrays to store resting orders per symbol and side.
 * Intentionally avoids trees, linked lists, and order-ID hash maps so it serves
 * as a clear O(N) algorithmic baseline against OptimizedMatchingEngine.
 *
 * Time complexity (N = resting orders on the side):
 *  - Finding best compatible resting order: O(N) linear scan per fill
 *  - Removing filled resting order: O(N) array splice
 *  - Inserting resting order: O(1) array push
 *  - Cancelling order by ID: O(N) scan across books + O(N) array splice
 *
 * All prices are strictly positive safe integer ticks (e.g., 1 INR = 100 paise ticks).
 * This module is completely independent of OptimizedMatchingEngine.
 */
class NaiveMatchingEngine {
  /**
   * @param {object} [options]
   * @param {boolean} [options.recordTrades=true] - Whether to retain full trade history array.
   * @param {boolean} [options.skipDuplicateCheck=false] - Benchmark-only flag when caller guarantees unique IDs.
   */
  constructor(options = {}) {
    this.recordTrades = options.recordTrades !== false;
    this.skipDuplicateCheck = options.skipDuplicateCheck === true;
    this.reset();
  }

  /**
   * Resets all order books, orders, trades, counters, and metrics.
   */
  reset() {
    /** @type {Object<string, { bids: object[], asks: object[] }>} */
    this.books = Object.create(null);
    /** @type {object[]} */
    this.orders = [];
    /** @type {object[]} */
    this.trades = [];

    this._orderSeq = 0;
    this._tradeSeq = 0;
    this._sequence = 0;

    this.stats = {
      totalOrders: 0,
      activeRestingOrders: 0,
      maxActiveRestingOrders: 0,
      executedTrades: 0,
      partialFills: 0,
      cancellations: 0,
    };
  }

  /**
   * Retrieves or creates the BUY/SELL arrays for a stock symbol.
   * @param {string} symbol
   */
  _getOrCreateBook(symbol) {
    if (!this.books[symbol]) {
      this.books[symbol] = {
        bids: [],
        asks: [],
      };
    }
    return this.books[symbol];
  }

  /**
   * Validates and normalizes incoming order input.
   * @param {object} input
   */
  _validateOrder(input) {
    if (!input || typeof input !== 'object') {
      throw new Error('Order payload must be an object.');
    }

    if (typeof input.symbol !== 'string' || input.symbol.trim().length === 0) {
      throw new Error('Order symbol must be a non-empty string.');
    }
    const symbol = input.symbol.trim().toUpperCase();

    if (typeof input.side !== 'string') {
      throw new Error('Order side must be BUY or SELL.');
    }
    const side = input.side.trim().toUpperCase();
    if (side !== 'BUY' && side !== 'SELL') {
      throw new Error(`Invalid order side "${input.side}". Expected BUY or SELL.`);
    }

    if (!Number.isSafeInteger(input.price) || input.price <= 0) {
      throw new Error(`Order price must be a positive integer tick. Received: ${input.price}`);
    }

    if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
      throw new Error(`Order quantity must be a positive integer. Received: ${input.quantity}`);
    }

    let orderId;
    if (input.orderId !== undefined && input.orderId !== null) {
      if (typeof input.orderId !== 'string' || input.orderId.trim().length === 0) {
        throw new Error('Provided orderId must be a non-empty string.');
      }
      orderId = input.orderId.trim();
      if (!this.skipDuplicateCheck) {
        // Linear duplicate check to keep naive engine fully independent of hash maps.
        for (let i = 0; i < this.orders.length; i += 1) {
          if (this.orders[i].orderId === orderId) {
            throw new Error(`Duplicate orderId "${orderId}".`);
          }
        }
      }
    } else {
      this._orderSeq += 1;
      orderId = `ORD-${this._orderSeq}`;
    }

    const traderId =
      typeof input.traderId === 'string' && input.traderId.trim().length > 0
        ? input.traderId.trim()
        : 'anonymous';

    const timestamp =
      typeof input.timestamp === 'number' && Number.isFinite(input.timestamp)
        ? input.timestamp
        : Date.now();

    return {
      orderId,
      symbol,
      side,
      price: input.price,
      quantity: input.quantity,
      traderId,
      timestamp,
    };
  }

  /**
   * Scans the opposite-side array linearly to find the best compatible resting order
   * using Price-Time Priority (lowest ASK for BUY, highest BID for SELL, oldest sequence on tie).
   * @param {object[]} oppositeOrders
   * @param {'BUY'|'SELL'} incomingSide
   * @param {number} incomingPrice
   * @returns {number} Index of best resting order, or -1 if none is compatible.
   */
  _findBestOppositeIndex(oppositeOrders, incomingSide, incomingPrice) {
    let bestIndex = -1;
    let bestOrder = null;

    for (let i = 0; i < oppositeOrders.length; i += 1) {
      const candidate = oppositeOrders[i];

      if (incomingSide === 'BUY') {
        // BUY matches SELL when BUY price >= SELL price; prefer lowest SELL price.
        if (candidate.price > incomingPrice) continue;
        if (
          bestOrder === null ||
          candidate.price < bestOrder.price ||
          (candidate.price === bestOrder.price && candidate.sequence < bestOrder.sequence)
        ) {
          bestOrder = candidate;
          bestIndex = i;
        }
      } else {
        // SELL matches BUY when SELL price <= BUY price; prefer highest BUY price.
        if (candidate.price < incomingPrice) continue;
        if (
          bestOrder === null ||
          candidate.price > bestOrder.price ||
          (candidate.price === bestOrder.price && candidate.sequence < bestOrder.sequence)
        ) {
          bestOrder = candidate;
          bestIndex = i;
        }
      }
    }

    return bestIndex;
  }

  /**
   * Places a limit order and executes any compatible matches immediately.
   * @param {object} input
   * @returns {{ order: object, trades: object[], status: string, addedToBook: boolean }}
   */
  placeOrder(input) {
    const valid = this._validateOrder(input);
    const book = this._getOrCreateBook(valid.symbol);

    this._sequence += 1;
    const order = {
      orderId: valid.orderId,
      symbol: valid.symbol,
      side: valid.side,
      price: valid.price,
      originalQuantity: valid.quantity,
      filledQuantity: 0,
      remainingQuantity: valid.quantity,
      cancelledQuantity: 0,
      status: 'OPEN',
      traderId: valid.traderId,
      timestamp: valid.timestamp,
      sequence: this._sequence,
    };

    this.orders.push(order);
    this.stats.totalOrders += 1;

    const oppositeOrders = order.side === 'BUY' ? book.asks : book.bids;
    const sameSideOrders = order.side === 'BUY' ? book.bids : book.asks;
    const executedTrades = [];

    // Match against best compatible resting orders until filled or no match remains.
    while (order.remainingQuantity > 0 && oppositeOrders.length > 0) {
      const bestIdx = this._findBestOppositeIndex(oppositeOrders, order.side, order.price);
      if (bestIdx === -1) {
        break;
      }

      const resting = oppositeOrders[bestIdx];
      const fillQty =
        order.remainingQuantity < resting.remainingQuantity
          ? order.remainingQuantity
          : resting.remainingQuantity;

      // Execution always occurs at the resting (maker) order's price tick.
      const executionPrice = resting.price;

      order.remainingQuantity -= fillQty;
      order.filledQuantity += fillQty;
      resting.remainingQuantity -= fillQty;
      resting.filledQuantity += fillQty;

      resting.status = resting.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';
      order.status = order.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';

      if (order.remainingQuantity > 0 || resting.remainingQuantity > 0) {
        this.stats.partialFills += 1;
      }

      this._tradeSeq += 1;
      const isIncomingBuy = order.side === 'BUY';
      const trade = {
        tradeId: `TRD-${this._tradeSeq}`,
        symbol: order.symbol,
        buyerOrderId: isIncomingBuy ? order.orderId : resting.orderId,
        sellerOrderId: isIncomingBuy ? resting.orderId : order.orderId,
        buyTraderId: isIncomingBuy ? order.traderId : resting.traderId,
        sellTraderId: isIncomingBuy ? resting.traderId : order.traderId,
        price: executionPrice,
        quantity: fillQty,
        timestamp: order.timestamp,
        makerOrderId: resting.orderId,
        takerOrderId: order.orderId,
        makerSide: resting.side,
        takerSide: order.side,
      };

      executedTrades.push(trade);
      if (this.recordTrades) {
        this.trades.push(trade);
      }
      this.stats.executedTrades += 1;

      if (resting.remainingQuantity === 0) {
        oppositeOrders.splice(bestIdx, 1);
        this.stats.activeRestingOrders -= 1;
      }
    }

    let addedToBook = false;
    if (order.remainingQuantity > 0) {
      sameSideOrders.push(order);
      addedToBook = true;
      this.stats.activeRestingOrders += 1;
      if (this.stats.activeRestingOrders > this.stats.maxActiveRestingOrders) {
        this.stats.maxActiveRestingOrders = this.stats.activeRestingOrders;
      }
    }

    return {
      order: { ...order },
      trades: executedTrades,
      status: order.status,
      addedToBook,
    };
  }

  /**
   * Cancels an active resting order by scanning the order book arrays linearly.
   * @param {string} orderId
   * @returns {object}
   */
  cancelOrder(orderId) {
    if (typeof orderId !== 'string' || orderId.trim().length === 0) {
      return { success: false, orderId, reason: 'ORDER_NOT_FOUND' };
    }
    const targetId = orderId.trim();

    // Find the order in historical list to distinguish NOT_FOUND vs ALREADY_FILLED/CANCELLED.
    let targetOrder = null;
    for (let i = 0; i < this.orders.length; i += 1) {
      if (this.orders[i].orderId === targetId) {
        targetOrder = this.orders[i];
        break;
      }
    }

    if (targetOrder === null) {
      return { success: false, orderId: targetId, reason: 'ORDER_NOT_FOUND' };
    }
    if (targetOrder.status === 'FILLED') {
      return { success: false, orderId: targetId, reason: 'ALREADY_FILLED' };
    }
    if (targetOrder.status === 'CANCELLED') {
      return { success: false, orderId: targetId, reason: 'ALREADY_CANCELLED' };
    }

    const book = this.books[targetOrder.symbol];
    const sideArray = targetOrder.side === 'BUY' ? book.bids : book.asks;
    for (let i = 0; i < sideArray.length; i += 1) {
      if (sideArray[i].orderId === targetId) {
        sideArray.splice(i, 1);
        break;
      }
    }

    const cancelledQuantity = targetOrder.remainingQuantity;
    targetOrder.cancelledQuantity = cancelledQuantity;
    targetOrder.remainingQuantity = 0;
    targetOrder.status = 'CANCELLED';

    this.stats.activeRestingOrders -= 1;
    this.stats.cancellations += 1;

    return {
      success: true,
      orderId: targetId,
      symbol: targetOrder.symbol,
      side: targetOrder.side,
      price: targetOrder.price,
      cancelledQuantity,
      order: { ...targetOrder },
    };
  }

  /**
   * Returns a snapshot of an order by ID.
   * @param {string} orderId
   * @returns {object|null}
   */
  getOrder(orderId) {
    for (let i = 0; i < this.orders.length; i += 1) {
      if (this.orders[i].orderId === orderId) {
        return { ...this.orders[i] };
      }
    }
    return null;
  }

  /**
   * Aggregates an array of resting orders into sorted price levels.
   * @param {object[]} orders
   * @param {boolean} descending
   */
  _aggregateLevels(orders, descending) {
    const levelMap = new Map();
    for (let i = 0; i < orders.length; i += 1) {
      const o = orders[i];
      let level = levelMap.get(o.price);
      if (!level) {
        level = { price: o.price, quantity: 0, orderCount: 0 };
        levelMap.set(o.price, level);
      }
      level.quantity += o.remainingQuantity;
      level.orderCount += 1;
    }

    const levels = Array.from(levelMap.values());
    levels.sort((a, b) => (descending ? b.price - a.price : a.price - b.price));
    return levels;
  }

  /**
   * Groups resting orders by price level preserving exact FIFO order at each price.
   * @param {object[]} orders
   * @param {boolean} descending
   */
  _detailedLevels(orders, descending) {
    const levelMap = new Map();
    for (let i = 0; i < orders.length; i += 1) {
      const o = orders[i];
      let group = levelMap.get(o.price);
      if (!group) {
        group = { price: o.price, orders: [] };
        levelMap.set(o.price, group);
      }
      group.orders.push(o);
    }

    const levels = Array.from(levelMap.values());
    levels.sort((a, b) => (descending ? b.price - a.price : a.price - b.price));
    for (let i = 0; i < levels.length; i += 1) {
      levels[i].orders.sort((a, b) => a.sequence - b.sequence);
      levels[i].orders = levels[i].orders.map((o) => ({ ...o }));
    }
    return levels;
  }

  /**
   * Returns aggregated order book snapshot for a symbol.
   * @param {string} symbol
   */
  getOrderBook(symbol) {
    const normalized = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const book = this.books[normalized];
    if (!book) {
      return {
        symbol: normalized,
        bids: [],
        asks: [],
        bestBid: null,
        bestAsk: null,
      };
    }

    const bids = this._aggregateLevels(book.bids, true);
    const asks = this._aggregateLevels(book.asks, false);

    return {
      symbol: normalized,
      bids,
      asks,
      bestBid: bids.length > 0 ? bids[0].price : null,
      bestAsk: asks.length > 0 ? asks[0].price : null,
    };
  }

  /**
   * Returns detailed resting order book with FIFO order queues for parity verification.
   * @param {string} symbol
   */
  getDetailedOrderBook(symbol) {
    const normalized = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const book = this.books[normalized];
    if (!book) {
      return { symbol: normalized, bids: [], asks: [] };
    }
    return {
      symbol: normalized,
      bids: this._detailedLevels(book.bids, true),
      asks: this._detailedLevels(book.asks, false),
    };
  }

  /**
   * Returns executed trades, optionally filtered by symbol.
   * @param {string} [symbol]
   */
  getTrades(symbol) {
    if (!symbol) {
      return this.trades.map((t) => ({ ...t }));
    }
    const normalized = symbol.trim().toUpperCase();
    return this.trades.filter((t) => t.symbol === normalized).map((t) => ({ ...t }));
  }

  /**
   * Returns all orders (active and historical), with optional filters.
   * @param {object} [filter]
   */
  getOrders(filter = {}) {
    const symbolFilter = filter.symbol ? filter.symbol.trim().toUpperCase() : null;
    const traderFilter = filter.traderId ? filter.traderId.trim() : null;
    const statusFilter = filter.status ? filter.status.trim().toUpperCase() : null;

    const result = [];
    for (let i = 0; i < this.orders.length; i += 1) {
      const o = this.orders[i];
      if (symbolFilter && o.symbol !== symbolFilter) continue;
      if (traderFilter && o.traderId !== traderFilter) continue;
      if (statusFilter && o.status !== statusFilter) continue;
      result.push({ ...o });
    }
    return result;
  }

  /** @returns {string[]} */
  getSymbols() {
    return Object.keys(this.books).sort();
  }

  /** @returns {object} */
  getStats() {
    return { ...this.stats };
  }
}

module.exports = { NaiveMatchingEngine };
