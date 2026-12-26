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
  test(`${name}: cancel head, middle, and tail preserves FIFO order and removes empty levels`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'B1', symbol: 'TCS', side: 'BUY', price: 340000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'B2', symbol: 'TCS', side: 'BUY', price: 340000, quantity: 20, timestamp: 2 });
    engine.placeOrder({ orderId: 'B3', symbol: 'TCS', side: 'BUY', price: 340000, quantity: 30, timestamp: 3 });
    engine.placeOrder({ orderId: 'B4', symbol: 'TCS', side: 'BUY', price: 339000, quantity: 15, timestamp: 4 });

    // Cancel middle order at 340000.
    const cMid = engine.cancelOrder('B2');
    assert.equal(cMid.success, true);
    assert.equal(cMid.cancelledQuantity, 20);
    assert.deepEqual(engine.getOrderBook('TCS').bids, [
      { price: 340000, quantity: 40, orderCount: 2 },
      { price: 339000, quantity: 15, orderCount: 1 },
    ]);

    // Cancel head order at 340000.
    const cHead = engine.cancelOrder('B1');
    assert.equal(cHead.success, true);

    // Remaining order at 340000 should be B3 and should execute first.
    const match = engine.placeOrder({ orderId: 'S1', symbol: 'TCS', side: 'SELL', price: 339000, quantity: 35, timestamp: 5 });
    assert.deepEqual(
      match.trades.map((t) => ({ buyer: t.buyerOrderId, qty: t.quantity })),
      [
        { buyer: 'B3', qty: 30 },
        { buyer: 'B4', qty: 5 },
      ]
    );

    // 340000 level must be removed from book entirely.
    assert.deepEqual(engine.getOrderBook('TCS').bids, [
      { price: 339000, quantity: 10, orderCount: 1 },
    ]);

    // Cancel last remaining order -> book becomes empty.
    const cTail = engine.cancelOrder('B4');
    assert.equal(cTail.success, true);
    assert.equal(cTail.cancelledQuantity, 10);
    assert.equal(engine.getOrderBook('TCS').bestBid, null);
    assert.equal(engine.getOrderBook('TCS').bids.length, 0);
  });

  test(`${name}: cancelling unknown, already filled, or already cancelled orders fails gracefully`, () => {
    const engine = createEngine();
    assert.deepEqual(engine.cancelOrder('DOES-NOT-EXIST'), {
      success: false,
      orderId: 'DOES-NOT-EXIST',
      reason: 'ORDER_NOT_FOUND',
    });

    engine.placeOrder({ orderId: 'S1', symbol: 'INFY', side: 'SELL', price: 150000, quantity: 10, timestamp: 1 });
    engine.placeOrder({ orderId: 'B1', symbol: 'INFY', side: 'BUY', price: 150000, quantity: 10, timestamp: 2 });

    const filledCancel = engine.cancelOrder('S1');
    assert.equal(filledCancel.success, false);
    assert.equal(filledCancel.reason, 'ALREADY_FILLED');

    engine.placeOrder({ orderId: 'B2', symbol: 'INFY', side: 'BUY', price: 148000, quantity: 5, timestamp: 3 });
    assert.equal(engine.cancelOrder('B2').success, true);
    const repeatCancel = engine.cancelOrder('B2');
    assert.equal(repeatCancel.success, false);
    assert.equal(repeatCancel.reason, 'ALREADY_CANCELLED');
  });

  test(`${name}: cancelling a partially filled order preserves filledQuantity`, () => {
    const engine = createEngine();
    engine.placeOrder({ orderId: 'S1', symbol: 'HDFCBANK', side: 'SELL', price: 170000, quantity: 100, timestamp: 1 });
    engine.placeOrder({ orderId: 'B1', symbol: 'HDFCBANK', side: 'BUY', price: 170000, quantity: 40, timestamp: 2 });

    const res = engine.cancelOrder('S1');
    assert.equal(res.success, true);
    assert.equal(res.cancelledQuantity, 60);

    const order = engine.getOrder('S1');
    assert.equal(order.status, 'CANCELLED');
    assert.equal(order.originalQuantity, 100);
    assert.equal(order.filledQuantity, 40);
    assert.equal(order.cancelledQuantity, 60);
    assert.equal(order.remainingQuantity, 0);
    assert.equal(engine.getOrderBook('HDFCBANK').asks.length, 0);
  });
}
