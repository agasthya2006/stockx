'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { generateEvents } = require('../benchmarks/generateEvents');
const { runBenchmarkForSize } = require('../benchmarks/runBenchmark');
const { createApp } = require('../server');

test('Benchmark generator: deterministic output and integer price ticks', () => {
  const s1 = generateEvents(5000, { seed: 12345 });
  const s2 = generateEvents(5000, { seed: 12345 });
  const s3 = generateEvents(5000, { seed: 99999 });

  assert.equal(s1.length, 5000);
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1.slice(0, 20), s3.slice(0, 20));

  let cancels = 0;
  for (const evt of s1) {
    if (evt.type === 'CANCEL') {
      cancels += 1;
    } else {
      assert.equal(Number.isSafeInteger(evt.price) && evt.price > 0, true);
      assert.equal(Number.isSafeInteger(evt.quantity) && evt.quantity > 0, true);
    }
  }
  const cancelRatio = cancels / s1.length;
  assert.ok(cancelRatio > 0.11 && cancelRatio < 0.19, `Expected ~15% cancels, got ${(cancelRatio * 100).toFixed(1)}%`);
});

test('Benchmark runner: computes real averaged metrics and passes full SHA-256 parity', () => {
  const res = runBenchmarkForSize(2000, { iterations: 2, seed: 777, includeNaive: true });
  assert.equal(res.eventCount, 2000);
  assert.equal(res.iterations, 2);
  assert.equal(res.verification.allPassed, true);
  assert.equal(res.verification.identicalTradeLogs, true);
  assert.equal(res.verification.identicalOrderBook, true);
  assert.equal(res.verification.identicalRemainingQuantities, true);
  assert.equal(res.verification.identicalCancellations, true);

  assert.ok(res.naive.totalTimeMs > 0);
  assert.ok(res.optimized.totalTimeMs > 0);
  assert.ok(res.naive.throughputOpsPerSec > 0);
  assert.ok(res.optimized.throughputOpsPerSec > 0);
  assert.ok(res.optimized.executedTrades > 0);
  assert.ok(res.optimized.insertionLatencyUs >= 0);
  assert.ok(res.optimized.matchingLatencyUs >= 0);
  assert.ok(res.optimized.cancellationLatencyUs >= 0);
});

test('Benchmark API: POST /api/benchmark/run executes, persists, and GET returns latest results', async () => {
  const ctx = createApp({ dbPath: ':memory:', seedInitialMarket: false });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${ctx.server.address().port}`;

  try {
    const runRes = await fetch(`${baseUrl}/api/benchmark/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventCount: 10000, iterations: 1, includeNaive: true }),
    });
    assert.equal(runRes.status, 200);
    const runBody = await runRes.json();
    assert.equal(runBody.executed.length, 1);
    assert.equal(runBody.executed[0].verification.allPassed, true);

    const getRes = await fetch(`${baseUrl}/api/benchmark/results`);
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.count, 1);
    assert.equal(getBody.results[0].eventCount, 10000);
  } finally {
    await new Promise((resolve) => ctx.io.close(resolve));
    ctx.db.close();
  }
});
