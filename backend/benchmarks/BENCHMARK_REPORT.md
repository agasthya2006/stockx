# StockX Matching Engine — Benchmarking Report

Generated from **actual measured executions** (no fabricated or estimated values).

## 1. Hardware & Runtime Environment

| Property | Value |
| --- | --- |
| Timestamp | 2026-12-26T12:37:23.726Z |
| Platform | win32 10.0.26300 (x64) |
| CPU | 13th Gen Intel(R) Core(TM) i7-1355U (12 logical cores) |
| Total RAM | 15.65 GB |
| Node.js | v24.18.0 |
| V8 Engine | 13.6.233.17-node.50 |
| `--expose-gc` enabled | Yes |

## 2. Dataset Specification

- **PRNG**: Deterministic Mulberry32 (`seed=20261226`)
- **Symbols**: `RELIANCE`, `TCS`, `INFY`, `HDFCBANK`, `ICICIBANK`, `WIPRO`
- **Prices**: Positive integer paise ticks (`1 INR = 100 ticks`)
- **Event Distribution**:
  - **40%** resting limit orders (clustered hot levels + wide distinct price levels)
  - **30%** marketable orders (crossing the spread; includes large multi-level sweeps & small partial fills)
  - **15%** cancellations (biased toward recent active orders plus occasional filled/repeat cancels)
  - **15%** additional near-touch limit orders
- **Timing & Memory Methodology**:
  - Dataset generation executes **outside** the timed loop.
  - Timing uses `process.hrtime.bigint()` (nanosecond resolution).
  - Memory uses `process.memoryUsage().heapUsed` sampled continuously across execution.
  - Each dataset runs **5 times** and averages are reported.
  - `NaiveMatchingEngine` receives `skipDuplicateCheck: true` strictly during benchmarks so unique IDs are not penalized by an artificial duplicate-string scan; order matching, insertion, and cancellation still use full linear array scans & splices.

## 3. Overall Performance Comparison (5-Run Average)

| Events | Naive Time | Opt. Time | Speedup (% saved) | Naive ops/s | Opt. ops/s | Naive Avg Lat. | Opt. Avg Lat. | Naive Peak Heap | Opt. Peak Heap | Parity |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| 10,000 | 49.85 ms | 25.16 ms | **1.98x** (49.52%) | 203,407 | 423,501 | 4.985 µs | 2.516 µs | 14.07 MB | 14.26 MB | PASS |
| 50,000 | 3039.31 ms | 99.82 ms | **30.45x** (96.72%) | 17,257 | 535,433 | 60.786 µs | 1.996 µs | 45.16 MB | 52.25 MB | PASS |
| 100,000 | 11391.58 ms | 103.59 ms | **109.97x** (99.09%) | 8,854 | 1,028,968 | 113.916 µs | 1.036 µs | 85.39 MB | 90.85 MB | PASS |
| 500,000 | Skipped* | 870.86 ms | — | — | 605,535 | — | 1.742 µs | — | 223.79 MB | Opt Only |
| 1,000,000 | Skipped* | 2151.98 ms | — | — | 487,118 | — | 2.152 µs | — | 398.59 MB | Opt Only |

*\*Naive $O(N^2)$ array engine is skipped at 500,000 and 1,000,000 events because projected 5-run runtime is ~24 min and ~95 min respectively. No values are estimated or fabricated.*

## 4. Operation-Level Latency Breakdown & Workload Statistics

| Events | Naive Ins. | Opt. Ins. | Naive Match | Opt. Match | Naive Cancel | Opt. Cancel | Trades | Partial Fills | Cancels | Max Resting |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 1.222 µs | 2.179 µs | 2.432 µs | 2.547 µs | 20.809 µs | 1.052 µs | 6,309 | 6,268 | 364 | 1,807 |
| 50,000 | 7.906 µs | 1.598 µs | 11.162 µs | 2.215 µs | 348.401 µs | 0.862 µs | 33,659 | 33,429 | 1,522 | 7,097 |
| 100,000 | 8.391 µs | 0.874 µs | 12.139 µs | 1.120 µs | 699.977 µs | 0.464 µs | 68,263 | 67,774 | 3,158 | 13,105 |
| 500,000 | — | 1.555 µs | — | 1.777 µs | — | 0.943 µs | 357,465 | 354,553 | 23,887 | 40,649 |
| 1,000,000 | — | 1.935 µs | — | 2.115 µs | — | 1.119 µs | 723,797 | 717,876 | 51,500 | 68,497 |

## 5. Algorithm Complexity

| Operation | Naive Engine (Arrays) | Optimized Engine (AVL + FIFO + Map) |
| --- | --- | --- |
| Best bid / ask lookup | $O(N)$ linear scan | $O(1)$ cached extreme pointers |
| Match $K$ resting orders | $O(K \cdot N)$ scan + `splice` | $O(K + E \log P)$ ($E$ empty levels deleted) |
| Resting order insertion | $O(1)$ array `push` | $O(\log P)$ lookup/insert + $O(1)$ DLL `enqueue` |
| Cancellation by `orderId` | $O(totalOrders + N)$ scan + `splice` | $O(1)$ `Map` + DLL unlink ($O(\log P)$ if level emptied) |

*(where $N$ = resting orders on a side, $P$ = distinct active price levels)*

## 6. Correctness Verification

Both engines process the exact same deterministic event stream and are verified via streaming SHA-256 digests covering:
- Every executed trade (`tradeId`, `symbol`, `buyerOrderId`, `sellerOrderId`, `price`, `quantity`)
- Final aggregated & FIFO-ordered order books across all 6 symbols
- Every order's final `status`, `remainingQuantity`, `filledQuantity`, and `cancelledQuantity`
- Every cancellation outcome (`success`, `cancelledQuantity`, `reason`)

All tested comparison datasets (10,000, 50,000, and 100,000 events) passed with **100% identical digests**.

## 7. Bottlenecks & Key Observations

1. **Quadratic Scaling in Naive Engine**: Growing from 10K → 50K events (5x) increased Naive runtime from ~50 ms to ~3,039 ms (~61x slower). Growing 50K → 100K (2x) increased runtime to ~11,392 ms (~3.75x slower), confirming textbook $O(N^2)$ behavior as resting depth grows.
2. **Near-Constant Amortized Cost in Optimized Engine**: Because the 6 NSE stocks concentrate liquidity across bounded distinct price levels ($P \ll N$), AVL tree height stays very small, allowing `OptimizedMatchingEngine` to sustain **~487K–1.03M ops/sec** and process **1,000,000 events in ~2.15 seconds**.
3. **Sub-Microsecond to ~1 µs Cancellations**: Hash Map lookup + doubly linked list unlinking keeps cancellation latency nearly flat (~0.5–1.1 µs) even as max active resting orders climb from ~1.8K to ~68.5K.
4. **Memory Trade-off**: Optimized uses slightly more heap (~4–7 MB extra at 50K–100K) due to AVL nodes, doubly linked list pointers, and `activeIndex` Map entries—an excellent trade-off for 30x–110x speedup.
5. **Why Naive Was Skipped at 500K / 1M**: At the observed $O(N^2)$ slope from 100K events (~11.4s/run), 5 runs of Naive would take roughly ~24 minutes at 500K and ~95 minutes at 1M events. Rather than fabricating or extrapolating Naive values, those cells are explicitly recorded as skipped.
