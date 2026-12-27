import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { formatCompact } from '../utils/format';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--ao-tooltip-bg)',
  borderColor: 'var(--ao-tooltip-border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--ao-tooltip-text)',
};

function sizeLabel(n) {
  if (n >= 1_000_000) return `${n / 1_000_000}M`;
  return `${n / 1_000}K`;
}

export function BenchmarkCharts({ results = [] }) {
  const data = results.map((r) => ({
    label: sizeLabel(r.eventCount),
    eventCount: r.eventCount,
    naiveOps: r.naive?.throughputOpsPerSec ?? null,
    optOps: r.optimized.throughputOpsPerSec,
    naiveMs: r.naive?.totalTimeMs ?? null,
    optMs: r.optimized.totalTimeMs,
    naiveAvgUs: r.naive?.avgLatencyUs ?? null,
    optAvgUs: r.optimized.avgLatencyUs,
    optInsUs: r.optimized.insertionLatencyUs,
    optMatchUs: r.optimized.matchingLatencyUs,
    optCancelUs: r.optimized.cancellationLatencyUs,
    naiveMem: r.naive?.peakMemoryMb ?? null,
    optMem: r.optimized.peakMemoryMb,
    speedup: r.comparison?.speedupFactor ?? null,
  }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* 1. Throughput Comparison (Naive vs Optimized) */}
      <div className="ao-card p-4">
        <div className="mb-3">
          <h3 className="text-xs font-semibold text-ao-heading">Throughput Comparison (orders/sec)</h3>
          <p className="text-[11px] text-ao-muted">Higher is better · AVL+FIFO+Map vs Array Scan</p>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompact(v)} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (v !== null ? [`${Math.round(v).toLocaleString('en-IN')} ops/s`] : ['Skipped'])} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="naiveOps" name="Naive Engine" fill="#F05252" radius={[4, 4, 0, 0]} />
              <Bar dataKey="optOps" name="Optimized (AVL+FIFO)" fill="#00B386" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Event-Size Total Processing Time (ms) */}
      <div className="ao-card p-4">
        <div className="mb-3">
          <h3 className="text-xs font-semibold text-ao-heading">Event-Size Total Time (ms)</h3>
          <p className="text-[11px] text-ao-muted">Lower is better · Notice Naive O(N²) blow-up vs Optimized O(log P)</p>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={data}>
              <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}ms`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (v !== null ? [`${Number(v).toFixed(2)} ms`] : ['Skipped'])} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="naiveMs" name="Naive (ms)" stroke="#F05252" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
              <Line type="monotone" dataKey="optMs" name="Optimized (ms)" stroke="#3F5BD9" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Average Latency Comparison (µs/event) + Op Breakdown */}
      <div className="ao-card p-4">
        <div className="mb-3">
          <h3 className="text-xs font-semibold text-ao-heading">Optimized Operation Latency Breakdown (µs)</h3>
          <p className="text-[11px] text-ao-muted">Insertion vs Matching vs O(1) Hash Map Cancellation</p>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}µs`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [`${Number(v).toFixed(3)} µs`]} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="optInsUs" name="Insertion (µs)" fill="#3F5BD9" radius={[3, 3, 0, 0]} />
              <Bar dataKey="optMatchUs" name="Matching (µs)" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              <Bar dataKey="optCancelUs" name="Cancellation (µs)" fill="#00B386" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 4. Peak Memory Consumption (MB) */}
      <div className="ao-card p-4">
        <div className="mb-3">
          <h3 className="text-xs font-semibold text-ao-heading">Peak Heap Memory Consumption (MB)</h3>
          <p className="text-[11px] text-ao-muted">Sampled V8 heap peak during deterministic event execution</p>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}MB`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (v !== null ? [`${Number(v).toFixed(2)} MB`] : ['Skipped'])} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="naiveMem" name="Naive Heap (MB)" fill="#F05252" radius={[4, 4, 0, 0]} />
              <Bar dataKey="optMem" name="Optimized Heap (MB)" fill="#60A5FA" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 5. Average Latency Comparison (µs/event) */}
      <div className="ao-card p-4 xl:col-span-2">
        <div className="mb-3">
          <h3 className="text-xs font-semibold text-ao-heading">Average Latency per Event (µs): Naive vs Optimized</h3>
          <p className="text-[11px] text-ao-muted">Lower is better · Average time per order or cancel event across 5 runs</p>
        </div>
        <div className="h-56">
          <ResponsiveContainer>
            <LineChart data={data}>
              <CartesianGrid stroke="var(--ao-chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--ao-chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}µs`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (v !== null ? [`${Number(v).toFixed(3)} µs/event`] : ['Skipped'])} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="naiveAvgUs" name="Naive Avg Latency (µs)" stroke="#F05252" strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
              <Line type="monotone" dataKey="optAvgUs" name="Optimized Avg Latency (µs)" stroke="#00B386" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
