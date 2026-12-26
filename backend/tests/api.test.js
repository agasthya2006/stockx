'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

async function startTestServer(options = {}) {
  const ctx = createApp({ dbPath: ':memory:', ...options });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const addr = ctx.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const api = async (path, init = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const body = await res.json();
    return { status: res.status, body };
  };

  const close = async () => {
    await new Promise((resolve) => ctx.io.close(resolve));
    if (ctx.db) ctx.db.close();
  };

  return { ...ctx, baseUrl, api, close };
}

test('API: health, market quotes, and initial seeded NSE order books', async () => {
  const srv = await startTestServer();
  try {
    const health = await srv.api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.engine.symbols.length, 6);

    const quotes = await srv.api('/api/market/quotes');
    assert.equal(quotes.status, 200);
    assert.equal(quotes.body.quotes.length, 6);
    assert.equal(quotes.body.indices.length, 2);

    const book = await srv.api('/api/orderbook/RELIANCE');
    assert.equal(book.status, 200);
    assert.equal(book.body.bids.length, 5);
    assert.equal(book.body.asks.length, 5);
    assert.ok(book.body.bestBid < book.body.bestAsk);
    assert.ok(book.body.bids[0].orderCount >= 2, 'Expected multiple FIFO orders at best bid');
  } finally {
    await srv.close();
  }
});

test('API: place resting BUY order, lock cash, cancel order, unlock cash', async () => {
  const srv = await startTestServer({ seedInitialMarket: false });
  try {
    const initial = await srv.api('/api/portfolio?traderId=Aarav');
    assert.equal(initial.status, 200);
    assert.equal(initial.body.cashBalance, 2500000);
    assert.equal(initial.body.lockedCash, 0);

    // Place resting BUY: 10 TCS @ ₹3,500.50 -> ₹35,005.00 reserved.
    const placed = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        symbol: 'TCS',
        side: 'BUY',
        price: 3500.5,
        quantity: 10,
        traderId: 'Aarav',
      }),
    });
    assert.equal(placed.status, 201);
    assert.equal(placed.body.order.priceTicks, 350050);
    assert.equal(placed.body.order.price, 3500.5);
    assert.equal(placed.body.addedToBook, true);

    const afterPlace = await srv.api('/api/portfolio?traderId=Aarav');
    assert.equal(afterPlace.body.lockedCash, 35005);
    assert.equal(afterPlace.body.availableCash, 2500000 - 35005);

    const orderId = placed.body.order.orderId;
    const cancelled = await srv.api(`/api/orders/${orderId}`, { method: 'DELETE' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.cancelledQuantity, 10);

    const afterCancel = await srv.api('/api/portfolio?traderId=Aarav');
    assert.equal(afterCancel.body.lockedCash, 0);
    assert.equal(afterCancel.body.availableCash, 2500000);

    // Repeat cancel -> 409 conflict
    const repeat = await srv.api(`/api/orders/${orderId}`, { method: 'DELETE' });
    assert.equal(repeat.status, 409);

    // Unknown cancel -> 404
    const unknown = await srv.api('/api/orders/NONEXISTENT', { method: 'DELETE' });
    assert.equal(unknown.status, 404);
  } finally {
    await srv.close();
  }
});

test('API: matching executes at maker price, settles price improvement & holdings, persists to SQLite', async () => {
  const srv = await startTestServer({ seedInitialMarket: false });
  try {
    // Priya rests SELL 10 INFY @ ₹1,500.00
    const sell = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'INFY', side: 'SELL', price: 1500, quantity: 10, traderId: 'Priya' }),
    });
    assert.equal(sell.status, 201);

    // Aarav places aggressive BUY 6 INFY @ ₹1,520.00 -> matches at maker price ₹1,500.00!
    const buy = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'INFY', side: 'BUY', price: 1520, quantity: 6, traderId: 'Aarav' }),
    });
    assert.equal(buy.status, 201);
    assert.equal(buy.body.trades.length, 1);
    assert.equal(buy.body.trades[0].price, 1500);
    assert.equal(buy.body.trades[0].quantity, 6);

    // Verify Aarav paid ₹9,000 (not ₹9,120) and lockedCash is completely released.
    const aarav = await srv.api('/api/portfolio?traderId=Aarav');
    assert.equal(aarav.body.lockedCash, 0);
    assert.equal(aarav.body.cashBalance, 2500000 - 9000);
    assert.equal(aarav.body.holdings.find((h) => h.symbol === 'INFY').quantity, 66);

    // Verify Priya received ₹9,000 and still has 4 shares locked in remaining resting SELL.
    const priya = await srv.api('/api/portfolio?traderId=Priya');
    assert.equal(priya.body.cashBalance, 2500000 + 9000);
    const priyaInfy = priya.body.holdings.find((h) => h.symbol === 'INFY');
    assert.equal(priyaInfy.quantity, 54);
    assert.equal(priyaInfy.lockedQuantity, 4);

    // Verify trade and orders endpoints.
    const trades = await srv.api('/api/trades/INFY');
    assert.equal(trades.status, 200);
    assert.equal(trades.body.count, 1);

    const orders = await srv.api('/api/orders?symbol=INFY');
    assert.equal(orders.status, 200);
    assert.equal(orders.body.count, 2);

    // Verify SQLite actually persisted both orders and the executed trade.
    const dbTrades = srv.db.db.prepare('SELECT COUNT(*) as cnt FROM trades').get();
    const dbOrders = srv.db.db.prepare('SELECT COUNT(*) as cnt FROM orders').get();
    assert.equal(dbTrades.cnt, 1);
    assert.equal(dbOrders.cnt, 2);

    // Verify benchmark results endpoint works cleanly.
    const bench = await srv.api('/api/benchmark/results');
    assert.equal(bench.status, 200);
    assert.deepEqual(bench.body.results, []);
  } finally {
    await srv.close();
  }
});

test('API: rejects invalid symbol, sub-paise price, insufficient funds, and insufficient holdings', async () => {
  const srv = await startTestServer({ seedInitialMarket: false });
  try {
    const badSym = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'INVALID', side: 'BUY', price: 100, quantity: 1 }),
    });
    assert.equal(badSym.status, 400);

    const badPrice = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'TCS', side: 'BUY', price: 100.123, quantity: 1 }),
    });
    assert.equal(badPrice.status, 400);

    const noCash = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'TCS', side: 'BUY', price: 5000, quantity: 1000, traderId: 'Rohan' }),
    });
    assert.equal(noCash.status, 400);
    assert.equal(noCash.body.code, 'INSUFFICIENT_FUNDS');

    const noShares = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'TCS', side: 'SELL', price: 3500, quantity: 9999, traderId: 'Rohan' }),
    });
    assert.equal(noShares.status, 400);
    assert.equal(noShares.body.code, 'INSUFFICIENT_HOLDINGS');
  } finally {
    await srv.close();
  }
});

test('API: multiple symbols stay isolated and DELETE updates orderbook immediately', async () => {
  const srv = await startTestServer({ seedInitialMarket: false });
  try {
    const relBuy = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'RELIANCE', side: 'BUY', price: 2400, quantity: 5, traderId: 'Aarav' }),
    });
    assert.equal(relBuy.status, 201);

    const wipSell = await srv.api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ symbol: 'WIPRO', side: 'SELL', price: 450, quantity: 10, traderId: 'Priya' }),
    });
    assert.equal(wipSell.status, 201);

    // No cross-symbol trades should occur.
    const allTrades = await srv.api('/api/trades');
    assert.equal(allTrades.body.count, 0);

    const relBookBefore = await srv.api('/api/orderbook/RELIANCE');
    assert.equal(relBookBefore.body.bestBid, 2400);
    assert.equal(relBookBefore.body.bestAsk, null);

    const wipBook = await srv.api('/api/orderbook/WIPRO');
    assert.equal(wipBook.body.bestBid, null);
    assert.equal(wipBook.body.bestAsk, 450);

    // Cancelling RELIANCE buy removes its level without affecting WIPRO.
    const cancelRes = await srv.api(`/api/orders/${relBuy.body.order.orderId}`, { method: 'DELETE' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.orderBook.bestBid, null);
    assert.equal(cancelRes.body.orderBook.bids.length, 0);

    const wipBookAfter = await srv.api('/api/orderbook/WIPRO');
    assert.equal(wipBookAfter.body.bestAsk, 450);
  } finally {
    await srv.close();
  }
});
