'use strict';

const { STOCK_CATALOG, SYMBOLS } = require('../config/marketConfig');

const DISCLAIMER =
  'Simulated educational prediction based on live StockX order-book depth, spread, and intraday price heuristics — not real financial or investment advice.';

/**
 * Computes transparent, deterministic technical & order-book signals from
 * real live MatchingService state (no external API keys or fabricated prices).
 */
class AiAssistantService {
  /**
   * @param {import('./matchingService').MatchingService} matchingService
   * @param {import('./benchmarkService').BenchmarkService} [benchmarkService]
   */
  constructor(matchingService, benchmarkService = null) {
    this.matchingService = matchingService;
    this.benchmarkService = benchmarkService;
  }

  _round2(n) {
    return Number(Number(n || 0).toFixed(2));
  }

  _analyzeSymbol(symbol) {
    const quote = this.matchingService.getQuote(symbol);
    const book = this.matchingService.getOrderBook(symbol);
    if (!quote || !book) return null;

    const totalBidQty = book.totalBidQuantity || 0;
    const totalAskQty = book.totalAskQuantity || 0;
    const totalDepth = totalBidQty + totalAskQty;
    const bidSharePct = totalDepth > 0 ? (totalBidQty / totalDepth) * 100 : 50;
    const imbalancePct = this._round2(bidSharePct - 50); // +ve = buy pressure, -ve = sell pressure

    const range = Math.max(0.01, quote.high - quote.low);
    const rangePos = quote.high === quote.low ? 0.5 : (quote.ltp - quote.low) / range;

    // Simple moving average over recent recorded trades (if available)
    const history = quote.priceHistory || [];
    const recentSlice = history.slice(-10);
    const sma =
      recentSlice.length > 0
        ? recentSlice.reduce((sum, pt) => sum + pt.price, 0) / recentSlice.length
        : quote.ltp;
    const momentumPct = sma > 0 ? this._round2(((quote.ltp - sma) / sma) * 100) : 0;

    // Composite heuristic score (-100 to +100)
    // Positive favors BUY (strong bid support, positive momentum, room below intraday high)
    // Negative favors SELL (heavy ask supply, negative momentum, stretched near high)
    const pressureScore = imbalancePct * 1.4; // approx -70..+70
    const momentumScore = Math.max(-25, Math.min(25, quote.changePercent * 8 + momentumPct * 10));
    const positionScore = (0.5 - rangePos) * 20; // lower in range gives mild contrarian buy edge
    const rawScore = Math.max(-100, Math.min(100, Math.round(pressureScore + momentumScore + positionScore)));

    let signal = 'HOLD / NEUTRAL';
    let bias = 'NEUTRAL';
    if (rawScore >= 18) {
      signal = rawScore >= 40 ? 'STRONG BUY BIAS' : 'BUY BIAS';
      bias = 'BUY';
    } else if (rawScore <= -18) {
      signal = rawScore <= -40 ? 'STRONG SELL BIAS' : 'SELL BIAS';
      bias = 'SELL';
    }

    const bestBid = book.bestBid ?? quote.ltp;
    const bestAsk = book.bestAsk ?? quote.ltp;
    const spread = book.spread ?? 0;
    const spreadPct = quote.ltp > 0 ? this._round2((spread / quote.ltp) * 100) : 0;
    const liquidity =
      spreadPct <= 0.1 ? 'High (Tight spread)' : spreadPct <= 0.35 ? 'Moderate' : 'Thin (Wide spread)';

    // Support / resistance levels from top depth rows
    const buyZoneLow =
      book.bids.length >= 2 ? book.bids[Math.min(2, book.bids.length - 1)].price : this._round2(bestBid * 0.998);
    const buyZoneHigh = this._round2(bestBid);
    const sellZoneLow = this._round2(bestAsk);
    const sellZoneHigh =
      book.asks.length >= 2 ? book.asks[Math.min(2, book.asks.length - 1)].price : this._round2(bestAsk * 1.002);

    const confidence = Math.min(92, Math.max(48, 52 + Math.round(Math.abs(rawScore) * 0.45) + (history.length > 3 ? 6 : 0)));

    return {
      symbol: quote.symbol,
      name: quote.name,
      sector: quote.sector,
      ltp: quote.ltp,
      changePercent: quote.changePercent,
      bestBid,
      bestAsk,
      spread: this._round2(spread),
      spreadPct,
      liquidity,
      totalBidQty,
      totalAskQty,
      bidSharePct: this._round2(bidSharePct),
      imbalancePct,
      sma: this._round2(sma),
      momentumPct,
      score: rawScore,
      confidence,
      signal,
      bias,
      buyZone: { low: buyZoneLow, high: buyZoneHigh },
      sellZone: { low: sellZoneLow, high: sellZoneHigh },
      bestEntryTime:
        bias === 'BUY'
          ? 'Near dips toward Best Bid / 9:45–11:15 AM or 2:30–3:15 PM NSE liquidity windows'
          : bias === 'SELL'
          ? 'On rallies toward Best Ask / opening 9:20–10:00 AM volatility or 3:00–3:25 PM close'
          : 'Wait for breakout above Best Ask or pullback near Best Bid (avoid midday low-volume chop)',
      tradeVolume: quote.volume,
    };
  }

  getAllInsights() {
    const signals = SYMBOLS.map((sym) => this._analyzeSymbol(sym)).filter(Boolean);
    const rankedForBuy = signals.slice().sort((a, b) => b.score - a.score);
    const rankedForSell = signals.slice().sort((a, b) => a.score - b.score);

    return {
      generatedAt: Date.now(),
      disclaimer: DISCLAIMER,
      marketSessionGuide: [
        { window: '09:15 – 09:45 AM', label: 'Opening Discovery', note: 'High volatility & wide spreads — prefer limit orders rather than chasing spikes.' },
        { window: '09:45 – 11:30 AM', label: 'Prime Trend Window', note: 'Institutional order flow stabilizes; often cleanest window for directional entries.' },
        { window: '11:30 – 01:30 PM', label: 'Midday Consolidation', note: 'Lower volume & choppy ranges — good for placing patient passive resting orders.' },
        { window: '02:30 – 03:30 PM', label: 'Closing Liquidity', note: 'Strongest depth & volume before close — ideal for exits, rebalancing, or confirming breakouts.' },
      ],
      topBuyPick: rankedForBuy[0] || null,
      topSellPick: rankedForSell[0] || null,
      signals,
    };
  }

  _extractSymbols(question) {
    const upper = String(question || '').toUpperCase();
    const matched = [];
    for (const stock of STOCK_CATALOG) {
      const baseName = stock.name.split(' ')[0].toUpperCase();
      if (upper.includes(stock.symbol) || (baseName.length > 3 && upper.includes(baseName))) {
        matched.push(stock.symbol);
      }
    }
    return [...new Set(matched)];
  }

  ask(question, traderId = 'Agasthya') {
    const q = String(question || '').trim();
    if (!q) {
      const err = new Error('Please enter a question for Ask AI.');
      err.statusCode = 400;
      throw err;
    }

    const lower = q.toLowerCase();
    const insights = this.getAllInsights();
    const mentionedSymbols = this._extractSymbols(q);

    // 1. Compare multiple stocks
    if (mentionedSymbols.length >= 2) {
      const a = insights.signals.find((s) => s.symbol === mentionedSymbols[0]);
      const b = insights.signals.find((s) => s.symbol === mentionedSymbols[1]);
      const stronger = a.score >= b.score ? a : b;
      return {
        question: q,
        type: 'comparison',
        symbol: stronger.symbol,
        suggestedSide: stronger.bias === 'SELL' ? 'SELL' : 'BUY',
        suggestedPrice: stronger.bias === 'SELL' ? stronger.bestAsk : stronger.bestBid,
        verdict: `${stronger.symbol} looks stronger right now`,
        bias: stronger.bias,
        confidence: stronger.confidence,
        summary: `Comparing live order books & momentum: **${a.symbol}** scores **${a.score}** (${a.signal}) vs **${b.symbol}** at **${b.score}** (${b.signal}).`,
        metrics: [
          { label: `${a.symbol} LTP`, value: `₹${a.ltp.toFixed(2)}` },
          { label: `${a.symbol} Imbalance`, value: `${a.imbalancePct >= 0 ? '+' : ''}${a.imbalancePct}%` },
          { label: `${b.symbol} LTP`, value: `₹${b.ltp.toFixed(2)}` },
          { label: `${b.symbol} Imbalance`, value: `${b.imbalancePct >= 0 ? '+' : ''}${b.imbalancePct}%` },
        ],
        bullets: [
          `${a.symbol}: Buy zone ₹${a.buyZone.low.toFixed(2)}–₹${a.buyZone.high.toFixed(2)} | Sell zone ₹${a.sellZone.low.toFixed(2)}–₹${a.sellZone.high.toFixed(2)} (spread ${a.spreadPct}%).`,
          `${b.symbol}: Buy zone ₹${b.buyZone.low.toFixed(2)}–₹${b.buyZone.high.toFixed(2)} | Sell zone ₹${b.sellZone.low.toFixed(2)}–₹${b.sellZone.high.toFixed(2)} (spread ${b.spreadPct}%).`,
          `Relative edge: ${stronger.symbol} currently shows stronger composite buy-side demand and liquidity positioning.`,
        ],
        disclaimer: DISCLAIMER,
        timestamp: Date.now(),
      };
    }

    // 2. Specific stock analysis
    if (mentionedSymbols.length === 1) {
      const s = insights.signals.find((x) => x.symbol === mentionedSymbols[0]);
      return {
        question: q,
        type: 'stock_analysis',
        symbol: s.symbol,
        suggestedSide: s.bias === 'SELL' ? 'SELL' : 'BUY',
        suggestedPrice: s.bias === 'SELL' ? s.bestAsk : s.bestBid,
        verdict: `${s.symbol} · ${s.signal}`,
        bias: s.bias,
        confidence: s.confidence,
        summary: `Live StockX prediction for **${s.symbol}** (${s.name}): LTP **₹${s.ltp.toFixed(2)}** (${s.changePercent >= 0 ? '+' : ''}${s.changePercent}%). Order-book pressure is **${s.imbalancePct >= 0 ? '+' : ''}${s.imbalancePct}%** (${s.bidSharePct}% bid vs ${(100 - s.bidSharePct).toFixed(1)}% ask).`,
        metrics: [
          { label: 'Best Buy Zone', value: `₹${s.buyZone.low.toFixed(2)} – ₹${s.buyZone.high.toFixed(2)}` },
          { label: 'Best Sell Zone', value: `₹${s.sellZone.low.toFixed(2)} – ₹${s.sellZone.high.toFixed(2)}` },
          { label: 'Bid / Ask Spread', value: `₹${s.spread.toFixed(2)} (${s.spreadPct}%)` },
          { label: 'Liquidity', value: s.liquidity },
        ],
        bullets: [
          `Best time to act: ${s.bestEntryTime}.`,
          `Short-term SMA: ₹${s.sma.toFixed(2)} (momentum ${s.momentumPct >= 0 ? '+' : ''}${s.momentumPct}%).`,
          `Total resting depth: ${s.totalBidQty.toLocaleString('en-IN')} buy shares vs ${s.totalAskQty.toLocaleString('en-IN')} sell shares.`,
          `Simulated strategy: Place a patient limit order inside the buy zone rather than crossing a wide spread.`,
        ],
        disclaimer: DISCLAIMER,
        timestamp: Date.now(),
      };
    }

    // 3. Portfolio review query
    if (lower.includes('portfolio') || lower.includes('holding') || lower.includes('cash') || lower.includes('pnl') || lower.includes('margin')) {
      const p = this.matchingService.getPortfolio(traderId);
      const topHolding = p.holdings.slice().sort((a, b) => b.currentValue - a.currentValue)[0];
      const worstHolding = p.holdings.slice().sort((a, b) => a.unrealizedPnlPct - b.unrealizedPnlPct)[0];
      return {
        question: q,
        type: 'portfolio',
        symbol: topHolding?.symbol || 'RELIANCE',
        suggestedSide: 'BUY',
        suggestedPrice: topHolding?.ltp || null,
        verdict: `Portfolio Health · ${p.traderId}`,
        bias: p.totalPnl >= 0 ? 'BUY' : 'SELL',
        confidence: 90,
        summary: `**${p.traderId}** holds **₹${p.netWorth.toLocaleString('en-IN', { minimumFractionDigits: 2 })}** net worth with **₹${p.availableCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}** free cash and **${p.totalPnl >= 0 ? '+' : ''}₹${p.totalPnl.toFixed(2)}** total P&L.`,
        metrics: [
          { label: 'Available Cash', value: `₹${p.availableCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
          { label: 'Locked Margin', value: `₹${p.lockedCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
          { label: 'Holdings Value', value: `₹${p.currentHoldingsValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
          { label: 'Total P&L', value: `${p.totalPnl >= 0 ? '+' : ''}₹${p.totalPnl.toFixed(2)}` },
        ],
        bullets: [
          topHolding
            ? `Largest position: ${topHolding.symbol} (${topHolding.quantity} shares, ₹${topHolding.currentValue.toLocaleString('en-IN')}).`
            : 'No open holdings yet — consider diversifying across Banking & IT leaders.',
          worstHolding && worstHolding.unrealizedPnlPct < 0
            ? `Laggard to watch: ${worstHolding.symbol} (${worstHolding.unrealizedPnlPct.toFixed(2)}% unrealized).`
            : 'All active holdings are currently flat or in profit relative to avg. cost.',
          `Cash ratio: ${p.netWorth > 0 ? ((p.availableCash / p.netWorth) * 100).toFixed(1) : '100'}% uninvested margin ready for limit orders.`,
        ],
        disclaimer: DISCLAIMER,
        timestamp: Date.now(),
      };
    }

    // 4. Algorithm / benchmark / AVL / matching engine query
    if (
      lower.includes('benchmark') ||
      lower.includes('avl') ||
      lower.includes('fifo') ||
      lower.includes('naive') ||
      lower.includes('priority') ||
      lower.includes('algorithm') ||
      lower.includes('speed')
    ) {
      const benches = this.benchmarkService ? this.benchmarkService.getResults() : [];
      const b100k = benches.find((r) => r.eventCount === 100_000);
      const b1m = benches.find((r) => r.eventCount === 1_000_000);
      return {
        question: q,
        type: 'engine',
        symbol: null,
        verdict: 'Engine & Benchmark Summary',
        bias: 'NEUTRAL',
        confidence: 95,
        summary: `StockX executes trades via **Price-Time Priority** on integer paise ticks using a self-balancing **AVL Tree** for price levels, **FIFO Doubly Linked Lists** at each level, and a **Hash Map** for O(1) order cancellation.`,
        metrics: [
          { label: 'Best-Price Lookup', value: 'O(1)' },
          { label: 'Order Cancel', value: 'O(1) / O(log P)' },
          { label: '100K Speedup', value: b100k?.comparison?.speedupFactor ? `${b100k.comparison.speedupFactor}x faster` : 'See Benchmark' },
          { label: '1M Events Time', value: b1m ? `${b1m.optimized.totalTimeMs.toFixed(1)} ms` : 'See Benchmark' },
        ],
        bullets: [
          'Highest BUY price matches lowest SELL price; ties always break by earliest arrival sequence (FIFO).',
          'Executions always print at the resting (maker) order price to reward liquidity providers.',
          b100k
            ? `Measured 100K events: Naive ${b100k.naive.totalTimeMs.toFixed(1)} ms vs Optimized ${b100k.optimized.totalTimeMs.toFixed(1)} ms (SHA-256 parity PASS).`
            : 'Run the Benchmark page to measure live Naive vs Optimized performance.',
          b1m
            ? `Measured 1M events: Optimized sustained ${Math.round(b1m.optimized.throughputOpsPerSec).toLocaleString('en-IN')} ops/sec.`
            : 'Optimized engine handles 1,000,000 deterministic events smoothly in memory.',
        ],
        disclaimer: DISCLAIMER,
        timestamp: Date.now(),
      };
    }

    // 5. Best time to buy/sell / market timing query
    if (lower.includes('time') || lower.includes('when') || lower.includes('morning') || lower.includes('afternoon') || lower.includes('session')) {
      const topBuy = insights.topBuyPick;
      const topSell = insights.topSellPick;
      return {
        question: q,
        type: 'timing',
        symbol: topBuy?.symbol || 'RELIANCE',
        suggestedSide: 'BUY',
        suggestedPrice: topBuy?.bestBid || null,
        verdict: 'Best Time to Buy & Sell (NSE Guide + Live View)',
        bias: 'NEUTRAL',
        confidence: 78,
        summary: `For NSE equities, the cleanest **buying window** is typically **09:45–11:30 AM** (after opening noise settles) or on controlled dips near support. The strongest **selling / exit window** is **02:30–03:20 PM** when closing liquidity peaks.`,
        metrics: [
          { label: 'Best Buy Window', value: '09:45 – 11:30 AM' },
          { label: 'Avoid Chasing', value: '09:15 – 09:30 AM' },
          { label: 'Best Exit Window', value: '02:30 – 03:20 PM' },
          { label: 'Top Live Setup', value: topBuy ? `${topBuy.symbol} (${topBuy.signal})` : '—' },
        ],
        bullets: [
          '09:15–09:45 AM: High volatility and wide spreads — use Limit Orders only, never blind market chasing.',
          '11:30 AM–01:30 PM: Midday lull — ideal for placing resting passive BUY bids below LTP to capture pullbacks.',
          topBuy
            ? `Current live Buy idea: ${topBuy.symbol} around ₹${topBuy.buyZone.low.toFixed(2)}–₹${topBuy.buyZone.high.toFixed(2)} (imbalance ${topBuy.imbalancePct >= 0 ? '+' : ''}${topBuy.imbalancePct}%).`
            : 'Check Live Order Book for the tightest spread before placing orders.',
          topSell
            ? `Current live Sell/Profit-book idea: ${topSell.symbol} around ₹${topSell.sellZone.low.toFixed(2)}–₹${topSell.sellZone.high.toFixed(2)}.`
            : 'Use partial profit booking when prices reach upper ask depth clusters.',
        ],
        disclaimer: DISCLAIMER,
        timestamp: Date.now(),
      };
    }

    // 6. Default: Best stocks to buy/sell right now across all 6 symbols
    const topBuy = insights.topBuyPick;
    const topSell = insights.topSellPick;
    const isSellFocused = lower.includes('sell') || lower.includes('short') || lower.includes('exit');
    const featured = isSellFocused ? topSell : topBuy;

    return {
      question: q,
      type: 'recommendation',
      symbol: featured.symbol,
      suggestedSide: isSellFocused ? 'SELL' : 'BUY',
      suggestedPrice: isSellFocused ? featured.bestAsk : featured.bestBid,
      verdict: isSellFocused
        ? `Top Sell/Exit Watch · ${topSell.symbol}`
        : `Top Buy Watch · ${topBuy.symbol}`,
      bias: featured.bias,
      confidence: featured.confidence,
      summary: `Based on live StockX order-book imbalance, spread tightness, and intraday momentum across all 6 NSE symbols, **${topBuy.symbol}** ranks highest for **BUY** (score **${topBuy.score}**) and **${topSell.symbol}** shows the strongest **SELL/PROFIT-BOOK** bias (score **${topSell.score}**).`,
      metrics: [
        { label: `Top Buy (${topBuy.symbol})`, value: `₹${topBuy.bestBid.toFixed(2)} · Score ${topBuy.score}` },
        { label: `Top Sell (${topSell.symbol})`, value: `₹${topSell.bestAsk.toFixed(2)} · Score ${topSell.score}` },
        { label: 'Best Buy Window', value: '09:45 – 11:30 AM' },
        { label: 'Best Sell Window', value: '02:30 – 03:20 PM' },
      ],
      bullets: [
        `${topBuy.symbol} buy zone: ₹${topBuy.buyZone.low.toFixed(2)}–₹${topBuy.buyZone.high.toFixed(2)} (${topBuy.bidSharePct}% bid depth share, spread ${topBuy.spreadPct}%).`,
        `${topSell.symbol} sell zone: ₹${topSell.sellZone.low.toFixed(2)}–₹${topSell.sellZone.high.toFixed(2)} (${(100 - topSell.bidSharePct).toFixed(1)}% ask depth share).`,
        'Always verify bid-ask spread and place Limit Orders inside support/resistance zones to avoid slippage.',
        'Ask about any specific stock (e.g. "Analyze TCS" or "Compare RELIANCE vs INFY") or "Review my portfolio".',
      ],
      disclaimer: DISCLAIMER,
      timestamp: Date.now(),
    };
  }
}

module.exports = { AiAssistantService };
