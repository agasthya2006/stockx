'use strict';

const { OptimizedMatchingEngine } = require('../algorithms/optimizedEngine');
const {
  STOCK_CATALOG,
  STOCK_MAP,
  SYMBOLS,
  DEFAULT_TRADER_ID,
  DEFAULT_TRADERS,
  DEFAULT_STARTING_CASH_TICKS,
  DEFAULT_STARTER_HOLDINGS,
  MARKET_MAKER_ID,
  MARKET_MAKER_CASH_TICKS,
  MARKET_MAKER_HOLDING_QTY,
  ticksToRupees,
  rupeesToTicks,
} = require('../config/marketConfig');

/**
 * Orchestrates StockX's live shared exchange state:
 *  - Wraps OptimizedMatchingEngine (AVL Tree + FIFO Queue + Hash Map)
 *  - Enforces cash/share reservation & settlement in exact integer paise ticks
 *  - Persists orders & trades to SQLite
 *  - Emits real-time events via optional Socket.IO hook
 */
class MatchingService {
  /**
   * @param {object} [options]
   * @param {object} [options.db] - StockXDatabase instance (optional).
   * @param {boolean} [options.seedInitialMarket=true] - Seed realistic NSE depth on startup.
   * @param {function} [options.onEvent] - Callback `(eventName, payload)` for Socket.IO broadcasting.
   */
  constructor(options = {}) {
    this.db = options.db || null;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
    this.engine = new OptimizedMatchingEngine();
    this.portfolios = new Map();
    this.marketStats = new Map();
    this._txSeq = 0;

    this._initTraders();
    this._initMarketStats();

    const restored = this._hydrateFromDatabase();

    if (!restored && options.seedInitialMarket !== false) {
      this.seedMarketDepth();
    }
  }

  _hydrateFromDatabase() {
    if (!this.db) return false;

    const savedPortfolios = this.db.loadPortfolios();
    if (savedPortfolios.size > 0) {
      for (const [traderId, saved] of savedPortfolios.entries()) {
        // Ensure every catalog symbol exists in restored holdings map.
        for (const stock of STOCK_CATALOG) {
          if (!saved.holdings.has(stock.symbol)) {
            saved.holdings.set(stock.symbol, {
              symbol: stock.symbol,
              quantity: 0,
              lockedQuantity: 0,
              avgCostTicks: stock.prevCloseTicks,
            });
          }
        }
        this.portfolios.set(traderId, saved);

        // Keep monotonic txSeq above any restored TX-<n>.
        for (const tx of saved.transactions) {
          const m = /^TX-(\d+)$/.exec(tx.txId);
          if (m) {
            const n = Number(m[1]);
            if (n > this._txSeq) this._txSeq = n;
          }
        }
      }
    }

    const savedOrders = this.db.loadAllOrders();
    const savedTrades = this.db.loadAllTrades();
    if (savedOrders.length === 0) {
      return false;
    }

    this.engine.hydrateState({ orders: savedOrders, trades: savedTrades });

    // Rebuild intraday market stats (LTP, High, Low, Volume, PriceHistory) from saved trades.
    for (const trade of savedTrades) {
      const mkt = this.marketStats.get(trade.symbol);
      if (!mkt) continue;
      const execValueTicks = trade.price * trade.quantity;
      mkt.lastPriceTicks = trade.price;
      if (trade.price > mkt.highTicks) mkt.highTicks = trade.price;
      if (trade.price < mkt.lowTicks) mkt.lowTicks = trade.price;
      mkt.volume += trade.quantity;
      mkt.turnoverTicks += execValueTicks;
      mkt.priceHistory.push({
        time: trade.timestamp,
        price: ticksToRupees(trade.price),
        priceTicks: trade.price,
        volume: trade.quantity,
      });
      if (mkt.priceHistory.length > 120) {
        mkt.priceHistory.shift();
      }
    }

    return true;
  }

  _persistPortfolio(portfolio) {
    if (this.db && portfolio) {
      this.db.savePortfolio(portfolio);
    }
  }

  _emit(eventName, payload) {
    try {
      this.onEvent(eventName, payload);
    } catch {
      // Never let socket broadcast failures break matching correctness.
    }
  }

  _initTraders() {
    for (const traderId of DEFAULT_TRADERS) {
      this._ensureTrader(traderId, false);
    }
    this._ensureTrader(MARKET_MAKER_ID, true);
  }

  _ensureTrader(traderId, isMarketMaker = false) {
    const normalized = String(traderId || DEFAULT_TRADER_ID).trim();
    if (this.portfolios.has(normalized)) {
      return this.portfolios.get(normalized);
    }

    const holdings = new Map();
    for (const stock of STOCK_CATALOG) {
      const qty = isMarketMaker
        ? MARKET_MAKER_HOLDING_QTY
        : DEFAULT_STARTER_HOLDINGS[stock.symbol] || 0;
      holdings.set(stock.symbol, {
        symbol: stock.symbol,
        quantity: qty,
        lockedQuantity: 0,
        avgCostTicks: stock.prevCloseTicks,
      });
    }

    const portfolio = {
      traderId: normalized,
      cashBalanceTicks: isMarketMaker ? MARKET_MAKER_CASH_TICKS : DEFAULT_STARTING_CASH_TICKS,
      lockedCashTicks: 0,
      realizedPnlTicks: 0,
      holdings,
      transactions: [],
      isSystem: isMarketMaker,
    };

    this.portfolios.set(normalized, portfolio);
    return portfolio;
  }

  _initMarketStats() {
    for (const stock of STOCK_CATALOG) {
      this.marketStats.set(stock.symbol, {
        symbol: stock.symbol,
        name: stock.name,
        sector: stock.sector,
        exchange: stock.exchange,
        prevCloseTicks: stock.prevCloseTicks,
        openTicks: stock.basePriceTicks,
        lastPriceTicks: stock.basePriceTicks,
        highTicks: stock.basePriceTicks,
        lowTicks: stock.basePriceTicks,
        volume: 0,
        turnoverTicks: 0,
        priceHistory: [
          {
            time: Date.now(),
            price: ticksToRupees(stock.basePriceTicks),
            priceTicks: stock.basePriceTicks,
            volume: 0,
          },
        ],
      });
    }
  }

  /**
   * Seeds realistic 5-level BUY/SELL depth (with multiple orders at the same price level
   * so FIFO queue counts are visible immediately in the Order Book).
   */
  seedMarketDepth() {
    const now = Date.now();
    let offset = 0;

    for (const stock of STOCK_CATALOG) {
      const base = stock.basePriceTicks;
      const step = stock.lotStepTicks;

      // Seed 5 bid levels below base price.
      for (let level = 1; level <= 5; level += 1) {
        const priceTicks = base - level * step;
        const ordersAtLevel = level <= 2 ? 3 : level <= 4 ? 2 : 1;
        for (let k = 0; k < ordersAtLevel; k += 1) {
          offset += 1;
          this.placeOrderInternal({
            symbol: stock.symbol,
            side: 'BUY',
            priceTicks,
            quantity: 20 + level * 15 + k * 10,
            traderId: MARKET_MAKER_ID,
            timestamp: now - 60000 + offset * 100,
            silent: true,
          });
        }
      }

      // Seed 5 ask levels above base price.
      for (let level = 1; level <= 5; level += 1) {
        const priceTicks = base + level * step;
        const ordersAtLevel = level <= 2 ? 3 : level <= 4 ? 2 : 1;
        for (let k = 0; k < ordersAtLevel; k += 1) {
          offset += 1;
          this.placeOrderInternal({
            symbol: stock.symbol,
            side: 'SELL',
            priceTicks,
            quantity: 20 + level * 15 + k * 10,
            traderId: MARKET_MAKER_ID,
            timestamp: now - 60000 + offset * 100,
            silent: true,
          });
        }
      }
    }
  }

  /**
   * Converts an engine order (integer ticks) to API format (includes rupee display values).
   */
  _formatOrder(order) {
    if (!order) return null;
    return {
      orderId: order.orderId,
      symbol: order.symbol,
      side: order.side,
      priceTicks: order.price,
      price: ticksToRupees(order.price),
      originalQuantity: order.originalQuantity,
      filledQuantity: order.filledQuantity,
      remainingQuantity: order.remainingQuantity,
      cancelledQuantity: order.cancelledQuantity,
      status: order.status,
      traderId: order.traderId,
      timestamp: order.timestamp,
      sequence: order.sequence,
    };
  }

  /**
   * Converts an engine trade (integer ticks) to API format.
   */
  _formatTrade(trade) {
    return {
      tradeId: trade.tradeId,
      symbol: trade.symbol,
      buyerOrderId: trade.buyerOrderId,
      sellerOrderId: trade.sellerOrderId,
      buyTraderId: trade.buyTraderId,
      sellTraderId: trade.sellTraderId,
      priceTicks: trade.price,
      price: ticksToRupees(trade.price),
      quantity: trade.quantity,
      valueTicks: trade.price * trade.quantity,
      value: ticksToRupees(trade.price * trade.quantity),
      timestamp: trade.timestamp,
      makerOrderId: trade.makerOrderId,
      takerOrderId: trade.takerOrderId,
      makerSide: trade.makerSide,
      takerSide: trade.takerSide,
    };
  }

  /**
   * Converts raw order book snapshot to API format with spread & rupee prices.
   */
  _formatOrderBook(symbol) {
    const raw = this.engine.getOrderBook(symbol);
    const bids = raw.bids.map((lvl) => ({
      priceTicks: lvl.price,
      price: ticksToRupees(lvl.price),
      quantity: lvl.quantity,
      orderCount: lvl.orderCount,
    }));
    const asks = raw.asks.map((lvl) => ({
      priceTicks: lvl.price,
      price: ticksToRupees(lvl.price),
      quantity: lvl.quantity,
      orderCount: lvl.orderCount,
    }));

    const bestBidTicks = raw.bestBid;
    const bestAskTicks = raw.bestAsk;
    const spreadTicks =
      bestBidTicks !== null && bestAskTicks !== null ? bestAskTicks - bestBidTicks : null;

    return {
      symbol: raw.symbol,
      bids,
      asks,
      bestBidTicks,
      bestAskTicks,
      bestBid: ticksToRupees(bestBidTicks),
      bestAsk: ticksToRupees(bestAskTicks),
      spreadTicks,
      spread: ticksToRupees(spreadTicks),
      totalBidQuantity: bids.reduce((sum, lvl) => sum + lvl.quantity, 0),
      totalAskQuantity: asks.reduce((sum, lvl) => sum + lvl.quantity, 0),
      bidOrderCount: bids.reduce((sum, lvl) => sum + lvl.orderCount, 0),
      askOrderCount: asks.reduce((sum, lvl) => sum + lvl.orderCount, 0),
    };
  }

  _recordTransaction(portfolio, tx) {
    if (portfolio.isSystem) return;
    this._txSeq += 1;
    const record = {
      txId: `TX-${this._txSeq}`,
      ...tx,
    };
    portfolio.transactions.unshift(record);
    if (portfolio.transactions.length > 200) {
      portfolio.transactions.length = 200;
    }
    if (this.db) {
      this.db.insertTransaction(portfolio.traderId, record);
    }
  }

  _settleTrade(trade) {
    const buyerOrder = this.engine.getOrder(trade.buyerOrderId);
    const sellerOrder = this.engine.getOrder(trade.sellerOrderId);
    const buyer = this._ensureTrader(trade.buyTraderId);
    const seller = this._ensureTrader(trade.sellTraderId);

    const execValueTicks = trade.price * trade.quantity;

    // Buyer settlement: release reserved limit price ticks, debit actual execution price ticks.
    const buyerReserveTicks = buyerOrder.price * trade.quantity;
    buyer.lockedCashTicks = Math.max(0, buyer.lockedCashTicks - buyerReserveTicks);
    buyer.cashBalanceTicks -= execValueTicks;

    let buyHolding = buyer.holdings.get(trade.symbol);
    if (!buyHolding) {
      buyHolding = { symbol: trade.symbol, quantity: 0, lockedQuantity: 0, avgCostTicks: 0 };
      buyer.holdings.set(trade.symbol, buyHolding);
    }
    const prevBuyCost = buyHolding.quantity * buyHolding.avgCostTicks;
    const newBuyQty = buyHolding.quantity + trade.quantity;
    buyHolding.avgCostTicks = Math.round((prevBuyCost + execValueTicks) / newBuyQty);
    buyHolding.quantity = newBuyQty;

    this._recordTransaction(buyer, {
      tradeId: trade.tradeId,
      orderId: trade.buyerOrderId,
      symbol: trade.symbol,
      type: 'BUY',
      quantity: trade.quantity,
      priceTicks: trade.price,
      price: ticksToRupees(trade.price),
      amountTicks: -execValueTicks,
      amount: ticksToRupees(-execValueTicks),
      priceImprovementTicks: (buyerOrder.price - trade.price) * trade.quantity,
      timestamp: trade.timestamp,
    });

    // Seller settlement: unlock & deduct shares, credit execution proceeds.
    let sellHolding = seller.holdings.get(trade.symbol);
    if (!sellHolding) {
      sellHolding = { symbol: trade.symbol, quantity: 0, lockedQuantity: 0, avgCostTicks: 0 };
      seller.holdings.set(trade.symbol, sellHolding);
    }
    const realizedPnlTicks = (trade.price - sellHolding.avgCostTicks) * trade.quantity;
    sellHolding.lockedQuantity = Math.max(0, sellHolding.lockedQuantity - trade.quantity);
    sellHolding.quantity -= trade.quantity;
    seller.cashBalanceTicks += execValueTicks;
    seller.realizedPnlTicks += realizedPnlTicks;

    this._recordTransaction(seller, {
      tradeId: trade.tradeId,
      orderId: trade.sellerOrderId,
      symbol: trade.symbol,
      type: 'SELL',
      quantity: trade.quantity,
      priceTicks: trade.price,
      price: ticksToRupees(trade.price),
      amountTicks: execValueTicks,
      amount: ticksToRupees(execValueTicks),
      realizedPnlTicks,
      realizedPnl: ticksToRupees(realizedPnlTicks),
      timestamp: trade.timestamp,
    });

    // Update symbol market stats (LTP, OHLC, volume, sparkline/chart history).
    const mkt = this.marketStats.get(trade.symbol);
    if (mkt) {
      mkt.lastPriceTicks = trade.price;
      if (trade.price > mkt.highTicks) mkt.highTicks = trade.price;
      if (trade.price < mkt.lowTicks) mkt.lowTicks = trade.price;
      mkt.volume += trade.quantity;
      mkt.turnoverTicks += execValueTicks;
      mkt.priceHistory.push({
        time: trade.timestamp,
        price: ticksToRupees(trade.price),
        priceTicks: trade.price,
        volume: trade.quantity,
      });
      if (mkt.priceHistory.length > 120) {
        mkt.priceHistory.shift();
      }
    }

    // Persist maker order update, trade, and updated portfolios/holdings to SQLite.
    if (this.db) {
      this.db.insertTrade(trade);
      if (buyerOrder) this.db.upsertOrder(buyerOrder);
      if (sellerOrder) this.db.upsertOrder(sellerOrder);
    }
    this._persistPortfolio(buyer);
    this._persistPortfolio(seller);
  }

  /**
   * Public API handler to place a new BUY or SELL limit order.
   * Accepts either integer `priceTicks` or rupee `price`.
   */
  placeOrder(payload) {
    if (!payload || typeof payload !== 'object') {
      const err = new Error('Request body must be a JSON object.');
      err.statusCode = 400;
      throw err;
    }

    const symbol = String(payload.symbol || '').trim().toUpperCase();
    if (!STOCK_MAP.has(symbol)) {
      const err = new Error(`Unsupported symbol "${symbol}". Supported: ${SYMBOLS.join(', ')}.`);
      err.statusCode = 400;
      throw err;
    }

    const side = String(payload.side || '').trim().toUpperCase();
    if (side !== 'BUY' && side !== 'SELL') {
      const err = new Error(`Invalid order side "${payload.side}". Expected BUY or SELL.`);
      err.statusCode = 400;
      throw err;
    }

    let priceTicks;
    try {
      if (payload.priceTicks !== undefined && payload.priceTicks !== null) {
        const parsed = Number(payload.priceTicks);
        if (!Number.isSafeInteger(parsed) || parsed <= 0) {
          throw new Error(`priceTicks must be a positive integer. Received: ${payload.priceTicks}`);
        }
        priceTicks = parsed;
      } else if (payload.price !== undefined && payload.price !== null) {
        priceTicks = rupeesToTicks(payload.price);
      } else {
        throw new Error('Either price or priceTicks is required.');
      }
    } catch (e) {
      e.statusCode = 400;
      throw e;
    }

    const quantity = Number(payload.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      const err = new Error(`quantity must be a positive integer. Received: ${payload.quantity}`);
      err.statusCode = 400;
      throw err;
    }

    const traderId =
      typeof payload.traderId === 'string' && payload.traderId.trim().length > 0
        ? payload.traderId.trim()
        : DEFAULT_TRADER_ID;

    return this.placeOrderInternal({
      orderId: payload.orderId,
      symbol,
      side,
      priceTicks,
      quantity,
      traderId,
      timestamp: typeof payload.timestamp === 'number' ? payload.timestamp : Date.now(),
      silent: false,
    });
  }

  placeOrderInternal({ orderId, symbol, side, priceTicks, quantity, traderId, timestamp, silent }) {
    const portfolio = this._ensureTrader(traderId);

    // Reserve funds or shares BEFORE matching so every execution settles atomically.
    if (side === 'BUY') {
      const requiredTicks = priceTicks * quantity;
      const availableCashTicks = portfolio.cashBalanceTicks - portfolio.lockedCashTicks;
      if (availableCashTicks < requiredTicks) {
        const err = new Error(
          `Insufficient virtual cash for ${traderId}. Required ₹${ticksToRupees(requiredTicks).toFixed(2)}, available ₹${ticksToRupees(availableCashTicks).toFixed(2)}.`
        );
        err.statusCode = 400;
        err.code = 'INSUFFICIENT_FUNDS';
        throw err;
      }
      portfolio.lockedCashTicks += requiredTicks;
    } else {
      let holding = portfolio.holdings.get(symbol);
      if (!holding) {
        holding = { symbol, quantity: 0, lockedQuantity: 0, avgCostTicks: 0 };
        portfolio.holdings.set(symbol, holding);
      }
      const availableQty = holding.quantity - holding.lockedQuantity;
      if (availableQty < quantity) {
        const err = new Error(
          `Insufficient ${symbol} holdings for ${traderId}. Required ${quantity} shares, available ${availableQty}.`
        );
        err.statusCode = 400;
        err.code = 'INSUFFICIENT_HOLDINGS';
        throw err;
      }
      holding.lockedQuantity += quantity;
    }

    let matchResult;
    try {
      matchResult = this.engine.placeOrder({
        orderId,
        symbol,
        side,
        price: priceTicks,
        quantity,
        traderId,
        timestamp,
      });
    } catch (err) {
      // Roll back reservation if engine rejects order (e.g., duplicate orderId).
      if (side === 'BUY') {
        portfolio.lockedCashTicks -= priceTicks * quantity;
      } else {
        portfolio.holdings.get(symbol).lockedQuantity -= quantity;
      }
      err.statusCode = 400;
      throw err;
    }

    // Persist incoming order state and updated trader reservation (locked cash/shares).
    if (this.db) {
      this.db.upsertOrder(matchResult.order);
    }
    this._persistPortfolio(portfolio);

    // Settle all generated trades.
    const affectedTraders = new Set([traderId]);
    for (const trade of matchResult.trades) {
      this._settleTrade(trade);
      affectedTraders.add(trade.buyTraderId);
      affectedTraders.add(trade.sellTraderId);
    }

    const formattedOrder = this._formatOrder(matchResult.order);
    const formattedTrades = matchResult.trades.map((t) => this._formatTrade(t));
    const orderBook = this._formatOrderBook(symbol);
    const marketQuote = this.getQuote(symbol);

    if (!silent) {
      this._emit('orderbook:update', {
        symbol,
        orderBook,
        marketQuote,
        stats: this.engine.getStats(),
      });
      this._emit('order:update', {
        event: 'PLACED',
        order: formattedOrder,
      });
      for (const ft of formattedTrades) {
        this._emit('trade:executed', {
          symbol,
          trade: ft,
          marketQuote,
        });
      }
      for (const tId of affectedTraders) {
        if (tId !== MARKET_MAKER_ID) {
          this._emit('portfolio:update', { traderId: tId });
        }
      }
    }

    return {
      order: formattedOrder,
      trades: formattedTrades,
      status: matchResult.status,
      addedToBook: matchResult.addedToBook,
      orderBook,
      marketQuote,
    };
  }

  /**
   * Cancels an active resting order by ID and unlocks its reserved cash or shares.
   */
  cancelOrder(orderId) {
    const result = this.engine.cancelOrder(orderId);

    if (!result.success) {
      const err = new Error(
        result.reason === 'ORDER_NOT_FOUND'
          ? `Order "${orderId}" not found.`
          : `Order "${orderId}" cannot be cancelled (${result.reason}).`
      );
      err.statusCode = result.reason === 'ORDER_NOT_FOUND' ? 404 : 409;
      err.code = result.reason;
      throw err;
    }

    const portfolio = this._ensureTrader(result.order.traderId);
    if (result.side === 'BUY') {
      const refundTicks = result.price * result.cancelledQuantity;
      portfolio.lockedCashTicks = Math.max(0, portfolio.lockedCashTicks - refundTicks);
    } else {
      const holding = portfolio.holdings.get(result.symbol);
      if (holding) {
        holding.lockedQuantity = Math.max(0, holding.lockedQuantity - result.cancelledQuantity);
      }
    }

    if (this.db) {
      this.db.upsertOrder(result.order);
    }
    this._persistPortfolio(portfolio);

    const formattedOrder = this._formatOrder(result.order);
    const orderBook = this._formatOrderBook(result.symbol);
    const marketQuote = this.getQuote(result.symbol);

    this._emit('orderbook:update', {
      symbol: result.symbol,
      orderBook,
      marketQuote,
      stats: this.engine.getStats(),
    });
    this._emit('order:update', {
      event: 'CANCELLED',
      order: formattedOrder,
    });
    if (result.order.traderId !== MARKET_MAKER_ID) {
      this._emit('portfolio:update', { traderId: result.order.traderId });
    }

    return {
      success: true,
      orderId: result.orderId,
      symbol: result.symbol,
      side: result.side,
      priceTicks: result.price,
      price: ticksToRupees(result.price),
      cancelledQuantity: result.cancelledQuantity,
      order: formattedOrder,
      orderBook,
    };
  }

  getOrderBook(symbol) {
    const normalized = String(symbol || '').trim().toUpperCase();
    if (!STOCK_MAP.has(normalized)) {
      const err = new Error(`Unsupported symbol "${normalized}". Supported: ${SYMBOLS.join(', ')}.`);
      err.statusCode = 404;
      throw err;
    }
    return this._formatOrderBook(normalized);
  }

  getTrades(symbol) {
    if (symbol) {
      const normalized = String(symbol).trim().toUpperCase();
      if (!STOCK_MAP.has(normalized)) {
        const err = new Error(`Unsupported symbol "${normalized}". Supported: ${SYMBOLS.join(', ')}.`);
        err.statusCode = 404;
        throw err;
      }
      return this.engine
        .getTrades(normalized)
        .slice()
        .reverse()
        .map((t) => this._formatTrade(t));
    }
    return this.engine
      .getTrades()
      .slice()
      .reverse()
      .map((t) => this._formatTrade(t));
  }

  getOrders(filter = {}) {
    const includeSystem = filter.includeSystem === true;
    const raw = this.engine.getOrders({
      symbol: filter.symbol,
      traderId: filter.traderId,
      status: filter.status,
    });
    return raw
      .filter((o) => includeSystem || filter.traderId === MARKET_MAKER_ID || o.traderId !== MARKET_MAKER_ID)
      .sort((a, b) => b.sequence - a.sequence)
      .map((o) => this._formatOrder(o));
  }

  getQuote(symbol) {
    const normalized = String(symbol || '').trim().toUpperCase();
    const mkt = this.marketStats.get(normalized);
    if (!mkt) return null;

    const book = this.engine.getOrderBook(normalized);
    const changeTicks = mkt.lastPriceTicks - mkt.prevCloseTicks;
    const changePercent = Number(((changeTicks / mkt.prevCloseTicks) * 100).toFixed(2));
    const spreadTicks =
      book.bestBid !== null && book.bestAsk !== null ? book.bestAsk - book.bestBid : null;

    return {
      symbol: mkt.symbol,
      name: mkt.name,
      sector: mkt.sector,
      exchange: mkt.exchange,
      ltpTicks: mkt.lastPriceTicks,
      ltp: ticksToRupees(mkt.lastPriceTicks),
      prevCloseTicks: mkt.prevCloseTicks,
      prevClose: ticksToRupees(mkt.prevCloseTicks),
      openTicks: mkt.openTicks,
      open: ticksToRupees(mkt.openTicks),
      highTicks: mkt.highTicks,
      high: ticksToRupees(mkt.highTicks),
      lowTicks: mkt.lowTicks,
      low: ticksToRupees(mkt.lowTicks),
      changeTicks,
      change: ticksToRupees(changeTicks),
      changePercent,
      bestBidTicks: book.bestBid,
      bestBid: ticksToRupees(book.bestBid),
      bestAskTicks: book.bestAsk,
      bestAsk: ticksToRupees(book.bestAsk),
      spreadTicks,
      spread: ticksToRupees(spreadTicks),
      volume: mkt.volume,
      turnover: ticksToRupees(mkt.turnoverTicks),
      priceHistory: mkt.priceHistory,
    };
  }

  getAllQuotes() {
    const quotes = SYMBOLS.map((sym) => this.getQuote(sym));

    // Derived simulated indices reflecting live price movements across StockX stocks.
    const avgChangePct =
      quotes.reduce((sum, q) => sum + q.changePercent, 0) / quotes.length;
    const niftyBase = 24820.5;
    const sensexBase = 81640.2;
    const niftyVal = Number((niftyBase * (1 + avgChangePct / 100)).toFixed(2));
    const sensexVal = Number((sensexBase * (1 + avgChangePct / 100)).toFixed(2));

    return {
      quotes,
      indices: [
        {
          name: 'NIFTY 50',
          value: niftyVal,
          change: Number((niftyVal - niftyBase).toFixed(2)),
          changePercent: Number(avgChangePct.toFixed(2)),
        },
        {
          name: 'SENSEX',
          value: sensexVal,
          change: Number((sensexVal - sensexBase).toFixed(2)),
          changePercent: Number(avgChangePct.toFixed(2)),
        },
      ],
      engineStats: this.engine.getStats(),
    };
  }

  getPortfolio(traderId = DEFAULT_TRADER_ID) {
    const resolvedId = String(traderId || DEFAULT_TRADER_ID).trim() || DEFAULT_TRADER_ID;
    const portfolio = this._ensureTrader(resolvedId);

    const holdings = [];
    let investedValueTicks = 0;
    let currentHoldingsValueTicks = 0;

    for (const stock of STOCK_CATALOG) {
      const h = portfolio.holdings.get(stock.symbol);
      if (!h || (h.quantity === 0 && h.lockedQuantity === 0)) continue;
      const mkt = this.marketStats.get(stock.symbol);
      const ltpTicks = mkt ? mkt.lastPriceTicks : stock.basePriceTicks;
      const investedTicks = h.quantity * h.avgCostTicks;
      const currentValueTicks = h.quantity * ltpTicks;
      const unrealizedPnlTicks = currentValueTicks - investedTicks;
      const unrealizedPnlPct =
        investedTicks > 0 ? Number(((unrealizedPnlTicks / investedTicks) * 100).toFixed(2)) : 0;

      investedValueTicks += investedTicks;
      currentHoldingsValueTicks += currentValueTicks;

      holdings.push({
        symbol: stock.symbol,
        name: stock.name,
        quantity: h.quantity,
        lockedQuantity: h.lockedQuantity,
        availableQuantity: h.quantity - h.lockedQuantity,
        avgCostTicks: h.avgCostTicks,
        avgCost: ticksToRupees(h.avgCostTicks),
        ltpTicks,
        ltp: ticksToRupees(ltpTicks),
        investedValue: ticksToRupees(investedTicks),
        currentValue: ticksToRupees(currentValueTicks),
        unrealizedPnlTicks,
        unrealizedPnl: ticksToRupees(unrealizedPnlTicks),
        unrealizedPnlPct,
      });
    }

    const availableCashTicks = portfolio.cashBalanceTicks - portfolio.lockedCashTicks;
    const unrealizedPnlTotalTicks = currentHoldingsValueTicks - investedValueTicks;
    const netWorthTicks = portfolio.cashBalanceTicks + currentHoldingsValueTicks;

    return {
      traderId: portfolio.traderId,
      availableTraders: Array.from(this.portfolios.values())
        .filter((p) => !p.isSystem)
        .map((p) => p.traderId),
      cashBalanceTicks: portfolio.cashBalanceTicks,
      cashBalance: ticksToRupees(portfolio.cashBalanceTicks),
      lockedCashTicks: portfolio.lockedCashTicks,
      lockedCash: ticksToRupees(portfolio.lockedCashTicks),
      availableCashTicks,
      availableCash: ticksToRupees(availableCashTicks),
      investedValue: ticksToRupees(investedValueTicks),
      currentHoldingsValue: ticksToRupees(currentHoldingsValueTicks),
      unrealizedPnl: ticksToRupees(unrealizedPnlTotalTicks),
      realizedPnl: ticksToRupees(portfolio.realizedPnlTicks),
      totalPnl: ticksToRupees(unrealizedPnlTotalTicks + portfolio.realizedPnlTicks),
      netWorth: ticksToRupees(netWorthTicks),
      holdings,
      transactions: portfolio.transactions,
    };
  }

  getEngineStats() {
    return {
      ...this.engine.getStats(),
      symbols: SYMBOLS,
      tickSize: '₹0.01 (1 paisa = 1 integer tick)',
      engineType: 'OptimizedMatchingEngine (AVLTree + FIFOQueue + HashMap)',
    };
  }
}

module.exports = { MatchingService };
