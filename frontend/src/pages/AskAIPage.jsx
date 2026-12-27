import { useEffect, useState } from 'react';
import {
  Sparkles,
  Send,
  Clock,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  ArrowRight,
  Info,
} from 'lucide-react';
import { api } from '../services/api';
import { formatINR, formatTime } from '../utils/format';

const QUICK_PROMPTS = [
  'Best stock to buy right now?',
  'Best time to buy and sell stocks?',
  'Analyze RELIANCE order book',
  'Compare TCS vs INFY',
  'Review my portfolio',
  'Explain Price-Time Priority & benchmark',
];

function renderBold(text) {
  const parts = String(text || '').split(/(\*\*.*?\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} className="text-ao-heading font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

function biasStyle(bias) {
  if (bias === 'BUY') return 'bg-ao-buySoft text-ao-buy border-ao-buy/35';
  if (bias === 'SELL') return 'bg-ao-sellSoft text-ao-sell border-ao-sell/35';
  return 'bg-slate-500/15 text-ao-muted border-ao-border';
}

function BiasIcon({ bias }) {
  if (bias === 'BUY') return <TrendingUp className="w-3.5 h-3.5" />;
  if (bias === 'SELL') return <TrendingDown className="w-3.5 h-3.5" />;
  return <Minus className="w-3.5 h-3.5" />;
}

export function AskAIPage({ traderId, onSelectSymbol, onPriceClick, onNavigate }) {
  const [insights, setInsights] = useState(null);
  const [loadingInsights, setLoadingInsights] = useState(true);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState(null);
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      id: 'welcome',
      verdict: 'Ask AI · Live Market & Timing Assistant',
      bias: 'NEUTRAL',
      summary:
        'Ask me about **any NSE stock**, the **best time to buy or sell**, **live order-book imbalance**, **your portfolio**, or **StockX AVL/FIFO benchmark results**.',
      metrics: [],
      bullets: [
        'All signals are calculated live from StockX resting order books, spreads, and price history.',
        'Predictions are simulated educational insights — not real financial advice.',
      ],
      timestamp: Date.now(),
    },
  ]);

  const loadInsights = async () => {
    try {
      setLoadingInsights(true);
      const data = await api.getAiInsights();
      setInsights(data);
    } catch (err) {
      setError(err.message || 'Unable to load AI market insights.');
    } finally {
      setLoadingInsights(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  const handleAsk = async (promptText) => {
    const q = String(promptText ?? question).trim();
    if (!q || asking) return;
    setError(null);
    setQuestion('');

    const userMsg = {
      role: 'user',
      id: `u-${Date.now()}`,
      text: q,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);

    setAsking(true);
    try {
      const res = await api.askAi(q, traderId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          id: `a-${Date.now()}`,
          ...res,
        },
      ]);
      // Keep signal strip fresh after queries
      api.getAiInsights().then(setInsights).catch(() => {});
    } catch (err) {
      setError(err.message || 'Ask AI request failed.');
    } finally {
      setAsking(false);
    }
  };

  const handleOpenInTerminal = (symbol, price, side) => {
    if (!symbol) return;
    onSelectSymbol(symbol);
    if (price) onPriceClick(price, side || 'BUY');
    onNavigate('terminal');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-ao-heading flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-400" />
            Ask AI — Market &amp; Timing Assistant
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-ao-primary/20 text-blue-300 border border-ao-primary/40">
              LIVE PREDICTIONS (SIM)
            </span>
          </h1>
          <p className="text-xs text-ao-muted mt-0.5">
            Live order-book pressure, spread &amp; momentum heuristics across all 6 NSE stocks
          </p>
        </div>

        <button
          type="button"
          onClick={loadInsights}
          disabled={loadingInsights}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md bg-ao-panel border border-ao-border hover:border-ao-primary/60 text-ao-text transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingInsights ? 'animate-spin' : ''}`} />
          Refresh Signals
        </button>
      </div>

      {/* Simulation Disclaimer */}
      <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
        <Info className="w-4 h-4 text-ao-amber shrink-0" />
        <span>
          Educational simulation only: signals and buy/sell zones are computed deterministically from live StockX order books, spreads, and price momentum—not real financial or investment advice.
        </span>
      </div>

      {/* Live 6-Stock Signal Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {(insights?.signals || []).map((s) => (
          <button
            key={s.symbol}
            type="button"
            onClick={() => handleAsk(`Analyze ${s.symbol} order book and best buy/sell price`)}
            className="ao-card p-3.5 text-left hover:border-ao-primary/65 transition-colors group"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-ao-heading">{s.symbol}</span>
                  <span className="text-[10px] text-ao-subtle">{s.sector}</span>
                </div>
                <div className="num text-base font-bold text-ao-heading mt-0.5">{formatINR(s.ltp)}</div>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${biasStyle(
                  s.bias
                )}`}
              >
                <BiasIcon bias={s.bias} />
                {s.signal}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-ao-border/70 text-[10px]">
              <div>
                <div className="text-ao-subtle uppercase">Buy Zone</div>
                <div className="num font-medium text-ao-buy">
                  ₹{s.buyZone.low.toFixed(1)}–{s.buyZone.high.toFixed(1)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-ao-subtle uppercase">Sell Zone</div>
                <div className="num font-medium text-ao-sell">
                  ₹{s.sellZone.low.toFixed(1)}–{s.sellZone.high.toFixed(1)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] text-ao-muted mt-2">
              <span className="num">
                Bid pressure: {s.bidSharePct}% ({s.confidence}% conf.)
              </span>
              <span className="text-blue-400 group-hover:translate-x-0.5 transition-transform">
                Ask →
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Main layout: Chat Assistant + NSE Timing Guide */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Chat Panel */}
        <div className="xl:col-span-8 ao-card flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-ao-border flex items-center justify-between">
            <span className="text-xs font-semibold text-ao-heading">Query StockX AI Assistant</span>
            <span className="text-[10px] text-ao-muted">Trader: {traderId}</span>
          </div>

          {/* Quick Prompts */}
          <div className="px-4 py-2.5 border-b border-ao-border/70 bg-ao-panel/50 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={asking}
                onClick={() => handleAsk(prompt)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-ao-bg border border-ao-border text-ao-muted hover:text-ao-heading hover:border-ao-primary/60 transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] bg-ao-primary text-white text-xs px-3.5 py-2 rounded-lg rounded-br-sm">
                      <div>{msg.text}</div>
                      <div className="text-[9px] text-blue-200 text-right mt-1">
                        {formatTime(msg.timestamp)}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className="bg-ao-panel border border-ao-border rounded-lg p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-ao-heading flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                        {msg.verdict}
                      </span>
                      {msg.confidence && (
                        <span className="num text-[10px] px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-muted">
                          {msg.confidence}% est. conf.
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${biasStyle(
                        msg.bias
                      )}`}
                    >
                      {msg.bias}
                    </span>
                  </div>

                  <p className="text-xs text-ao-text leading-relaxed">{renderBold(msg.summary)}</p>

                  {msg.metrics && msg.metrics.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {msg.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="bg-ao-bg border border-ao-border rounded-md px-2.5 py-2"
                        >
                          <div className="text-[9px] uppercase tracking-wider text-ao-subtle">
                            {m.label}
                          </div>
                          <div className="num text-[11px] font-semibold text-ao-heading mt-0.5">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.bullets && msg.bullets.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-ao-muted list-disc pl-4">
                      {msg.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-ao-border/60">
                    <span className="text-[10px] text-ao-subtle">
                      {formatTime(msg.timestamp)} · Live order-book analytics
                    </span>
                    {msg.symbol && (
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenInTerminal(msg.symbol, msg.suggestedPrice, msg.suggestedSide)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-ao-heading transition-colors"
                      >
                        Trade {msg.symbol} ({msg.suggestedSide || 'BUY'})
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {asking && (
              <div className="flex items-center gap-2 text-xs text-ao-muted px-2 py-1">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-ao-primary border-t-transparent animate-spin" />
                Analyzing live order books &amp; momentum...
              </div>
            )}
          </div>

          {error && (
            <div className="mx-4 mb-2 p-2 rounded bg-ao-sellSoft border border-ao-sell/40 text-[11px] text-red-200">
              {error}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="p-3 border-t border-ao-border bg-ao-panel/60 flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask e.g. 'Should I buy TCS now?' or 'Best time to sell INFY?'"
              className="ao-input flex-1"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-ao-primary hover:bg-ao-primaryHover text-white transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Ask AI
            </button>
          </form>
        </div>

        {/* NSE Best Time to Buy/Sell Guide */}
        <div className="xl:col-span-4 ao-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-ao-border flex items-center gap-2">
            <Clock className="w-4 h-4 text-ao-amber" />
            <span className="text-xs font-semibold text-ao-heading">Best Time to Buy &amp; Sell (NSE)</span>
          </div>
          <div className="divide-y divide-ao-border/60">
            {(insights?.marketSessionGuide || []).map((win) => (
              <div key={win.window} className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ao-heading">{win.label}</span>
                  <span className="num text-[10px] font-medium px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-blue-300">
                    {win.window}
                  </span>
                </div>
                <p className="text-[11px] text-ao-muted mt-1 leading-relaxed">{win.note}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
