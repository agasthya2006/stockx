'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

test('Ask AI API: returns live insights and answers stock, timing, comparison, portfolio, and engine queries', async () => {
  const ctx = createApp({ dbPath: ':memory:', allowBenchmarkFileFallback: true });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${ctx.server.address().port}`;

  try {
    const insRes = await fetch(`${baseUrl}/api/ai/insights`);
    assert.equal(insRes.status, 200);
    const ins = await insRes.json();
    assert.equal(ins.signals.length, 6);
    assert.equal(ins.marketSessionGuide.length, 4);
    assert.ok(ins.topBuyPick && ins.topSellPick);

    const ask = async (question) => {
      const r = await fetch(`${baseUrl}/api/ai/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, traderId: 'Aarav' }),
      });
      return { status: r.status, body: await r.json() };
    };

    const empty = await ask('   ');
    assert.equal(empty.status, 400);

    const stock = await ask('Should I buy RELIANCE?');
    assert.equal(stock.status, 200);
    assert.equal(stock.body.type, 'stock_analysis');
    assert.equal(stock.body.symbol, 'RELIANCE');

    const cmp = await ask('Compare TCS vs INFY');
    assert.equal(cmp.status, 200);
    assert.equal(cmp.body.type, 'comparison');

    const timing = await ask('What is the best time to buy and sell stocks?');
    assert.equal(timing.status, 200);
    assert.equal(timing.body.type, 'timing');

    const portfolio = await ask('Review my portfolio');
    assert.equal(portfolio.status, 200);
    assert.equal(portfolio.body.type, 'portfolio');

    const engine = await ask('Explain AVL benchmark results');
    assert.equal(engine.status, 200);
    assert.equal(engine.body.type, 'engine');
  } finally {
    await new Promise((resolve) => ctx.io.close(resolve));
    ctx.db.close();
  }
});
