import { formatINR, formatNumber, formatDateTime } from '../utils/format';

export function TradesTable({ trades = [], title = 'Trade Execution History', compact = false }) {
  return (
    <div className="ao-card overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-ao-border flex items-center justify-between">
        <h3 className="text-xs font-semibold text-ao-heading tracking-wide">
          {title} <span className="text-ao-muted font-normal">({trades.length})</span>
        </h3>
      </div>

      <div className={`overflow-x-auto ${compact ? 'max-h-64 overflow-y-auto' : ''}`}>
        <table className="w-full border-collapse">
          <thead className="bg-ao-panel/80 sticky top-0 border-b border-ao-border">
            <tr>
              <th className="ao-th">Trade ID</th>
              <th className="ao-th">Symbol</th>
              <th className="ao-th">Buyer Order</th>
              <th className="ao-th">Seller Order</th>
              <th className="ao-th text-right">Exec. Price</th>
              <th className="ao-th text-right">Quantity</th>
              {!compact && <th className="ao-th text-right">Value</th>}
              <th className="ao-th text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ao-border/50">
            {trades.length === 0 ? (
              <tr>
                <td colSpan={compact ? 7 : 8} className="text-center text-xs text-ao-muted py-8">
                  No trades executed yet. Place a crossing BUY or SELL order to trigger the matching engine.
                </td>
              </tr>
            ) : (
              trades.map((t) => (
                <tr key={t.tradeId} className="hover:bg-ao-hover/60 transition-colors">
                  <td className="ao-td num font-medium text-blue-300">{t.tradeId}</td>
                  <td className="ao-td font-semibold text-ao-heading">{t.symbol}</td>
                  <td className="ao-td num text-ao-buy/90">{t.buyerOrderId}</td>
                  <td className="ao-td num text-ao-sell/90">{t.sellerOrderId}</td>
                  <td className="ao-td num text-right font-semibold text-ao-heading">
                    {formatINR(t.price)}
                  </td>
                  <td className="ao-td num text-right text-ao-text">
                    {formatNumber(t.quantity)}
                  </td>
                  {!compact && (
                    <td className="ao-td num text-right text-ao-muted">
                      {formatINR(t.value)}
                    </td>
                  )}
                  <td className="ao-td num text-right text-ao-muted">
                    {formatDateTime(t.timestamp)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
