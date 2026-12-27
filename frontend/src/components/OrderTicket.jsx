import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { formatINR, formatNumber } from '../utils/format';

/**
 * Angel One–style BUY / SELL Limit Order Ticket.
 */
export function OrderTicket({
  quotes = [],
  selectedSymbol,
  onSelectSymbol,
  orderBook,
  portfolio,
  traderId,
  prefill,
  onPlaceOrder,
}) {
  const [side, setSide] = useState('BUY');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const quote = quotes.find((q) => q.symbol === selectedSymbol);
  const holding = portfolio?.holdings?.find((h) => h.symbol === selectedSymbol);

  // Update default limit price when switching stocks (or once the new symbol's orderBook arrives).
  useEffect(() => {
    if (orderBook?.symbol === selectedSymbol) {
      const refPrice =
        side === 'BUY'
          ? orderBook.bestAsk ?? quote?.bestAsk ?? quote?.ltp
          : orderBook.bestBid ?? quote?.bestBid ?? quote?.ltp;
      if (refPrice !== null && refPrice !== undefined) {
        setPrice(String(refPrice));
      }
    } else if (quote) {
      const fallback = side === 'BUY' ? quote.bestAsk ?? quote.ltp : quote.bestBid ?? quote.ltp;
      if (fallback !== null && fallback !== undefined) {
        setPrice(String(fallback));
      }
    }
    setFeedback(null);
  }, [selectedSymbol, side, orderBook?.symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  // Allow clicking any price row in Market Depth to pre-fill ticket.
  useEffect(() => {
    if (prefill && prefill.price) {
      setPrice(String(prefill.price));
      if (prefill.side) setSide(prefill.side);
    }
  }, [prefill]);

  const parsedPrice = Number(price);
  const parsedQty = Number(quantity);
  const estimatedValue =
    Number.isFinite(parsedPrice) && parsedPrice > 0 && Number.isInteger(parsedQty) && parsedQty > 0
      ? parsedPrice * parsedQty
      : 0;

  const isBuy = side === 'BUY';

  const handleSetPriceToTouch = (target) => {
    if (target === 'BID' && orderBook?.bestBid) setPrice(String(orderBook.bestBid));
    if (target === 'ASK' && orderBook?.bestAsk) setPrice(String(orderBook.bestAsk));
    if (target === 'LTP' && quote?.ltp) setPrice(String(quote.ltp));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFeedback({ type: 'error', message: 'Enter a valid positive limit price.' });
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setFeedback({ type: 'error', message: 'Quantity must be a positive whole number.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await onPlaceOrder({
        symbol: selectedSymbol,
        side,
        price: parsedPrice,
        quantity: parsedQty,
        traderId,
      });
      const fillCount = res.trades?.length || 0;
      const filledQty = res.order?.filledQuantity || 0;
      let message;
      if (res.status === 'FILLED') {
        message = `Filled ${filledQty} ${selectedSymbol} across ${fillCount} trade${fillCount === 1 ? '' : 's'} (${res.order.orderId})`;
      } else if (res.status === 'PARTIALLY_FILLED') {
        message = `Partially filled ${filledQty}/${parsedQty} ${selectedSymbol}; ${res.order.remainingQuantity} resting (${res.order.orderId})`;
      } else {
        message = `Limit order resting on book: ${side} ${parsedQty} ${selectedSymbol} @ ${formatINR(parsedPrice)} (${res.order.orderId})`;
      }
      setFeedback({ type: 'success', message });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Order rejected.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ao-card overflow-hidden flex flex-col">
      {/* BUY / SELL Segmented Tabs (Angel One signature header) */}
      <div className="grid grid-cols-2 border-b border-ao-border">
        <button
          type="button"
          onClick={() => setSide('BUY')}
          className={`py-3 text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 transition-colors relative ${
            isBuy
              ? 'bg-ao-buySoft text-ao-buy'
              : 'bg-ao-panel text-ao-muted hover:text-ao-text'
          }`}
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          BUY
          {isBuy && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-ao-buy" />}
        </button>
        <button
          type="button"
          onClick={() => setSide('SELL')}
          className={`py-3 text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 transition-colors relative ${
            !isBuy
              ? 'bg-ao-sellSoft text-ao-sell'
              : 'bg-ao-panel text-ao-muted hover:text-ao-text'
          }`}
        >
          <ArrowDownRight className="w-3.5 h-3.5" />
          SELL
          {!isBuy && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-ao-sell" />}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
        {/* Stock Selector */}
        <div>
          <label className="block text-[11px] font-medium text-ao-muted mb-1">
            Symbol (NSE Limit Order)
          </label>
          <select
            value={selectedSymbol}
            onChange={(e) => onSelectSymbol(e.target.value)}
            className="ao-input font-semibold"
          >
            {quotes.map((q) => (
              <option key={q.symbol} value={q.symbol} className="bg-ao-panel">
                {q.symbol} — {formatINR(q.ltp)}
              </option>
            ))}
          </select>
        </div>

        {/* Limit Price Input */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-medium text-ao-muted">Limit Price (₹)</label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSetPriceToTouch('BID')}
                className="text-[10px] px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-buy hover:border-ao-buy/60"
              >
                Bid
              </button>
              <button
                type="button"
                onClick={() => handleSetPriceToTouch('LTP')}
                className="text-[10px] px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-muted hover:text-ao-heading"
              >
                LTP
              </button>
              <button
                type="button"
                onClick={() => handleSetPriceToTouch('ASK')}
                className="text-[10px] px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-sell hover:border-ao-sell/60"
              >
                Ask
              </button>
            </div>
          </div>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            className="ao-input num font-semibold"
            required
          />
        </div>

        {/* Quantity Input */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-medium text-ao-muted">Quantity (Shares)</label>
            <div className="flex items-center gap-1">
              {[1, 10, 25, 50].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuantity(String(q))}
                  className="text-[10px] num px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-muted hover:text-ao-heading hover:border-ao-primary/60"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            step="1"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="10"
            className="ao-input num font-semibold"
            required
          />
        </div>

        {/* Margin / Holdings Summary */}
        <div className="bg-ao-bg border border-ao-border rounded-md p-2.5 space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-ao-muted">Order Value</span>
            <span className="num font-semibold text-ao-heading">{formatINR(estimatedValue)}</span>
          </div>
          {isBuy ? (
            <div className="flex justify-between">
              <span className="text-ao-muted">Available Cash ({traderId})</span>
              <span className="num font-medium text-ao-buy">
                {portfolio ? formatINR(portfolio.availableCash) : '—'}
              </span>
            </div>
          ) : (
            <div className="flex justify-between">
              <span className="text-ao-muted">Available {selectedSymbol}</span>
              <span className="num font-medium text-ao-text">
                {formatNumber(holding?.availableQuantity || 0)} shares
              </span>
            </div>
          )}
          <div className="flex justify-between text-[10px] pt-1 border-t border-ao-border/70">
            <span className="text-ao-subtle">Integer Price Ticks</span>
            <span className="num text-ao-subtle">
              {Number.isFinite(parsedPrice) && parsedPrice > 0
                ? `${Math.round(parsedPrice * 100)} paise`
                : '—'}
            </span>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting}
          className={`w-full py-2.5 rounded-md text-xs font-bold uppercase tracking-wider text-white transition-all disabled:opacity-50 ${
            isBuy
              ? 'bg-ao-buy hover:bg-emerald-500 shadow-sm shadow-ao-buy/25'
              : 'bg-ao-sell hover:bg-red-500 shadow-sm shadow-ao-sell/25'
          }`}
        >
          {submitting ? 'Matching Order...' : `${side} ${selectedSymbol}`}
        </button>

        {/* Execution Feedback */}
        {feedback && (
          <div
            className={`p-2.5 rounded-md border text-[11px] flex items-start gap-2 ${
              feedback.type === 'success'
                ? 'bg-ao-buySoft border-ao-buy/40 text-emerald-200'
                : 'bg-ao-sellSoft border-ao-sell/40 text-red-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-ao-buy shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-ao-sell shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{feedback.message}</span>
          </div>
        )}
      </form>
    </div>
  );
}
