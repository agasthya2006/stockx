import { ArrowUpRight, Wallet, TrendingUp, Layers, Zap } from 'lucide-react';
import { WatchlistPanel } from '../components/WatchlistPanel';
import { OrderBookTable } from '../components/OrderBookTable';
import { OrderTicket } from '../components/OrderTicket';
import { TradesTable } from '../components/TradesTable';
import { PriceChart } from '../components/PriceChart';
import { formatINR, formatNumber } from '../utils/format';

export function DashboardPage({
  quotes,
  selectedSymbol,
  onSelectSymbol,
  orderBook,
  trades,
  portfolio,
  traderId,
  engineStats,
  prefill,
  onPriceClick,
  onPlaceOrder,
  onNavigate,
}) {
  const quote = quotes.find((q) => q.symbol === selectedSymbol);
  const pnlPos = (portfolio?.totalPnl || 0) >= 0;

  return (
    <div className="space-y-4">
      {/* Top KPI strip (Angel One Portfolio Summary feel) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="ao-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-ao-muted">Net Portfolio Value</div>
            <div className="num text-lg font-bold text-ao-heading mt-0.5">
              {portfolio ? formatINR(portfolio.netWorth) : '—'}
            </div>
            <div className={`num text-[11px] mt-0.5 ${pnlPos ? 'text-ao-buy' : 'text-ao-sell'}`}>
              P&amp;L: {pnlPos ? '+' : ''}
              {portfolio ? formatINR(portfolio.totalPnl) : '—'}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-ao-primary/15 border border-ao-primary/30 flex items-center justify-center text-blue-300">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="ao-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-ao-muted">Available Cash ({traderId})</div>
            <div className="num text-lg font-bold text-ao-buy mt-0.5">
              {portfolio ? formatINR(portfolio.availableCash) : '—'}
            </div>
            <div className="num text-[11px] text-ao-subtle mt-0.5">
              Locked: {portfolio ? formatINR(portfolio.lockedCash) : '—'}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-ao-buySoft border border-ao-buy/30 flex items-center justify-center text-ao-buy">
            <Wallet className="w-4 h-4" />
          </div>
        </div>

        <div className="ao-card p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-ao-muted">Active Resting Orders</div>
            <div className="num text-lg font-bold text-ao-heading mt-0.5">
              {formatNumber(engineStats?.activeRestingOrders || 0)}
            </div>
            <div className="text-[11px] text-ao-subtle mt-0.5">
              Across 6 NSE symbols
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-ao-amber">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('benchmark')}
          className="ao-card p-3.5 flex items-center justify-between text-left hover:border-ao-primary/60 transition-colors group"
        >
          <div>
            <div className="text-[11px] text-ao-muted flex items-center gap-1">
              Algorithm Engine
              <ArrowUpRight className="w-3 h-3 text-blue-400 group-hover:translate-x-0.5 -translate-y-0.5 transition-transform" />
            </div>
            <div className="text-sm font-bold text-blue-300 mt-1">
              AVL + FIFO + Map
            </div>
            <div className="text-[11px] text-ao-buy mt-0.5">
              Up to 109.97x vs Naive →
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-ao-primary/15 border border-ao-primary/30 flex items-center justify-center text-blue-300">
            <Zap className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Main 3-column Angel One Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-3">
          <WatchlistPanel
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={onSelectSymbol}
          />
        </div>

        <div className="lg:col-span-6 space-y-4">
          <PriceChart quote={quote} height={200} />
          <OrderBookTable
            orderBook={orderBook}
            maxLevels={6}
            onPriceClick={onPriceClick}
          />
        </div>

        <div className="lg:col-span-3">
          <OrderTicket
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={onSelectSymbol}
            orderBook={orderBook}
            portfolio={portfolio}
            traderId={traderId}
            prefill={prefill}
            onPlaceOrder={onPlaceOrder}
          />
        </div>
      </div>

      {/* Recent Trades */}
      <TradesTable trades={trades.slice(0, 10)} title={`Recent Trades (${selectedSymbol})`} compact />
    </div>
  );
}
