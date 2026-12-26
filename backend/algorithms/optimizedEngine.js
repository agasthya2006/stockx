'use strict';

const { AVLTree } = require('./AVLTree');
const { FIFOQueue } = require('./FIFOQueue');

/**
 * Optimized Price-Time Priority Matching Engine.
 *
 * Data structures (per symbol):
 *  - `bids`: AVLTree of price ticks -> FIFOQueue (highest price = best BID via getMax() in O(1))
 *  - `asks`: AVLTree of price ticks -> FIFOQueue (lowest price  = best ASK via getMin() in O(1))
 *  - `orderIndex`: global Hash Map (Map) mapping orderId -> { order, queueNode, queue, book }
 *    so lookup & cancellation never scan the queue or tree.
 *    Note: Storing the `FIFOQueue` reference (not the AVLNode) keeps references safe across
 *    AVL 2-child deletions that swap node payloads with their in-order successor.
 *
 * Time complexity (P = distinct active price levels, K = fills for an incoming order):
 *  - Best price lookup: O(1) via cached AVL extreme pointers
 *  - Matching K resting orders: O(K) + O(emptyLevelsCleared * log P)
 *  - Resting order insertion: O(log P) when new price level, O(log P) lookup + O(1) enqueue
 *  - Cancellation by order ID: O(1) when price level stays non-empty; O(log P) when removing empty level
 *
 * All prices are strictly positive safe integer ticks (e.g., 1 INR = 100 paise ticks).
 * This module is completely independent of NaiveMatchingEngine.
 */
class OptimizedMatchingEngine {
  /**
   * @param {object} [options]
   * @param {boolean} [options.recordTrades=true] - Whether to retain full trade history array.
   */
  constructor(options = {}) {
    this.recordTrades = options.recordTrades !== false;
    this.reset();
  }

  /**
   * Resets all symbol books, order indexes, trades, counters, and metrics.
   */
  reset() {
    /** @type {Map<string, { bids: AVLTree, asks: AVLTree }>} */
    this.books = new Map();
    /**
     * All orders by orderId for O(1) status lookup & duplicate rejection.
     * @type {Map<string, object>}
     */
    this.ordersById = new Map();
    /**
     * Active resting orders only: orderId -> { order, queueNode, queue, book }.
     * Enables O(1) queue removal without scanning.
     * @type {Map<string, { order: object, queueNode: object, queue: FIFOQueue, book: AVLTree }>}
     */
    this.activeIndex = new Map();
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
   * Retrieves or creates the BUY/SELL AVL trees for a stock symbol.
   * @param {string} symbol
   */
  _getOrCreateBook(symbol) {
    let book = this.books.get(symbol);
    if (!book) {
      book = {
        bids: new AVLTree(),
        asks: new AVLTree(),
      };
      this.books.set(symbol, book);
    }
    return book;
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
      if (this.ordersById.has(orderId)) {
        throw new Error(`Duplicate orderId "${orderId}".`);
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
   * Places a limit order and executes any compatible matches using AVL + FIFO + Hash Map.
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

    this.ordersById.set(order.orderId, order);
    this.stats.totalOrders += 1;

    const isBuy = order.side === 'BUY';
    const oppositeTree = isBuy ? book.asks : book.bids;
    const sameSideTree = isBuy ? book.bids : book.asks;
    const executedTrades = [];

    // Match against the best compatible opposite price level.
    while (order.remainingQuantity > 0 && !oppositeTree.isEmpty()) {
      const bestLevel = isBuy ? oppositeTree.getMin() : oppositeTree.getMax();
      if (bestLevel === null) {
        break;
      }

      // Price crossing check:
      // BUY matches SELL when BUY price >= SELL price.
      // SELL matches BUY when SELL price <= BUY price.
      if (isBuy ? order.price < bestLevel.price : order.price > bestLevel.price) {
        break;
      }

      const levelQueue = bestLevel.value;
      const headNode = levelQueue.peek();
      if (headNode === null) {
        // Defensive cleanup in case an empty level ever occurred.
        oppositeTree.delete(bestLevel.price);
        continue;
      }

      const resting = headNode.order;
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
      levelQueue.subtractQuantity(fillQty);

      resting.status = resting.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';
      order.status = order.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';

      if (order.remainingQuantity > 0 || resting.remainingQuantity > 0) {
        this.stats.partialFills += 1;
      }

      this._tradeSeq += 1;
      const trade = {
        tradeId: `TRD-${this._tradeSeq}`,
        symbol: order.symbol,
        buyerOrderId: isBuy ? order.orderId : resting.orderId,
        sellerOrderId: isBuy ? resting.orderId : order.orderId,
        buyTraderId: isBuy ? order.traderId : resting.traderId,
        sellTraderId: isBuy ? resting.traderId : order.traderId,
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
        levelQueue.dequeue();
        this.activeIndex.delete(resting.orderId);
        this.stats.activeRestingOrders -= 1;

        if (levelQueue.isEmpty()) {
          oppositeTree.delete(bestLevel.price);
        }
      }
    }

    let addedToBook = false;
    if (order.remainingQuantity > 0) {
      let levelNode = sameSideTree.find(order.price);
      if (levelNode === null) {
        levelNode = sameSideTree.insert(order.price, new FIFOQueue());
      }
      const levelQueue = levelNode.value;
      const queueNode = levelQueue.enqueue(order);

      this.activeIndex.set(order.orderId, {
        order,
        queueNode,
        queue: levelQueue,
        tree: sameSideTree,
      });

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
   * Cancels an active resting order by order ID using Hash Map lookup + O(1) DLL unlink.
   * Removes the price level from the AVL Tree in O(log P) only if its queue becomes empty.
   * @param {string} orderId
   * @returns {object}
   */
  cancelOrder(orderId) {
    if (typeof orderId !== 'string' || orderId.trim().length === 0) {
      return { success: false, orderId, reason: 'ORDER_NOT_FOUND' };
    }
    const targetId = orderId.trim();

    const activeEntry = this.activeIndex.get(targetId);
    if (!activeEntry) {
      const existing = this.ordersById.get(targetId);
      if (!existing) {
        return { success: false, orderId: targetId, reason: 'ORDER_NOT_FOUND' };
      }
      if (existing.status === 'FILLED') {
        return { success: false, orderId: targetId, reason: 'ALREADY_FILLED' };
      }
      return { success: false, orderId: targetId, reason: 'ALREADY_CANCELLED' };
    }

    const { order, queueNode, queue, tree } = activeEntry;
    const cancelledQuantity = order.remainingQuantity;

    // O(1) removal from the doubly linked list FIFO queue.
    queue.removeNode(queueNode);
    this.activeIndex.delete(targetId);

    // O(log P) deletion from AVL tree only when the price level becomes completely empty.
    if (queue.isEmpty()) {
      tree.delete(order.price);
    }

    order.cancelledQuantity = cancelledQuantity;
    order.remainingQuantity = 0;
    order.status = 'CANCELLED';

    this.stats.activeRestingOrders -= 1;
    this.stats.cancellations += 1;

    return {
      success: true,
      orderId: targetId,
      symbol: order.symbol,
      side: order.side,
      price: order.price,
      cancelledQuantity,
      order: { ...order },
    };
  }

  /**
   * Returns a snapshot of an order by ID in O(1).
   * @param {string} orderId
   * @returns {object|null}
   */
  getOrder(orderId) {
    const order = this.ordersById.get(orderId);
    return order ? { ...order } : null;
  }

  /**
   * Returns aggregated order book snapshot for a symbol.
   * Bids sorted descending (best bid first); asks sorted ascending (best ask first).
   * @param {string} symbol
   */
  getOrderBook(symbol) {
    const normalized = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const book = this.books.get(normalized);
    if (!book) {
      return {
        symbol: normalized,
        bids: [],
        asks: [],
        bestBid: null,
        bestAsk: null,
      };
    }

    const bids = [];
    book.bids.inOrderDescending((node) => {
      bids.push({
        price: node.price,
        quantity: node.value.totalQuantity,
        orderCount: node.value.size,
      });
    });

    const asks = [];
    book.asks.inOrderAscending((node) => {
      asks.push({
        price: node.price,
        quantity: node.value.totalQuantity,
        orderCount: node.value.size,
      });
    });

    const bestBidNode = book.bids.getMax();
    const bestAskNode = book.asks.getMin();

    return {
      symbol: normalized,
      bids,
      asks,
      bestBid: bestBidNode ? bestBidNode.price : null,
      bestAsk: bestAskNode ? bestAskNode.price : null,
    };
  }

  /**
   * Returns detailed resting order book with exact FIFO order queues for parity verification.
   * @param {string} symbol
   */
  getDetailedOrderBook(symbol) {
    const normalized = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
    const book = this.books.get(normalized);
    if (!book) {
      return { symbol: normalized, bids: [], asks: [] };
    }

    const bids = [];
    book.bids.inOrderDescending((node) => {
      bids.push({
        price: node.price,
        orders: node.value.toArray().map((o) => ({ ...o })),
      });
    });

    const asks = [];
    book.asks.inOrderAscending((node) => {
      asks.push({
        price: node.price,
        orders: node.value.toArray().map((o) => ({ ...o })),
      });
    });

    return { symbol: normalized, bids, asks };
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
    for (const order of this.ordersById.values()) {
      if (symbolFilter && order.symbol !== symbolFilter) continue;
      if (traderFilter && order.traderId !== traderFilter) continue;
      if (statusFilter && order.status !== statusFilter) continue;
      result.push({ ...order });
    }
    return result;
  }

  /** @returns {string[]} */
  getSymbols() {
    return Array.from(this.books.keys()).sort();
  }

  /** @returns {object} */
  getStats() {
    return { ...this.stats };
  }

  /**
   * Restores previously persisted orders and trades on backend startup without
   * altering matching rules or sequences. Expects orders sorted ascending by `sequence`.
   * @param {{ orders?: object[], trades?: object[] }} snapshot
   */
  hydrateState({ orders = [], trades = [] } = {}) {
    this.reset();

    let maxOrderNum = 0;
    let maxSeq = 0;
    for (const raw of orders) {
      const order = { ...raw };
      this.ordersById.set(order.orderId, order);
      this.stats.totalOrders += 1;

      if (order.sequence > maxSeq) maxSeq = order.sequence;
      const m = /^ORD-(\d+)$/.exec(order.orderId);
      if (m) {
        const n = Number(m[1]);
        if (n > maxOrderNum) maxOrderNum = n;
      }

      if (order.status === 'CANCELLED') {
        this.stats.cancellations += 1;
      }

      if (
        (order.status === 'OPEN' || order.status === 'PARTIALLY_FILLED') &&
        order.remainingQuantity > 0
      ) {
        const book = this._getOrCreateBook(order.symbol);
        const tree = order.side === 'BUY' ? book.bids : book.asks;
        let levelNode = tree.find(order.price);
        if (levelNode === null) {
          levelNode = tree.insert(order.price, new FIFOQueue());
        }
        const queue = levelNode.value;
        const queueNode = queue.enqueue(order);
        this.activeIndex.set(order.orderId, { order, queueNode, queue, tree });
        this.stats.activeRestingOrders += 1;
        if (this.stats.activeRestingOrders > this.stats.maxActiveRestingOrders) {
          this.stats.maxActiveRestingOrders = this.stats.activeRestingOrders;
        }
      }
    }

    let maxTradeNum = 0;
    for (const rawTrade of trades) {
      const trade = { ...rawTrade };
      if (this.recordTrades) {
        this.trades.push(trade);
      }
      this.stats.executedTrades += 1;
      const mt = /^TRD-(\d+)$/.exec(trade.tradeId);
      if (mt) {
        const n = Number(mt[1]);
        if (n > maxTradeNum) maxTradeNum = n;
      }
    }

    this._orderSeq = maxOrderNum;
    this._tradeSeq = maxTradeNum;
    this._sequence = maxSeq;
  }

  /**
   * Validates internal AVL tree invariants and active index consistency across all symbols.
   * Intended for unit tests and integrity checks.
   * @returns {{ valid: boolean, reason?: string }}
   */
  validateIntegrity() {
    let countedActive = 0;

    for (const [symbol, book] of this.books.entries()) {
      const bidCheck = book.bids.validateInvariants();
      if (!bidCheck.valid) return { valid: false, reason: `${symbol} bids: ${bidCheck.reason}` };

      const askCheck = book.asks.validateInvariants();
      if (!askCheck.valid) return { valid: false, reason: `${symbol} asks: ${askCheck.reason}` };

      const checkTreeQueues = (node) => {
        if (!node) return { ok: true };
        const q = node.value;
        if (q.isEmpty()) {
          return { ok: false, reason: `${symbol} has empty queue at price ${node.price}` };
        }
        let sum = 0;
        let count = 0;
        let cur = q.head;
        let prev = null;
        while (cur !== null) {
          if (cur.prev !== prev) {
            return { ok: false, reason: `${symbol} broken prev pointer at price ${node.price}` };
          }
          if (cur.order.remainingQuantity <= 0) {
            return { ok: false, reason: `${symbol} zero-qty order ${cur.order.orderId} in book` };
          }
          if (!this.activeIndex.has(cur.order.orderId)) {
            return { ok: false, reason: `${symbol} order ${cur.order.orderId} missing from activeIndex` };
          }
          sum += cur.order.remainingQuantity;
          count += 1;
          prev = cur;
          cur = cur.next;
        }
        if (q.tail !== prev) {
          return { ok: false, reason: `${symbol} broken tail pointer at price ${node.price}` };
        }
        if (q.size !== count || q.totalQuantity !== sum) {
          return {
            ok: false,
            reason: `${symbol} queue aggregate mismatch at price ${node.price}: size=${q.size}/${count}, qty=${q.totalQuantity}/${sum}`,
          };
        }
        countedActive += count;
        const l = checkTreeQueues(node.left);
        if (!l.ok) return l;
        return checkTreeQueues(node.right);
      };

      const bc = checkTreeQueues(book.bids.root);
      if (!bc.ok) return { valid: false, reason: bc.reason };
      const ac = checkTreeQueues(book.asks.root);
      if (!ac.ok) return { valid: false, reason: ac.reason };
    }

    if (countedActive !== this.activeIndex.size) {
      return {
        valid: false,
        reason: `activeIndex size ${this.activeIndex.size} !== counted active orders ${countedActive}`,
      };
    }
    if (countedActive !== this.stats.activeRestingOrders) {
      return {
        valid: false,
        reason: `stats.activeRestingOrders ${this.stats.activeRestingOrders} !== counted ${countedActive}`,
      };
    }

    return { valid: true };
  }
}

module.exports = { OptimizedMatchingEngine };
