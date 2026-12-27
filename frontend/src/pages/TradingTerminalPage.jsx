import { useState } from 'react';
import { WatchlistPanel } from '../components/WatchlistPanel';
import { PriceChart } from '../components/PriceChart';
import { OrderBookTable } from '../components/OrderBookTable';
import { OrderTicket } from '../components/OrderTicket';
import { MyOrdersTable } from '../components/MyOrdersTable';
import { TradesTable } from '../components/TradesTable';

export function TradingTerminalPage({
  quotes,
  selectedSymbol,
  onSelectSymbol,
  orderBook,
  orders,
  trades,
  portfolio,
  traderId,
  prefill,
  onPriceClick,
  onPlaceOrder,
  onCancelOrder,
}) {
  const [bottomTab, setBottomTab] = useState('orders');
  const quote = quotes.find((q) => q.symbol === selectedSymbol);
  const activeOrders = orders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-3">
          <WatchlistPanel
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={onSelectSymbol}
          />
        </div>

        <div className="lg:col-span-6 space-y-4">
          <PriceChart quote={quote} height={240} />
          <OrderBookTable
            orderBook={orderBook}
            maxLevels={8}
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

      {/* Bottom Angel One tabbed blotter */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => setBottomTab('orders')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              bottomTab === 'orders'
                ? 'bg-ao-primary text-white'
                : 'bg-ao-panel text-ao-muted hover:text-ao-heading border border-ao-border'
            }`}
          >
            My Orders ({orders.length})
            {activeOrders.length > 0 && ` · ${activeOrders.length} active`}
          </button>
          <button
            type="button"
            onClick={() => setBottomTab('trades')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              bottomTab === 'trades'
                ? 'bg-ao-primary text-white'
                : 'bg-ao-panel text-ao-muted hover:text-ao-heading border border-ao-border'
            }`}
          >
            Executed Trades · {selectedSymbol} ({trades.length})
          </button>
        </div>

        {bottomTab === 'orders' ? (
          <MyOrdersTable orders={orders} onCancelOrder={onCancelOrder} compact />
        ) : (
          <TradesTable trades={trades} title={`Executed Trades · ${selectedSymbol}`} compact />
        )}
      </div>
    </div>
  );
}
