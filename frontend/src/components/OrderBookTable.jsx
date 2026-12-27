import { formatINR, formatNumber } from '../utils/format';

/**
 * Angel One–style two-column Market Depth / Live Order Book.
 * Displays BUY ORDERS (Bids, DESC) and SELL ORDERS (Asks, ASC) with
 * highlighted Best Bid / Best Ask, FIFO order counts, depth bars, and spread ratio bar.
 */
export function OrderBookTable({ orderBook, maxLevels = 10, onPriceClick }) {
  const bids = orderBook?.bids?.slice(0, maxLevels) || [];
  const asks = orderBook?.asks?.slice(0, maxLevels) || [];
  const rowCount = Math.max(bids.length, asks.length, 5);

  const maxBidQty = bids.reduce((m, l) => Math.max(m, l.quantity), 1);
  const maxAskQty = asks.reduce((m, l) => Math.max(m, l.quantity), 1);

  const totalBidQty = orderBook?.totalBidQuantity || 0;
  const totalAskQty = orderBook?.totalAskQuantity || 0;
  const totalQty = totalBidQty + totalAskQty;
  const bidRatio = totalQty > 0 ? (totalBidQty / totalQty) * 100 : 50;

  return (
    <div className="ao-card overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-ao-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-ao-heading tracking-wide">
            Market Depth {orderBook?.symbol ? `· ${orderBook.symbol}` : ''}
          </h3>
          {onPriceClick && (
            <span className="text-[10px] text-ao-subtle hidden sm:inline">
              Click price to fill ticket
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] num">
          <span className="text-ao-muted">Spread:</span>
          <span className="font-semibold text-ao-amber">
            {orderBook?.spread !== null && orderBook?.spread !== undefined
              ? formatINR(orderBook.spread)
              : '—'}
          </span>
        </div>
      </div>

      {/* Best Bid / Best Ask Banner */}
      <div className="grid grid-cols-2 border-b border-ao-border bg-ao-panel/60">
        <div className="px-3.5 py-2 flex items-center justify-between border-r border-ao-border">
          <span className="text-[10px] uppercase tracking-wider text-ao-muted">Best Bid</span>
          <span className="num text-xs font-bold text-ao-buy">
            {orderBook?.bestBid ? formatINR(orderBook.bestBid) : '—'}
          </span>
        </div>
        <div className="px-3.5 py-2 flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-ao-muted">Best Ask</span>
          <span className="num text-xs font-bold text-ao-sell">
            {orderBook?.bestAsk ? formatINR(orderBook.bestAsk) : '—'}
          </span>
        </div>
      </div>

      {/* Two-Column Order Book Grid */}
      <div className="grid grid-cols-2 divide-x divide-ao-border text-xs">
        {/* BUY ORDERS */}
        <div>
          <div className="grid grid-cols-3 px-2.5 py-1.5 text-[10px] uppercase tracking-wider text-ao-muted bg-ao-bg/60 border-b border-ao-border">
            <span>Orders</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Bid Price</span>
          </div>
          <div className="divide-y divide-ao-border/40">
            {Array.from({ length: rowCount }).map((_, idx) => {
              const level = bids[idx];
              const isBest = idx === 0 && Boolean(level);
              const pct = level ? (level.quantity / maxBidQty) * 100 : 0;
              return (
                <button
                  key={`b-${idx}`}
                  type="button"
                  disabled={!level || !onPriceClick}
                  onClick={() => level && onPriceClick && onPriceClick(level.price, 'SELL')}
                  className={`relative w-full grid grid-cols-3 px-2.5 py-1.5 text-left transition-colors ${
                    level && onPriceClick ? 'hover:bg-ao-buy/10 cursor-pointer' : 'cursor-default'
                  } ${isBest ? 'bg-ao-buySoft/70' : ''}`}
                >
                  {level && (
                    <span
                      className="absolute right-0 top-0 bottom-0 bg-ao-buy/15 pointer-events-none"
                      style={{ width: `${pct}%` }}
                    />
                  )}
                  <span className="relative num text-ao-muted">
                    {level ? level.orderCount : '—'}
                  </span>
                  <span className="relative num text-right text-ao-text">
                    {level ? formatNumber(level.quantity) : '—'}
                  </span>
                  <span
                    className={`relative num text-right ${
                      isBest ? 'font-bold text-ao-buy' : 'font-medium text-ao-buy/90'
                    }`}
                  >
                    {level ? formatINR(level.price) : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* SELL ORDERS */}
        <div>
          <div className="grid grid-cols-3 px-2.5 py-1.5 text-[10px] uppercase tracking-wider text-ao-muted bg-ao-bg/60 border-b border-ao-border">
            <span>Ask Price</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Orders</span>
          </div>
          <div className="divide-y divide-ao-border/40">
            {Array.from({ length: rowCount }).map((_, idx) => {
              const level = asks[idx];
              const isBest = idx === 0 && Boolean(level);
              const pct = level ? (level.quantity / maxAskQty) * 100 : 0;
              return (
                <button
                  key={`a-${idx}`}
                  type="button"
                  disabled={!level || !onPriceClick}
                  onClick={() => level && onPriceClick && onPriceClick(level.price, 'BUY')}
                  className={`relative w-full grid grid-cols-3 px-2.5 py-1.5 text-left transition-colors ${
                    level && onPriceClick ? 'hover:bg-ao-sell/10 cursor-pointer' : 'cursor-default'
                  } ${isBest ? 'bg-ao-sellSoft/70' : ''}`}
                >
                  {level && (
                    <span
                      className="absolute left-0 top-0 bottom-0 bg-ao-sell/15 pointer-events-none"
                      style={{ width: `${pct}%` }}
                    />
                  )}
                  <span
                    className={`relative num ${
                      isBest ? 'font-bold text-ao-sell' : 'font-medium text-ao-sell/90'
                    }`}
                  >
                    {level ? formatINR(level.price) : '—'}
                  </span>
                  <span className="relative num text-right text-ao-text">
                    {level ? formatNumber(level.quantity) : '—'}
                  </span>
                  <span className="relative num text-right text-ao-muted">
                    {level ? level.orderCount : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Totals & Buy/Sell Pressure Bar */}
      <div className="px-3.5 py-2.5 border-t border-ao-border bg-ao-panel/60">
        <div className="flex items-center justify-between text-[11px] mb-1.5">
          <span className="text-ao-muted">
            Total Bids: <strong className="num text-ao-buy">{formatNumber(totalBidQty)}</strong>{' '}
            <span className="text-ao-subtle">({orderBook?.bidOrderCount || 0})</span>
          </span>
          <span className="text-ao-muted">
            Total Asks: <strong className="num text-ao-sell">{formatNumber(totalAskQty)}</strong>{' '}
            <span className="text-ao-subtle">({orderBook?.askOrderCount || 0})</span>
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-ao-bg">
          <div
            className="bg-ao-buy transition-all duration-200"
            style={{ width: `${bidRatio}%` }}
          />
          <div
            className="bg-ao-sell transition-all duration-200"
            style={{ width: `${100 - bidRatio}%` }}
          />
        </div>
      </div>
    </div>
  );
}
