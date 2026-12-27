import { formatINR } from '../utils/format';

export function WatchlistPanel({ quotes = [], selectedSymbol, onSelectSymbol }) {
  return (
    <div className="ao-card flex flex-col overflow-hidden h-full">
      <div className="px-3 py-2.5 border-b border-ao-border flex items-center justify-between">
        <span className="text-xs font-semibold text-ao-text tracking-wide">
          NSE Watchlist
        </span>
        <span className="text-[10px] text-ao-muted num">{quotes.length} / 6</span>
      </div>

      <div className="divide-y divide-ao-border/70 overflow-y-auto">
        {quotes.map((q) => {
          const active = q.symbol === selectedSymbol;
          const up = q.changeTicks >= 0;
          return (
            <button
              key={q.symbol}
              onClick={() => onSelectSymbol(q.symbol)}
              className={`w-full px-3 py-2.5 flex items-center justify-between text-left transition-colors relative ${
                active ? 'bg-ao-primary/15' : 'hover:bg-ao-hover'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-ao-primary" />
              )}
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-semibold ${active ? 'text-ao-heading' : 'text-ao-text'}`}>
                    {q.symbol}
                  </span>
                  <span className="text-[9px] font-medium px-1 rounded bg-ao-bg text-ao-subtle border border-ao-border">
                    NSE
                  </span>
                </div>
                <div className="text-[10px] text-ao-muted truncate mt-0.5">{q.name}</div>
              </div>

              <div className="text-right shrink-0">
                <div className={`num text-xs font-semibold ${up ? 'text-ao-buy' : 'text-ao-sell'}`}>
                  {formatINR(q.ltp)}
                </div>
                <div className={`num text-[10px] ${up ? 'text-ao-buy/85' : 'text-ao-sell/85'}`}>
                  {up ? '+' : ''}
                  {q.changePercent.toFixed(2)}%
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
