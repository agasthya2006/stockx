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
  test(`${name}: small incoming order partially fills resting order`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'S1', symbol: 'RELIANCE', side: 'SELL', price: 250000, quantity: 100, timestamp: 1 });
    const res = engine.placeOrder({ orderId: 'B1', symbol: 'RELIANCE', side: 'BUY', price: 250000, quantity: 35, timestamp: 2 });

    assert.equal(res.status, 'FILLED');
    assert.equal(res.addedToBook, false);
    assert.equal(res.trades.length, 1);
    assert.equal(res.trades[0].quantity, 35);

    const resting = engine.getOrder('S1');
    assert.equal(resting.status, 'PARTIALLY_FILLED');
    assert.equal(resting.filledQuantity, 35);
    assert.equal(resting.remainingQuantity, 65);

    const book = engine.getOrderBook('RELIANCE');
    assert.deepEqual(book.asks, [{ price: 250000, quantity: 65, orderCount: 1 }]);
    assert.equal(engine.getStats().partialFills, 1);
  });

  test(`${name}: large incoming order sweeps multiple levels and rests remaining quantity`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'S1', symbol: 'INFY', side: 'SELL', price: 150000, quantity: 20, timestamp: 1 });
    engine.placeOrder({ orderId: 'S2', symbol: 'INFY', side: 'SELL', price: 150500, quantity: 30, timestamp: 2 });
    engine.placeOrder({ orderId: 'S3', symbol: 'INFY', side: 'SELL', price: 152000, quantity: 50, timestamp: 3 });

    const res = engine.placeOrder({ orderId: 'B1', symbol: 'INFY', side: 'BUY', price: 151000, quantity: 80, timestamp: 4 });

    assert.equal(res.trades.length, 2);
    assert.deepEqual(
      res.trades.map((t) => ({ seller: t.sellerOrderId, price: t.price, qty: t.quantity })),
      [
        { seller: 'S1', price: 150000, qty: 20 },
        { seller: 'S2', price: 150500, qty: 30 },
      ]
    );
    assert.equal(res.status, 'PARTIALLY_FILLED');
    assert.equal(res.addedToBook, true);
    assert.equal(res.order.filledQuantity, 50);
    assert.equal(res.order.remainingQuantity, 30);

    const book = engine.getOrderBook('INFY');
    assert.deepEqual(book.bids, [{ price: 151000, quantity: 30, orderCount: 1 }]);
    assert.deepEqual(book.asks, [{ price: 152000, quantity: 50, orderCount: 1 }]);
    assert.equal(book.bestBid, 151000);
    assert.equal(book.bestAsk, 152000);
  });

  test(`${name}: partially filled order can later be filled completely across multiple takers`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'B1', symbol: 'WIPRO', side: 'BUY', price: 48000, quantity: 100, timestamp: 1 });

    engine.placeOrder({ orderId: 'S1', symbol: 'WIPRO', side: 'SELL', price: 48000, quantity: 40, timestamp: 2 });
    assert.equal(engine.getOrder('B1').remainingQuantity, 60);
    assert.equal(engine.getOrder('B1').status, 'PARTIALLY_FILLED');

    engine.placeOrder({ orderId: 'S2', symbol: 'WIPRO', side: 'SELL', price: 47500, quantity: 60, timestamp: 3 });
    const buyer = engine.getOrder('B1');
    assert.equal(buyer.remainingQuantity, 0);
    assert.equal(buyer.filledQuantity, 100);
    assert.equal(buyer.status, 'FILLED');
    assert.equal(engine.getOrderBook('WIPRO').bids.length, 0);
  });
}
