import { useState } from 'react';
import { MyOrdersTable } from '../components/MyOrdersTable';

const STATUS_FILTERS = ['ALL', 'ACTIVE', 'OPEN', 'PARTIALLY_FILLED', 'FILLED', 'CANCELLED'];

export function MyOrdersPage({ orders = [], traderId, onCancelOrder, onNavigate }) {
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = orders.filter((o) => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'ACTIVE') return o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED';
    return o.status === statusFilter;
  });

  const activeCount = orders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED').length;
  const filledCount = orders.filter((o) => o.status === 'FILLED').length;
  const cancelledCount = orders.filter((o) => o.status === 'CANCELLED').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-ao-heading">My Orders · {traderId}</h1>
          <p className="text-xs text-ao-muted">
            Active and completed limit orders with one-click O(1) Hash Map cancellation
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('terminal')}
          className="px-3 py-1.5 rounded-md text-xs font-semibold bg-ao-primary hover:bg-ao-primaryHover text-white transition-colors"
        >
          + Place New Order
        </button>
      </div>

      {/* Summary pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="ao-card p-3">
          <div className="text-[11px] text-ao-muted">Total Orders</div>
          <div className="num text-lg font-bold text-ao-heading mt-0.5">{orders.length}</div>
        </div>
        <div className="ao-card p-3">
          <div className="text-[11px] text-ao-muted">Active (Open / Partial)</div>
          <div className="num text-lg font-bold text-blue-300 mt-0.5">{activeCount}</div>
        </div>
        <div className="ao-card p-3">
          <div className="text-[11px] text-ao-muted">Filled</div>
          <div className="num text-lg font-bold text-ao-buy mt-0.5">{filledCount}</div>
        </div>
        <div className="ao-card p-3">
          <div className="text-[11px] text-ao-muted">Cancelled</div>
          <div className="num text-lg font-bold text-ao-muted mt-0.5">{cancelledCount}</div>
        </div>
      </div>

      {/* Status filter bar */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
              statusFilter === st
                ? 'bg-ao-primary text-white'
                : 'bg-ao-panel border border-ao-border text-ao-muted hover:text-ao-heading'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      <MyOrdersTable orders={filtered} onCancelOrder={onCancelOrder} />
    </div>
  );
}
