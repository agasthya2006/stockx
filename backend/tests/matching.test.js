'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { NaiveMatchingEngine } = require('../algorithms/naiveEngine');
const { OptimizedMatchingEngine } = require('../algorithms/optimizedEngine');

const ENGINES = [
  ['NaiveEngine', () => new NaiveMatchingEngine()],
  ['OptimizedEngine', () => new OptimizedMatchingEngine()],
];

for (const [name, createEngine] of ENGINES) {
  test(`${name}: empty order book returns empty arrays and null best bid/ask`, () => {
    const engine = createEngine();
    assert.deepEqual(engine.getOrderBook('RELIANCE'), {
      symbol: 'RELIANCE',
      bids: [],
      asks: [],
      bestBid: null,
      bestAsk: null,
    });
    assert.deepEqual(engine.getTrades('RELIANCE'), []);
  });

  test(`${name}: non-crossing orders rest in book without executing trades`, () => {
    const engine = createEngine();
    const r1 = engine.placeOrder({ orderId: 'B1', symbol: 'HDFCBANK', side: 'BUY', price: 165000, quantity: 50, timestamp: 1 });
    const r2 = engine.placeOrder({ orderId: 'S1', symbol: 'HDFCBANK', side: 'SELL', price: 166000, quantity: 40, timestamp: 2 });

    assert.equal(r1.trades.length, 0);
    assert.equal(r1.addedToBook, true);
    assert.equal(r2.trades.length, 0);
    assert.equal(r2.addedToBook, true);

    const book = engine.getOrderBook('HDFCBANK');
    assert.equal(book.bestBid, 165000);
    assert.equal(book.bestAsk, 166000);
    assert.deepEqual(book.bids, [{ price: 165000, quantity: 50, orderCount: 1 }]);
    assert.deepEqual(book.asks, [{ price: 166000, quantity: 40, orderCount: 1 }]);
  });

  test(`${name}: executes at resting (maker) price for both BUY and SELL takers`, () => {
    const engine = createEngine();

    // Resting SELL at 10000, aggressive BUY at 10500 -> executes at 10000.
    engine.placeOrder({ orderId: 'S1', symbol: 'TCS', side: 'SELL', price: 10000, quantity: 10, timestamp: 1 });
    const buyTrade = engine.placeOrder({ orderId: 'B1', symbol: 'TCS', side: 'BUY', price: 10500, quantity: 10, timestamp: 2 });
    assert.equal(buyTrade.trades[0].price, 10000);
    assert.equal(buyTrade.trades[0].makerOrderId, 'S1');
    assert.equal(buyTrade.trades[0].takerOrderId, 'B1');

    // Resting BUY at 11000, aggressive SELL at 10200 -> executes at 11000.
    engine.placeOrder({ orderId: 'B2', symbol: 'TCS', side: 'BUY', price: 11000, quantity: 10, timestamp: 3 });
    const sellTrade = engine.placeOrder({ orderId: 'S2', symbol: 'TCS', side: 'SELL', price: 10200, quantity: 10, timestamp: 4 });
    assert.equal(sellTrade.trades[0].price, 11000);
    assert.equal(sellTrade.trades[0].makerOrderId, 'B2');
    assert.equal(sellTrade.trades[0].takerOrderId, 'S2');

    // Book should now be completely empty.
    const book = engine.getOrderBook('TCS');
    assert.equal(book.bestBid, null);
    assert.equal(book.bestAsk, null);
    assert.equal(book.bids.length, 0);
    assert.equal(book.asks.length, 0);
  });

  test(`${name}: multiple stock symbols maintain completely isolated books`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'R-S1', symbol: 'RELIANCE', side: 'SELL', price: 240000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'I-B1', symbol: 'ICICIBANK', side: 'BUY', price: 250000, quantity: 10, timestamp: 2 });

    // Must not cross across different symbols.
    assert.equal(engine.getTrades().length, 0);
    assert.equal(engine.getOrderBook('RELIANCE').bestAsk, 240000);
    assert.equal(engine.getOrderBook('RELIANCE').bestBid, null);
    assert.equal(engine.getOrderBook('ICICIBANK').bestBid, 250000);
    assert.equal(engine.getOrderBook('ICICIBANK').bestAsk, null);

    // Matching ICICIBANK only affects ICICIBANK.
    const res = engine.placeOrder({ orderId: 'I-S1', symbol: 'ICICIBANK', side: 'SELL', price: 245000, quantity: 10, timestamp: 3 });
    assert.equal(res.trades.length, 1);
    assert.equal(engine.getTrades('ICICIBANK').length, 1);
    assert.equal(engine.getTrades('RELIANCE').length, 0);
    assert.equal(engine.getOrderBook('RELIANCE').bestAsk, 240000);
  });

  test(`${name}: validates integer price ticks, positive quantities, side, and duplicate orderId`, () => {
    const engine = createEngine();
    assert.throws(() => engine.placeOrder({ symbol: 'TCS', side: 'BUY', price: 100.5, quantity: 10 }), /integer/);
    assert.throws(() => engine.placeOrder({ symbol: 'TCS', side: 'BUY', price: 0, quantity: 10 }), /integer/);
    assert.throws(() => engine.placeOrder({ symbol: 'TCS', side: 'BUY', price: -50, quantity: 10 }), /integer/);
    assert.throws(() => engine.placeOrder({ symbol: 'TCS', side: 'BUY', price: 100, quantity: 0 }), /integer/);
    assert.throws(() => engine.placeOrder({ symbol: 'TCS', side: 'HOLD', price: 100, quantity: 10 }), /side/);
    assert.throws(() => engine.placeOrder({ symbol: '', side: 'BUY', price: 100, quantity: 10 }), /symbol/);

    engine.placeOrder({ orderId: 'DUP-1', symbol: 'TCS', side: 'BUY', price: 10000, quantity: 5, timestamp: 1 });
    assert.throws(
      () => engine.placeOrder({ orderId: 'DUP-1', symbol: 'TCS', side: 'SELL', price: 10500, quantity: 5, timestamp: 2 }),
      /Duplicate/
    );
  });
}
