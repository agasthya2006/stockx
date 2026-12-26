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
  test(`${name}: price priority - incoming BUY matches lowest ASK first`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'S1', symbol: 'TCS', side: 'SELL', price: 350000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'S2', symbol: 'TCS', side: 'SELL', price: 348000, quantity: 10, timestamp: 2 });
    engine.placeOrder({ orderId: 'S3', symbol: 'TCS', side: 'SELL', price: 349000, quantity: 10, timestamp: 3 });

    const res = engine.placeOrder({
      orderId: 'B1',
      symbol: 'TCS',
      side: 'BUY',
      price: 351000,
      quantity: 25,
      timestamp: 4,
    });

    assert.equal(res.trades.length, 3);
    assert.deepEqual(
      res.trades.map((t) => ({ seller: t.sellerOrderId, price: t.price, qty: t.quantity })),
      [
        { seller: 'S2', price: 348000, qty: 10 },
        { seller: 'S3', price: 349000, qty: 10 },
        { seller: 'S1', price: 350000, qty: 5 },
      ]
    );
    assert.equal(res.status, 'FILLED');
  });

  test(`${name}: price priority - incoming SELL matches highest BID first`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'B1', symbol: 'INFY', side: 'BUY', price: 150000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'B2', symbol: 'INFY', side: 'BUY', price: 153000, quantity: 10, timestamp: 2 });
    engine.placeOrder({ orderId: 'B3', symbol: 'INFY', side: 'BUY', price: 151500, quantity: 10, timestamp: 3 });

    const res = engine.placeOrder({
      orderId: 'S1',
      symbol: 'INFY',
      side: 'SELL',
      price: 149000,
      quantity: 22,
      timestamp: 4,
    });

    assert.equal(res.trades.length, 3);
    assert.deepEqual(
      res.trades.map((t) => ({ buyer: t.buyerOrderId, price: t.price, qty: t.quantity })),
      [
        { buyer: 'B2', price: 153000, qty: 10 },
        { buyer: 'B3', price: 151500, qty: 10 },
        { buyer: 'B1', price: 150000, qty: 2 },
      ]
    );
    assert.equal(res.status, 'FILLED');
  });

  test(`${name}: time priority (FIFO) at identical price levels`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'B1', symbol: 'RELIANCE', side: 'BUY', price: 245000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'B2', symbol: 'RELIANCE', side: 'BUY', price: 245000, quantity: 15, timestamp: 2 });
    engine.placeOrder({ orderId: 'B3', symbol: 'RELIANCE', side: 'BUY', price: 245000, quantity: 20, timestamp: 3 });

    const res = engine.placeOrder({
      orderId: 'S1',
      symbol: 'RELIANCE',
      side: 'SELL',
      price: 245000,
      quantity: 30,
      timestamp: 4,
    });

    assert.deepEqual(
      res.trades.map((t) => ({ buyer: t.buyerOrderId, qty: t.quantity, price: t.price })),
      [
        { buyer: 'B1', qty: 10, price: 245000 },
        { buyer: 'B2', qty: 15, price: 245000 },
        { buyer: 'B3', qty: 5, price: 245000 },
      ]
    );

    const book = engine.getOrderBook('RELIANCE');
    assert.deepEqual(book.bids, [{ price: 245000, quantity: 15, orderCount: 1 }]);
    assert.equal(engine.getOrder('B3').remainingQuantity, 15);
    assert.equal(engine.getOrder('B3').status, 'PARTIALLY_FILLED');
  });

  test(`${name}: time priority breaks ties on arrival sequence even when timestamps match`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'S-FIRST', symbol: 'WIPRO', side: 'SELL', price: 45000, quantity: 5, timestamp: 100 });
    engine.placeOrder({ orderId: 'S-SECOND', symbol: 'WIPRO', side: 'SELL', price: 45000, quantity: 5, timestamp: 100 });

    const res = engine.placeOrder({
      orderId: 'B1',
      symbol: 'WIPRO',
      side: 'BUY',
      price: 45000,
      quantity: 5,
      timestamp: 100,
    });

    assert.equal(res.trades.length, 1);
    assert.equal(res.trades[0].sellerOrderId, 'S-FIRST');
    assert.equal(engine.getOrder('S-SECOND').status, 'OPEN');
  });
}
