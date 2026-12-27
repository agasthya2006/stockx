import { useState } from 'react';
import { TradesTable } from '../components/TradesTable';
import { MyOrdersTable } from '../components/MyOrdersTable';

export function TradeHistoryPage({ quotes, allTrades, orders, onCancelOrder }) {
  const [symbolFilter, setSymbolFilter] = useState('ALL');
  const [tab, setTab] = useState('trades');

  const filteredTrades =
    symbolFilter === 'ALL'
      ? allTrades
      : allTrades.filter((t) => t.symbol === symbolFilter);

  const filteredOrders =
    symbolFilter === 'ALL'
      ? orders
      : orders.filter((o) => o.symbol === symbolFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-ao-heading">Trade &amp; Order History</h1>
          <p className="text-xs text-ao-muted">
            Full audit log of executed Price-Time Priority matches and order lifecycle events
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', ...quotes.map((q) => q.symbol)].map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => setSymbolFilter(sym)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                symbolFilter === sym
                  ? 'bg-ao-primary text-white'
                  : 'bg-ao-panel border border-ao-border text-ao-muted hover:text-ao-heading'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('trades')}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
            tab === 'trades'
              ? 'bg-ao-card border border-ao-primary text-ao-heading'
              : 'bg-ao-panel border border-ao-border text-ao-muted hover:text-ao-heading'
          }`}
        >
          Executed Trades ({filteredTrades.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
            tab === 'orders'
              ? 'bg-ao-card border border-ao-primary text-ao-heading'
              : 'bg-ao-panel border border-ao-border text-ao-muted hover:text-ao-heading'
          }`}
        >
          All Orders ({filteredOrders.length})
        </button>
      </div>

      {tab === 'trades' ? (
        <TradesTable
          trades={filteredTrades}
          title={symbolFilter === 'ALL' ? 'All Executed Trades' : `Executed Trades · ${symbolFilter}`}
        />
      ) : (
        <MyOrdersTable orders={filteredOrders} onCancelOrder={onCancelOrder} />
      )}
    </div>
  );
}
