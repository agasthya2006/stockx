'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Lightweight SQLite persistence layer using Node 24's built-in `node:sqlite`.
 * Persists executed trades, order snapshots, and benchmark results without native addon builds.
 */
class StockXDatabase {
  /**
   * @param {string} [dbPath] - Absolute path to SQLite DB file, or ':memory:' for tests.
   */
  constructor(dbPath) {
    this.dbPath = dbPath || path.join(__dirname, '..', 'data', 'stockx.db');
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this._initSchema();
  }

  _initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        order_id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        price_ticks INTEGER NOT NULL,
        original_quantity INTEGER NOT NULL,
        filled_quantity INTEGER NOT NULL,
        remaining_quantity INTEGER NOT NULL,
        cancelled_quantity INTEGER NOT NULL,
        status TEXT NOT NULL,
        trader_id TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        sequence INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trades (
        trade_id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        buyer_order_id TEXT NOT NULL,
        seller_order_id TEXT NOT NULL,
        buy_trader_id TEXT NOT NULL,
        sell_trader_id TEXT NOT NULL,
        price_ticks INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        maker_order_id TEXT NOT NULL,
        taker_order_id TEXT NOT NULL,
        maker_side TEXT NOT NULL,
        taker_side TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS benchmark_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at INTEGER NOT NULL,
        event_count INTEGER NOT NULL,
        iterations INTEGER NOT NULL,
        seed INTEGER NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS portfolios (
        trader_id TEXT PRIMARY KEY,
        cash_balance_ticks INTEGER NOT NULL,
        locked_cash_ticks INTEGER NOT NULL,
        realized_pnl_ticks INTEGER NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS holdings (
        trader_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        locked_quantity INTEGER NOT NULL,
        avg_cost_ticks INTEGER NOT NULL,
        PRIMARY KEY (trader_id, symbol)
      );

      CREATE TABLE IF NOT EXISTS transactions (
        tx_id TEXT PRIMARY KEY,
        trader_id TEXT NOT NULL,
        trade_id TEXT,
        order_id TEXT,
        symbol TEXT NOT NULL,
        type TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        price_ticks INTEGER NOT NULL,
        amount_ticks INTEGER NOT NULL,
        price_improvement_ticks INTEGER,
        realized_pnl_ticks INTEGER,
        timestamp INTEGER NOT NULL
      );
    `);

    this._upsertOrderStmt = this.db.prepare(`
      INSERT INTO orders (
        order_id, symbol, side, price_ticks, original_quantity,
        filled_quantity, remaining_quantity, cancelled_quantity,
        status, trader_id, timestamp, sequence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(order_id) DO UPDATE SET
        filled_quantity = excluded.filled_quantity,
        remaining_quantity = excluded.remaining_quantity,
        cancelled_quantity = excluded.cancelled_quantity,
        status = excluded.status
    `);

    this._insertTradeStmt = this.db.prepare(`
      INSERT OR IGNORE INTO trades (
        trade_id, symbol, buyer_order_id, seller_order_id,
        buy_trader_id, sell_trader_id, price_ticks, quantity,
        timestamp, maker_order_id, taker_order_id, maker_side, taker_side
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this._upsertPortfolioStmt = this.db.prepare(`
      INSERT INTO portfolios (
        trader_id, cash_balance_ticks, locked_cash_ticks, realized_pnl_ticks, is_system
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(trader_id) DO UPDATE SET
        cash_balance_ticks = excluded.cash_balance_ticks,
        locked_cash_ticks = excluded.locked_cash_ticks,
        realized_pnl_ticks = excluded.realized_pnl_ticks,
        is_system = excluded.is_system
    `);

    this._upsertHoldingStmt = this.db.prepare(`
      INSERT INTO holdings (
        trader_id, symbol, quantity, locked_quantity, avg_cost_ticks
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(trader_id, symbol) DO UPDATE SET
        quantity = excluded.quantity,
        locked_quantity = excluded.locked_quantity,
        avg_cost_ticks = excluded.avg_cost_ticks
    `);

    this._insertTransactionStmt = this.db.prepare(`
      INSERT OR IGNORE INTO transactions (
        tx_id, trader_id, trade_id, order_id, symbol, type,
        quantity, price_ticks, amount_ticks, price_improvement_ticks,
        realized_pnl_ticks, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this._insertBenchmarkStmt = this.db.prepare(`
      INSERT INTO benchmark_runs (created_at, event_count, iterations, seed, payload_json)
      VALUES (?, ?, ?, ?, ?)
    `);

    this._selectBenchmarksStmt = this.db.prepare(`
      SELECT id, created_at, event_count, iterations, seed, payload_json
      FROM benchmark_runs
      ORDER BY id DESC
      LIMIT ?
    `);

    this._selectLatestByEventCountStmt = this.db.prepare(`
      SELECT id, created_at, event_count, iterations, seed, payload_json
      FROM benchmark_runs
      WHERE event_count = ?
      ORDER BY id DESC
      LIMIT 1
    `);
  }

  upsertOrder(order) {
    this._upsertOrderStmt.run(
      order.orderId,
      order.symbol,
      order.side,
      order.price,
      order.originalQuantity,
      order.filledQuantity,
      order.remainingQuantity,
      order.cancelledQuantity,
      order.status,
      order.traderId,
      order.timestamp,
      order.sequence
    );
  }

  insertTrade(trade) {
    this._insertTradeStmt.run(
      trade.tradeId,
      trade.symbol,
      trade.buyerOrderId,
      trade.sellerOrderId,
      trade.buyTraderId,
      trade.sellTraderId,
      trade.price,
      trade.quantity,
      trade.timestamp,
      trade.makerOrderId,
      trade.takerOrderId,
      trade.makerSide,
      trade.takerSide
    );
  }

  savePortfolio(portfolio) {
    this._upsertPortfolioStmt.run(
      portfolio.traderId,
      portfolio.cashBalanceTicks,
      portfolio.lockedCashTicks,
      portfolio.realizedPnlTicks,
      portfolio.isSystem ? 1 : 0
    );
    for (const h of portfolio.holdings.values()) {
      this._upsertHoldingStmt.run(
        portfolio.traderId,
        h.symbol,
        h.quantity,
        h.lockedQuantity,
        h.avgCostTicks
      );
    }
  }

  insertTransaction(traderId, tx) {
    this._insertTransactionStmt.run(
      tx.txId,
      traderId,
      tx.tradeId || null,
      tx.orderId || null,
      tx.symbol,
      tx.type,
      tx.quantity,
      tx.priceTicks,
      tx.amountTicks,
      tx.priceImprovementTicks ?? null,
      tx.realizedPnlTicks ?? null,
      tx.timestamp
    );
  }

  loadPortfolios() {
    const pRows = this.db.prepare('SELECT * FROM portfolios').all();
    const hRows = this.db.prepare('SELECT * FROM holdings').all();
    const txRows = this.db.prepare('SELECT * FROM transactions ORDER BY timestamp DESC').all();

    const byTrader = new Map();
    for (const row of pRows) {
      byTrader.set(row.trader_id, {
        traderId: row.trader_id,
        cashBalanceTicks: row.cash_balance_ticks,
        lockedCashTicks: row.locked_cash_ticks,
        realizedPnlTicks: row.realized_pnl_ticks,
        isSystem: row.is_system === 1,
        holdings: new Map(),
        transactions: [],
      });
    }
    for (const h of hRows) {
      const p = byTrader.get(h.trader_id);
      if (p) {
        p.holdings.set(h.symbol, {
          symbol: h.symbol,
          quantity: h.quantity,
          lockedQuantity: h.locked_quantity,
          avgCostTicks: h.avg_cost_ticks,
        });
      }
    }
    for (const tx of txRows) {
      const p = byTrader.get(tx.trader_id);
      if (p && p.transactions.length < 200) {
        p.transactions.push({
          txId: tx.tx_id,
          tradeId: tx.trade_id,
          orderId: tx.order_id,
          symbol: tx.symbol,
          type: tx.type,
          quantity: tx.quantity,
          priceTicks: tx.price_ticks,
          price: Number((tx.price_ticks / 100).toFixed(2)),
          amountTicks: tx.amount_ticks,
          amount: Number((tx.amount_ticks / 100).toFixed(2)),
          priceImprovementTicks: tx.price_improvement_ticks,
          realizedPnlTicks: tx.realized_pnl_ticks,
          realizedPnl:
            tx.realized_pnl_ticks !== null && tx.realized_pnl_ticks !== undefined
              ? Number((tx.realized_pnl_ticks / 100).toFixed(2))
              : undefined,
          timestamp: tx.timestamp,
        });
      }
    }
    return byTrader;
  }

  loadAllOrders() {
    const rows = this.db.prepare('SELECT * FROM orders ORDER BY sequence ASC').all();
    return rows.map((row) => ({
      orderId: row.order_id,
      symbol: row.symbol,
      side: row.side,
      price: row.price_ticks,
      originalQuantity: row.original_quantity,
      filledQuantity: row.filled_quantity,
      remainingQuantity: row.remaining_quantity,
      cancelledQuantity: row.cancelled_quantity,
      status: row.status,
      traderId: row.trader_id,
      timestamp: row.timestamp,
      sequence: row.sequence,
    }));
  }

  loadAllTrades() {
    const rows = this.db.prepare('SELECT * FROM trades ORDER BY rowid ASC').all();
    return rows.map((row) => ({
      tradeId: row.trade_id,
      symbol: row.symbol,
      buyerOrderId: row.buyer_order_id,
      sellerOrderId: row.seller_order_id,
      buyTraderId: row.buy_trader_id,
      sellTraderId: row.sell_trader_id,
      price: row.price_ticks,
      quantity: row.quantity,
      timestamp: row.timestamp,
      makerOrderId: row.maker_order_id,
      takerOrderId: row.taker_order_id,
      makerSide: row.maker_side,
      takerSide: row.taker_side,
    }));
  }

  saveBenchmarkResult(eventCount, iterations, seed, resultPayload) {
    const now = Date.now();
    const info = this._insertBenchmarkStmt.run(
      now,
      eventCount,
      iterations,
      seed,
      JSON.stringify(resultPayload)
    );
    return {
      id: Number(info.lastInsertRowid),
      createdAt: now,
      ...resultPayload,
    };
  }

  getBenchmarkResults(limit = 50) {
    const rows = this._selectBenchmarksStmt.all(limit);
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      ...JSON.parse(row.payload_json),
    }));
  }

  getLatestBenchmarkByEventCount(eventCount) {
    const row = this._selectLatestByEventCountStmt.get(eventCount);
    if (!row) return null;
    return {
      id: row.id,
      createdAt: row.created_at,
      ...JSON.parse(row.payload_json),
    };
  }

  clearOrdersAndTrades() {
    this.db.exec('DELETE FROM trades; DELETE FROM orders;');
  }

  close() {
    this.db.close();
  }
}

module.exports = { StockXDatabase };
