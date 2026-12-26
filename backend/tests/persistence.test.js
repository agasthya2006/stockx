'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

test('Persistence: bought stocks, cash balance, transactions, trades, and active orders survive backend restarts', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stockx-persist-'));
  const dbPath = path.join(tmpDir, 'test.db');

  try {
    // Session 1: buy TCS shares (crossing seeded ask) + place resting BUY on RELIANCE
    const ctx1 = createApp({ dbPath, seedInitialMarket: true });
    const bookTcs1 = ctx1.matchingService.getOrderBook('TCS');
    const buyExec = ctx1.matchingService.placeOrder({
      symbol: 'TCS',
      side: 'BUY',
      price: bookTcs1.bestAsk,
      quantity: 12,
      traderId: 'Priya',
    });
    assert.equal(buyExec.status, 'FILLED');

    const restingBuy = ctx1.matchingService.placeOrder({
      symbol: 'RELIANCE',
      side: 'BUY',
      price: 2300,
      quantity: 5,
      traderId: 'Priya',
    });
    assert.equal(restingBuy.status, 'OPEN');

    const priyaBefore = ctx1.matchingService.getPortfolio('Priya');
    const tcsBefore = priyaBefore.holdings.find((h) => h.symbol === 'TCS');
    assert.equal(tcsBefore.quantity, 42); // 30 starter + 12 bought

    ctx1.io.close();
    ctx1.db.close();

    // Session 2: reopen fresh server instance pointing to the exact same SQLite file
    const ctx2 = createApp({ dbPath, seedInitialMarket: true });
    try {
      const priyaAfter = ctx2.matchingService.getPortfolio('Priya');
      const tcsAfter = priyaAfter.holdings.find((h) => h.symbol === 'TCS');
      assert.equal(tcsAfter.quantity, 42, 'Bought TCS shares must persist across restart');
      assert.equal(priyaAfter.cashBalance, priyaBefore.cashBalance);
      assert.equal(priyaAfter.lockedCash, 5 * 2300);
      assert.equal(priyaAfter.transactions.length, priyaBefore.transactions.length);

      const tradesAfter = ctx2.matchingService.getTrades('TCS');
      assert.ok(tradesAfter.length >= 1);

      const ordersAfter = ctx2.matchingService.getOrders({ traderId: 'Priya' });
      assert.equal(ordersAfter.length, 2);

      // Resting order must still be cancellable cleanly from restored AVL + FIFO + HashMap!
      const cancelRes = ctx2.matchingService.cancelOrder(restingBuy.order.orderId);
      assert.equal(cancelRes.success, true);
      assert.equal(cancelRes.cancelledQuantity, 5);
      assert.equal(ctx2.matchingService.getPortfolio('Priya').lockedCash, 0);
      assert.equal(ctx2.matchingService.engine.validateIntegrity().valid, true);
    } finally {
      ctx2.io.close();
      ctx2.db.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
