import { Activity, ChevronDown, Wallet, Wifi, WifiOff, Sun, Moon } from 'lucide-react';
import { formatINR, formatNumber } from '../utils/format';

export function TopBar({
  indices = [],
  connected = false,
  traderId,
  availableTraders = ['Agasthya', 'Ananya', 'Rohan', 'Vijaya'],
  onTraderChange,
  portfolio,
  engineStats,
  theme = 'dark',
  onToggleTheme,
}) {
  return (
    <header className="h-14 bg-ao-panel border-b border-ao-border px-4 flex items-center justify-between gap-4 shrink-0 z-20">
      {/* Left: StockX Angel One–style branding + Index tickers */}
      <div className="flex items-center gap-5 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-ao-primary to-blue-400 flex items-center justify-center shadow-sm">
            <Activity className="w-4 h-4 text-white" strokeWidth={2.5} />
          </div>
          <div className="leading-tight">
            <div className="font-bold text-[15px] tracking-tight text-ao-heading flex items-center gap-1.5">
              STOCKX
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-ao-primary/20 text-blue-300 border border-ao-primary/40">
                NSE SIM
              </span>
            </div>
            <div className="text-[10px] text-ao-muted hidden sm:block">
              Smart Stock Exchange Simulator
            </div>
          </div>
        </div>

        {/* Live Simulated Indices */}
        <div className="hidden lg:flex items-center gap-4 pl-4 border-l border-ao-border">
          {indices.map((idx) => {
            const up = idx.change >= 0;
            return (
              <div key={idx.name} className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-ao-muted tracking-wide">{idx.name}</span>
                <span className="num font-semibold text-ao-text">
                  {formatNumber(idx.value, 2)}
                </span>
                <span className={`num text-[11px] font-medium ${up ? 'text-ao-buy' : 'text-ao-sell'}`}>
                  {up ? '+' : ''}
                  {idx.change.toFixed(2)} ({up ? '+' : ''}
                  {idx.changePercent.toFixed(2)}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Market status, Available Margin, Trader selector */}
      <div className="flex items-center gap-3 shrink-0">
        {engineStats && (
          <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-ao-muted bg-ao-bg px-2.5 py-1 rounded-md border border-ao-border">
            <span>Trades:</span>
            <span className="num text-ao-text font-medium">
              {formatNumber(engineStats.executedTrades || 0)}
            </span>
          </div>
        )}

        <div
          className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
            connected
              ? 'bg-ao-buySoft text-ao-buy border-ao-buy/30'
              : 'bg-ao-sellSoft text-ao-sell border-ao-sell/30'
          }`}
          title={connected ? 'Socket.IO real-time feed connected' : 'Reconnecting to backend...'}
        >
          {connected ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-ao-buy animate-pulse" />
              <Wifi className="w-3 h-3" />
              <span className="hidden sm:inline">LIVE</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3" />
              <span className="hidden sm:inline">OFFLINE</span>
            </>
          )}
        </div>

        {/* Available Virtual Margin */}
        <div className="hidden md:flex items-center gap-2 bg-ao-bg border border-ao-border rounded-md px-3 py-1.5">
          <Wallet className="w-3.5 h-3.5 text-blue-400" />
          <div className="leading-none">
            <div className="text-[9px] uppercase tracking-wider text-ao-muted">Avail. Margin</div>
            <div className="num text-xs font-semibold text-ao-text mt-0.5">
              {portfolio ? formatINR(portfolio.availableCash) : '—'}
            </div>
          </div>
        </div>

        {/* Light / Dark Mode Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="flex items-center gap-1.5 bg-ao-card border border-ao-border hover:border-ao-primary/70 text-xs font-medium text-ao-text rounded-md px-2.5 py-1.5 transition-colors"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-ao-amber" />
              <span className="hidden lg:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-ao-primary" />
              <span className="hidden lg:inline">Dark</span>
            </>
          )}
        </button>

        {/* Trader Profile Selector (No auth/login) */}
        <div className="relative flex items-center">
          <select
            value={traderId}
            onChange={(e) => onTraderChange(e.target.value)}
            aria-label="Select simulated trader"
            className="appearance-none bg-ao-card border border-ao-border hover:border-ao-primary/70 text-xs font-semibold text-ao-text rounded-md pl-3 pr-7 py-1.5 cursor-pointer focus:outline-none focus:border-ao-primary transition-colors"
          >
            {availableTraders.map((t) => (
              <option key={t} value={t} className="bg-ao-panel text-ao-text">
                {t}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-ao-muted absolute right-2 pointer-events-none" />
        </div>
      </div>
    </header>
  );
}
