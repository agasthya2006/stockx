import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { formatINR, formatTime, formatNumber } from '../utils/format';

export function PriceChart({ quote, height = 220 }) {
  if (!quote) {
    return (
      <div className="ao-card p-4 flex items-center justify-center text-xs text-ao-muted" style={{ height }}>
        Select a stock to view live price movement
      </div>
    );
  }

  const up = quote.changeTicks >= 0;
  const strokeColor = up ? '#00B386' : '#F05252';
  const gradientId = `priceGrad-${quote.symbol}`;

  const rawHistory = quote.priceHistory && quote.priceHistory.length > 0 ? quote.priceHistory : [];
  const data =
    rawHistory.length === 1
      ? [
          { label: 'Open', price: quote.prevClose },
          { label: formatTime(rawHistory[0].time), price: rawHistory[0].price },
        ]
      : rawHistory.map((pt) => ({
          label: formatTime(pt.time),
          price: pt.price,
          volume: pt.volume,
        }));

  const prices = data.map((d) => d.price);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const pad = Math.max(0.5, (maxP - minP) * 0.25);

  return (
    <div className="ao-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-ao-heading">{quote.symbol}</h2>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-ao-bg border border-ao-border text-ao-muted">
              NSE EQ
            </span>
            <span className="text-xs text-ao-muted hidden sm:inline">{quote.name}</span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="num text-2xl font-bold text-ao-heading">{formatINR(quote.ltp)}</span>
            <span className={`num text-xs font-semibold ${up ? 'text-ao-buy' : 'text-ao-sell'}`}>
              {up ? '+' : ''}
              {quote.change.toFixed(2)} ({up ? '+' : ''}
              {quote.changePercent.toFixed(2)}%)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-[11px]">
          <div>
            <div className="text-ao-subtle uppercase text-[10px]">Open</div>
            <div className="num font-medium text-ao-text">{formatINR(quote.open)}</div>
          </div>
          <div>
            <div className="text-ao-subtle uppercase text-[10px]">High</div>
            <div className="num font-medium text-ao-buy">{formatINR(quote.high)}</div>
          </div>
          <div>
            <div className="text-ao-subtle uppercase text-[10px]">Low</div>
            <div className="num font-medium text-ao-sell">{formatINR(quote.low)}</div>
          </div>
          <div>
            <div className="text-ao-subtle uppercase text-[10px]">Prev. Close</div>
            <div className="num font-medium text-ao-text">{formatINR(quote.prevClose)}</div>
          </div>
          <div>
            <div className="text-ao-subtle uppercase text-[10px]">Volume</div>
            <div className="num font-medium text-ao-text">{formatNumber(quote.volume)}</div>
          </div>
        </div>
      </div>

      <div style={{ width: '100%', height }}>
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--ao-chart-tick)', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              domain={[minP - pad, maxP + pad]}
              orientation="right"
              tick={{ fill: 'var(--ao-chart-tick)', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={66}
              tickFormatter={(v) => `₹${v.toFixed(1)}`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'var(--ao-tooltip-bg)',
                borderColor: 'var(--ao-tooltip-border)',
                borderRadius: 8,
                fontSize: 12,
                color: 'var(--ao-tooltip-text)',
              }}
              itemStyle={{ color: 'var(--ao-tooltip-text)' }}
              labelStyle={{ color: 'var(--ao-chart-tick)' }}
              formatter={(value) => [formatINR(value), 'Price']}
            />
            <Area
              type="monotone"
              dataKey="price"
              stroke={strokeColor}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
