import {
  LayoutDashboard,
  CandlestickChart,
  Layers,
  History,
  ClipboardList,
  Briefcase,
  Gauge,
  Sparkles,
  Cpu,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'terminal', label: 'Trading Terminal', icon: CandlestickChart },
  { id: 'orderbook', label: 'Live Order Book', icon: Layers },
  { id: 'trades', label: 'Trade History', icon: History },
  { id: 'orders', label: 'My Orders', icon: ClipboardList },
  { id: 'portfolio', label: 'Portfolio', icon: Briefcase },
  { id: 'benchmark', label: 'Benchmark', icon: Gauge },
  { id: 'askai', label: 'Ask AI', icon: Sparkles, badge: 'AI' },
];

export function Sidebar({ activePage, onNavigate, openOrderCount = 0 }) {
  return (
    <aside className="w-16 md:w-52 bg-ao-panel border-r border-ao-border flex flex-col justify-between shrink-0">
      <nav className="p-2 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors relative ${
                active
                  ? 'bg-ao-primary/15 text-blue-300 border border-ao-primary/35'
                  : 'text-ao-muted hover:text-ao-text hover:bg-ao-hover border border-transparent'
              }`}
              title={item.label}
            >
              {active && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-ao-primary" />
              )}
              <Icon className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline truncate">{item.label}</span>
              {item.id === 'orders' && openOrderCount > 0 && (
                <span className="hidden md:inline-flex ml-auto text-[10px] num px-1.5 py-0.5 rounded-full bg-ao-primary/25 text-blue-200">
                  {openOrderCount}
                </span>
              )}
              {item.badge && (
                <span className="hidden md:inline-flex ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded bg-gradient-to-r from-ao-primary/35 to-emerald-500/30 text-blue-200 border border-ao-primary/40">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Engine architecture badge */}
      <div className="hidden md:block p-3 m-2 rounded-lg bg-ao-bg border border-ao-border">
        <div className="flex items-center gap-2 text-[11px] font-semibold text-blue-300 mb-1">
          <Cpu className="w-3.5 h-3.5" />
          <span>Matching Engine</span>
        </div>
        <div className="text-[10px] text-ao-muted leading-relaxed">
          AVL Tree price levels
          <br />
          FIFO Doubly Linked List
          <br />
          O(1) Hash Map Cancel
        </div>
        <div className="mt-2 pt-2 border-t border-ao-border text-[10px] text-ao-subtle num">
          Tick: 1 paisa (int)
        </div>
      </div>
    </aside>
  );
}
