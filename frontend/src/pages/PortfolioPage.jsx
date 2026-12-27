import { Wallet, TrendingUp, Lock, Coins } from 'lucide-react';
import { formatINR, formatNumber, formatDateTime } from '../utils/format';

export function PortfolioPage({ portfolio, traderId, onSelectSymbol, onNavigate }) {
  if (!portfolio) {
    return <div className="ao-card p-6 text-xs text-ao-muted">Loading portfolio for {traderId}...</div>;
  }

  const totalPnlPos = portfolio.totalPnl >= 0;
  const unrealPos = portfolio.unrealizedPnl >= 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ao-heading">Portfolio · {portfolio.traderId}</h1>
          <p className="text-xs text-ao-muted">
            Virtual holdings, margin reservation, P&amp;L, and exact integer-paise settlement ledger
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="ao-card p-4">
          <div className="flex items-center gap-2 text-[11px] text-ao-muted mb-1">
            <Wallet className="w-3.5 h-3.5 text-ao-buy" />
            Available Virtual Cash
          </div>
          <div className="num text-xl font-bold text-ao-buy">{formatINR(portfolio.availableCash)}</div>
          <div className="num text-[11px] text-ao-subtle mt-1">
            Total Cash: {formatINR(portfolio.cashBalance)}
          </div>
        </div>

        <div className="ao-card p-4">
          <div className="flex items-center gap-2 text-[11px] text-ao-muted mb-1">
            <Lock className="w-3.5 h-3.5 text-ao-amber" />
            Locked in Open BUYs
          </div>
          <div className="num text-xl font-bold text-ao-heading">{formatINR(portfolio.lockedCash)}</div>
          <div className="text-[11px] text-ao-subtle mt-1">Released on fill or cancel</div>
        </div>

        <div className="ao-card p-4">
          <div className="flex items-center gap-2 text-[11px] text-ao-muted mb-1">
            <Coins className="w-3.5 h-3.5 text-blue-400" />
            Holdings Value
          </div>
          <div className="num text-xl font-bold text-ao-heading">
            {formatINR(portfolio.currentHoldingsValue)}
          </div>
          <div className="num text-[11px] text-ao-subtle mt-1">
            Invested: {formatINR(portfolio.investedValue)}
          </div>
        </div>

        <div className="ao-card p-4">
          <div className="flex items-center gap-2 text-[11px] text-ao-muted mb-1">
            <TrendingUp className={`w-3.5 h-3.5 ${totalPnlPos ? 'text-ao-buy' : 'text-ao-sell'}`} />
            Total P&amp;L
          </div>
          <div className={`num text-xl font-bold ${totalPnlPos ? 'text-ao-buy' : 'text-ao-sell'}`}>
            {totalPnlPos ? '+' : ''}
            {formatINR(portfolio.totalPnl)}
          </div>
          <div className="num text-[11px] text-ao-subtle mt-1">
            Unrealized: <span className={unrealPos ? 'text-ao-buy' : 'text-ao-sell'}>{formatINR(portfolio.unrealizedPnl)}</span> · Realized: {formatINR(portfolio.realizedPnl)}
          </div>
        </div>
      </div>

      {/* Holdings Table */}
      <div className="ao-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-ao-border">
          <h2 className="text-xs font-semibold text-ao-heading tracking-wide">
            Simulated Holdings ({portfolio.holdings.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-ao-panel/80 border-b border-ao-border">
              <tr>
                <th className="ao-th">Symbol</th>
                <th className="ao-th text-right">Qty</th>
                <th className="ao-th text-right">Locked</th>
                <th className="ao-th text-right">Avg. Cost</th>
                <th className="ao-th text-right">LTP</th>
                <th className="ao-th text-right">Current Value</th>
                <th className="ao-th text-right">Unrealized P&amp;L</th>
                <th className="ao-th text-right">Trade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ao-border/50">
              {portfolio.holdings.map((h) => {
                const pos = h.unrealizedPnl >= 0;
                return (
                  <tr key={h.symbol} className="hover:bg-ao-hover/60 transition-colors">
                    <td className="ao-td">
                      <div className="font-semibold text-ao-heading">{h.symbol}</div>
                      <div className="text-[10px] text-ao-muted">{h.name}</div>
                    </td>
                    <td className="ao-td num text-right text-ao-heading font-medium">
                      {formatNumber(h.quantity)}
                    </td>
                    <td className="ao-td num text-right text-ao-amber">
                      {h.lockedQuantity > 0 ? formatNumber(h.lockedQuantity) : '—'}
                    </td>
                    <td className="ao-td num text-right text-ao-muted">{formatINR(h.avgCost)}</td>
                    <td className="ao-td num text-right text-ao-heading font-semibold">
                      {formatINR(h.ltp)}
                    </td>
                    <td className="ao-td num text-right text-ao-text">
                      {formatINR(h.currentValue)}
                    </td>
                    <td className={`ao-td num text-right font-semibold ${pos ? 'text-ao-buy' : 'text-ao-sell'}`}>
                      {pos ? '+' : ''}
                      {formatINR(h.unrealizedPnl)}{' '}
                      <span className="text-[10px] font-normal">
                        ({pos ? '+' : ''}
                        {h.unrealizedPnlPct.toFixed(2)}%)
                      </span>
                    </td>
                    <td className="ao-td text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol(h.symbol);
                          onNavigate('terminal');
                        }}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded bg-ao-primary/20 text-blue-300 border border-ao-primary/40 hover:bg-ao-primary hover:text-white transition-colors"
                      >
                        Trade
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transaction History */}
      <div className="ao-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-ao-border">
          <h2 className="text-xs font-semibold text-ao-heading tracking-wide">
            Transaction History ({portfolio.transactions.length})
          </h2>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full border-collapse">
            <thead className="bg-ao-panel/80 sticky top-0 border-b border-ao-border">
              <tr>
                <th className="ao-th">Tx ID</th>
                <th className="ao-th">Trade ID</th>
                <th className="ao-th">Symbol</th>
                <th className="ao-th">Type</th>
                <th className="ao-th text-right">Qty</th>
                <th className="ao-th text-right">Price</th>
                <th className="ao-th text-right">Cash Impact</th>
                <th className="ao-th text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ao-border/50">
              {portfolio.transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-xs text-ao-muted py-8">
                    No executed transactions for {portfolio.traderId} yet.
                  </td>
                </tr>
              ) : (
                portfolio.transactions.map((tx) => (
                  <tr key={tx.txId} className="hover:bg-ao-hover/60">
                    <td className="ao-td num text-ao-muted">{tx.txId}</td>
                    <td className="ao-td num text-blue-300">{tx.tradeId}</td>
                    <td className="ao-td font-semibold text-ao-heading">{tx.symbol}</td>
                    <td className="ao-td">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          tx.type === 'BUY'
                            ? 'bg-ao-buySoft text-ao-buy'
                            : 'bg-ao-sellSoft text-ao-sell'
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td className="ao-td num text-right text-ao-text">{formatNumber(tx.quantity)}</td>
                    <td className="ao-td num text-right text-ao-text">{formatINR(tx.price)}</td>
                    <td
                      className={`ao-td num text-right font-semibold ${
                        tx.amount >= 0 ? 'text-ao-buy' : 'text-ao-sell'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="ao-td num text-right text-ao-muted">
                      {formatDateTime(tx.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
