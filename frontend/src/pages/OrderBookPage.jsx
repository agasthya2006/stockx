import { OrderBookTable } from '../components/OrderBookTable';
import { WatchlistPanel } from '../components/WatchlistPanel';
import { formatINR, formatNumber } from '../utils/format';

export function OrderBookPage({ quotes, selectedSymbol, onSelectSymbol, orderBook, onPriceClick, onNavigate }) {
  const quote = quotes.find((q) => q.symbol === selectedSymbol);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-ao-heading">Live Order Book · {selectedSymbol}</h1>
          <p className="text-xs text-ao-muted">
            Aggregated Price-Time Priority depth served directly from the AVL Tree &amp; FIFO Doubly Linked Lists
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <div className="ao-card px-3 py-2">
            <span className="text-ao-muted">LTP: </span>
            <span className="num font-bold text-ao-heading">{quote ? formatINR(quote.ltp) : '—'}</span>
          </div>
          <div className="ao-card px-3 py-2">
            <span className="text-ao-muted">Bid Levels: </span>
            <span className="num font-bold text-ao-buy">{orderBook?.bids?.length || 0}</span>
          </div>
          <div className="ao-card px-3 py-2">
            <span className="text-ao-muted">Ask Levels: </span>
            <span className="num font-bold text-ao-sell">{orderBook?.asks?.length || 0}</span>
          </div>
          <div className="ao-card px-3 py-2">
            <span className="text-ao-muted">Total Depth: </span>
            <span className="num font-bold text-ao-heading">
              {formatNumber((orderBook?.totalBidQuantity || 0) + (orderBook?.totalAskQuantity || 0))}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-3">
          <WatchlistPanel
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={onSelectSymbol}
          />
        </div>
        <div className="lg:col-span-9 space-y-3">
          <OrderBookTable
            orderBook={orderBook}
            maxLevels={25}
            onPriceClick={(price, side) => {
              onPriceClick(price, side);
              onNavigate('terminal');
            }}
          />
          <div className="text-[11px] text-ao-subtle px-1">
            Tip: Click any price level to jump to the Trading Terminal with that limit price pre-filled.
          </div>
        </div>
      </div>
    </div>
  );
}
