import { useState } from 'react';
import { XCircle } from 'lucide-react';
import { formatINR, formatNumber, formatTime } from '../utils/format';

const STATUS_BADGE = {
  OPEN: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
  PARTIALLY_FILLED: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  FILLED: 'bg-ao-buySoft text-ao-buy border-ao-buy/35',
  CANCELLED: 'bg-slate-500/15 text-ao-muted border-ao-border',
};

export function MyOrdersTable({ orders = [], onCancelOrder, compact = false }) {
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState(null);

  const handleCancel = async (orderId) => {
    setError(null);
    setCancellingId(orderId);
    try {
      await onCancelOrder(orderId);
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="ao-card overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-ao-border flex items-center justify-between">
        <h3 className="text-xs font-semibold text-ao-heading tracking-wide">
          My Orders <span className="text-ao-muted font-normal">({orders.length})</span>
        </h3>
        {error && <span className="text-[11px] text-ao-sell">{error}</span>}
      </div>

      <div className={`overflow-x-auto ${compact ? 'max-h-64 overflow-y-auto' : ''}`}>
        <table className="w-full border-collapse">
          <thead className="bg-ao-panel/80 sticky top-0 border-b border-ao-border">
            <tr>
              <th className="ao-th">Order ID</th>
              <th className="ao-th">Symbol</th>
              <th className="ao-th">Side</th>
              <th className="ao-th text-right">Limit Price</th>
              <th className="ao-th text-right">Orig. Qty</th>
              <th className="ao-th text-right">Remaining</th>
              <th className="ao-th">Status</th>
              <th className="ao-th">Time</th>
              <th className="ao-th text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ao-border/50">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center text-xs text-ao-muted py-8">
                  No orders placed yet. Submit a BUY or SELL limit order to see it here.
                </td>
              </tr>
            ) : (
              orders.map((o) => {
                const isActive = o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED';
                return (
                  <tr key={o.orderId} className="hover:bg-ao-hover/60 transition-colors">
                    <td className="ao-td num text-blue-300 font-medium">{o.orderId}</td>
                    <td className="ao-td font-semibold text-ao-heading">{o.symbol}</td>
                    <td className="ao-td">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          o.side === 'BUY'
                            ? 'bg-ao-buySoft text-ao-buy'
                            : 'bg-ao-sellSoft text-ao-sell'
                        }`}
                      >
                        {o.side}
                      </span>
                    </td>
                    <td className="ao-td num text-right text-ao-text">{formatINR(o.price)}</td>
                    <td className="ao-td num text-right text-ao-muted">
                      {formatNumber(o.originalQuantity)}
                    </td>
                    <td className="ao-td num text-right font-medium text-ao-heading">
                      {formatNumber(o.remainingQuantity)}
                    </td>
                    <td className="ao-td">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          STATUS_BADGE[o.status] || STATUS_BADGE.CANCELLED
                        }`}
                      >
                        {o.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="ao-td num text-ao-muted">{formatTime(o.timestamp)}</td>
                    <td className="ao-td text-right">
                      {isActive ? (
                        <button
                          type="button"
                          onClick={() => handleCancel(o.orderId)}
                          disabled={cancellingId === o.orderId}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-ao-sell hover:text-red-300 px-2 py-1 rounded border border-ao-sell/35 hover:bg-ao-sellSoft transition-colors disabled:opacity-50"
                        >
                          <XCircle className="w-3 h-3" />
                          {cancellingId === o.orderId ? '...' : 'Cancel'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-ao-subtle">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
