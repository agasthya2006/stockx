# STOCKX — Smart Stock Exchange Matching Engine Simulator

**STOCKX** is a full-stack electronic stock exchange simulator inspired by NSE/BSE with an **Angel One–style Dark Pro trading terminal**, engineered around a high-performance **Price-Time Priority** matching engine.

This project was built for the **Being Zero** engineering evaluation with algorithmic rigor as its highest priority: **two completely independent matching engines** (a linear array baseline and an optimized `AVL Tree + FIFO Doubly Linked List + Hash Map` engine) are tested, benchmarked across up to **1,000,000 events**, and verified to produce **100% identical outputs** via streaming SHA-256 digests.

---

## 1. Problem Statement & Real-World Application

Modern electronic exchanges (NSE, BSE, NASDAQ) receive hundreds of thousands of BUY and SELL limit orders per second. Naive linear-scan order books degrade quadratically ($O(N^2)$) as resting depth grows, causing latency spikes and dropped throughput.

StockX demonstrates how real-world exchanges solve this deterministically using **Price-Time Priority** over balanced ordered price trees, FIFO queues, and $O(1)$ hash-based order cancellation—all inside a safe virtual-money simulator with zero broker integration or real-money risk.

---

## 2. Features

- **Dual Independent Matching Engines**:
  - `NaiveMatchingEngine` (plain arrays + linear scans + array splices).
  - `OptimizedMatchingEngine` (`AVLTree` + `FIFOQueue` doubly linked list + `Map` index).
- **Strict Integer Price Ticks**: `1 INR = 100 paise` integer ticks (`₹2,450.50` = `245050` ticks)—zero floating-point rounding drift.
- **6 Indian Stock Symbols (NSE)**: `RELIANCE`, `TCS`, `INFY`, `HDFCBANK`, `ICICIBANK`, `WIPRO` with completely isolated order books.
- **Real-Time Angel One–Style Terminal**: 7 pages (`Dashboard`, `Trading Terminal`, `Live Order Book`, `Trade History`, `My Orders`, `Portfolio`, `Benchmark Dashboard`) powered by live Socket.IO broadcasts.
- **Simulated Portfolio & Settlement**: Trader profiles (`Agasthya`, `Ananya`, `Rohan`, `Vijaya`, no login/signup) with persistent SQLite holdings, cash reservation, share locking, price-improvement refunds, weighted average purchase price, unrealized/realized P&L, and transaction ledger.
- **Ask AI Market Assistant**: Live order-book imbalance, spread, momentum, NSE session timing guide, and query assistant computed directly from StockX state.
- **Actual Benchmarking & Parity Suite**: Deterministic 5-run benchmark harness across `10K`, `50K`, `100K`, `500K`, and `1M` events exporting SQLite, JSON, CSV, and Markdown reports.

> For deep-dive diagrams (AVL + FIFO + HashMap pointer layout, SQLite schema, matching sequence, Socket.IO contract, and deployment topology), see **[ARCHITECTURE.md](ARCHITECTURE.md)**.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 6, Tailwind CSS 3, Recharts, Axios, Socket.IO Client, Lucide Icons |
| **Backend** | Node.js `v24` (`>=22`), Express.js, Socket.IO |
| **Algorithms** | Pure JavaScript — Self-balancing `AVLTree`, Doubly Linked List `FIFOQueue`, `Map` Hash Index |
| **Database** | SQLite via Node.js built-in `node:sqlite` (`DatabaseSync`, zero native compilation) |
| **Testing** | Built-in `node:test` + `node:assert/strict` (46 tests) |

---

## 4. System Architecture

```mermaid
flowchart LR
  UI["React + Vite Terminal (Angel One Dark Pro)"]
  REST["Axios REST API"]
  WS["Socket.IO Real-Time Feed"]
  EXP["Express.js Server"]
  SVC["MatchingService (Cash/Share Ledger + Seeding)"]
  OPT["OptimizedMatchingEngine (AVL Tree + FIFO + Map)"]
  DB["SQLite (node:sqlite)"]
  BENCH["BenchmarkService (5-Run Harness + SHA-256 Verifier)"]
  NAIVE["NaiveMatchingEngine (Array Baseline)"]

  UI --> REST --> EXP
  EXP --> SVC --> OPT
  SVC --> DB
  EXP --> BENCH
  BENCH --> OPT
  BENCH --> NAIVE
  BENCH --> DB
  EXP --> WS --> UI
```

### Folder Structure

```text
BZP/
├── backend/
│   ├── algorithms/
│   │   ├── FIFOQueue.js          # Doubly linked list FIFO queue (O(1) ops)
│   │   ├── AVLTree.js            # Self-balancing AVL tree (LL/LR/RR/RL + cached min/max)
│   │   ├── naiveEngine.js        # Independent array-scan baseline engine
│   │   └── optimizedEngine.js    # Independent AVL + FIFO + Hash Map engine
│   ├── benchmarks/
│   │   ├── generateEvents.js     # Deterministic Mulberry32 generator (40/30/15/15 split)
│   │   ├── runBenchmark.js       # 5-iteration benchmark + SHA-256 parity verifier + exporters
│   │   ├── results.json          # Actual measured JSON results + environment metadata
│   │   ├── results.csv           # Spreadsheet-ready benchmark CSV
│   │   └── BENCHMARK_REPORT.md   # Detailed evaluation report
│   ├── config/marketConfig.js    # 6 NSE symbols, tick helpers, trader defaults
│   ├── routes/                   # orderRoutes.js, tradeRoutes.js, benchmarkRoutes.js
│   ├── services/                 # database.js, matchingService.js, benchmarkService.js
│   ├── tests/                    # 10 suites (46 tests)
│   ├── .env.example
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── charts/BenchmarkCharts.jsx
│   │   ├── components/           # TopBar, Sidebar, WatchlistPanel, OrderBookTable, OrderTicket, MyOrdersTable, TradesTable, PriceChart
│   │   ├── pages/                # Dashboard, TradingTerminal, OrderBook, TradeHistory, MyOrders, Portfolio, Benchmark
│   │   ├── services/             # Axios api.js & Socket.IO socket.js
│   │   ├── utils/format.js
│   │   └── App.jsx
│   ├── .env.example
│   └── vercel.json
├── render.yaml                   # Render free-tier Blueprint
├── .gitignore
├── ARCHITECTURE.md               # Deep-dive system & algorithm architecture
└── README.md
```

---

## 5. Algorithm Deep Dive

### Price-Time Priority Rules
1. Incoming **BUY** matches against the lowest available **SELL** (`bestAsk`) while `buyPrice >= askPrice`.
2. Incoming **SELL** matches against the highest available **BUY** (`bestBid`) while `sellPrice <= bidPrice`.
3. When multiple resting orders share the exact same price, the **oldest order executes first** (strict FIFO arrival sequence).
4. Trades always execute at the **resting (maker) order's price tick**.
5. Partial fills decrement both sides in place; fully filled resting orders and empty price levels are removed immediately.
6. Any remaining quantity rests on the incoming order's own side of the book.

### Data Structures in `OptimizedMatchingEngine`
- **AVL Tree (`AVLTree.js`)**: Keeps distinct integer price ticks strictly height-balanced ($|height(L) - height(R)| \le 1$) via LL, LR, RR, and RL rotations. Caches `_minNode` (`bestAsk`) and `_maxNode` (`bestBid`) so top-of-book lookup is **$O(1)$**.
- **FIFO Queue (`FIFOQueue.js`)**: Doubly linked list stored at every AVL price level node. Tracks `size` (order count) and `totalQuantity` incrementally so order-book depth summaries never scan individual orders.
- **Hash Map (`activeIndex` in `optimizedEngine.js`)**: Maps `orderId -> { order, queueNode, queue, tree }`. Cancelling an order looks up the node in **$O(1)$**, unlinks it from the doubly linked list in **$O(1)$**, and deletes the price level from the AVL tree in **$O(\log P)$** only when its queue becomes empty. Storing the `FIFOQueue` reference (not `AVLNode`) keeps pointers safe across 2-child AVL successor swaps.

### Time & Space Complexity

| Operation | Naive Engine (Arrays) | Optimized Engine (AVL + FIFO + Map) |
| --- | --- | --- |
| Best bid / ask lookup | $O(N)$ linear scan | $O(1)$ cached extreme pointers |
| Match $K$ resting orders | $O(K \cdot N)$ scan + `splice` | $O(K + E \log P)$ ($E$ empty levels deleted) |
| Resting order insertion | $O(1)$ array `push` | $O(\log P)$ lookup/insert + $O(1)$ DLL `enqueue` |
| Cancellation by `orderId` | $O(\text{totalOrders} + N)$ scan + `splice` | $O(1)$ `Map` + DLL unlink ($O(\log P)$ if level emptied) |
| Order-book summary | $O(N \log P)$ aggregate + sort | $O(P)$ traversal using cached level totals |
| Space complexity | $O(N_{\text{total}})$ | $O(N_{\text{total}} + P)$ (pointers + Map index) |

*(where $N$ = active resting orders on a side, $P$ = distinct active price levels)*

---

## 6. Actual Measured Benchmark Results

Generated deterministically (`seed=20261226`, **40%** resting limits, **30%** marketable orders, **15%** cancellations, **15%** near-touch limits) across all 6 NSE symbols and averaged over **5 iterations** (`13th Gen Intel Core i7-1355U`, `15.65 GB RAM`, `Node v24.18.0`, `--expose-gc`).

Full report: [BENCHMARK_REPORT.md](backend/benchmarks/BENCHMARK_REPORT.md) · Data: [results.json](backend/benchmarks/results.json) · [results.csv](backend/benchmarks/results.csv).

| Events | Naive Time | Opt. Time | Speedup (% saved) | Naive ops/s | Opt. ops/s | Opt. Avg Lat. | Opt. Peak Heap | Trades | SHA-256 Parity |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| 10,000 | 49.85 ms | 25.16 ms | **1.98x** (49.52%) | 203,407 | 423,501 | 2.516 µs | 14.26 MB | 6,309 | PASS |
| 50,000 | 3,039.31 ms | 99.82 ms | **30.45x** (96.72%) | 17,257 | 535,433 | 1.996 µs | 52.25 MB | 33,659 | PASS |
| 100,000 | 11,391.58 ms | 103.59 ms | **109.97x** (99.09%) | 8,854 | 1,028,968 | 1.036 µs | 90.85 MB | 68,263 | PASS |
| 500,000 | Skipped* | 870.86 ms | — | — | 605,535 | 1.742 µs | 223.79 MB | 357,465 | Opt Only |
| 1,000,000 | Skipped* | 2,151.98 ms | — | — | 487,118 | 2.152 µs | 398.59 MB | 723,797 | Opt Only |

*\*Naive $O(N^2)$ array engine is skipped at 500,000 and 1,000,000 events because projected 5-run runtime is ~24 min and ~95 min respectively. No values are estimated or fabricated.*

---

## 7. API Documentation

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/orders` | Place BUY/SELL limit order (`symbol`, `side`, `price` or `priceTicks`, `quantity`, optional `traderId`) |
| `DELETE` | `/api/orders/:id` | Cancel active resting order and unlock reserved cash/shares |
| `GET` | `/api/orderbook/:symbol` | Aggregated BUY/SELL order book, `bestBid`, `bestAsk`, `spread`, order counts |
| `GET` | `/api/trades` | All executed trades |
| `GET` | `/api/trades/:symbol` | Executed trades for a specific symbol |
| `GET` | `/api/orders` | Active & historical orders (filters: `symbol`, `traderId`, `status`) |
| `GET` | `/api/portfolio` | Cash balance, locked margin, holdings, P&L, transaction history (`?traderId=`) |
| `GET` | `/api/market/quotes` | Live quotes for all 6 NSE stocks + simulated NIFTY 50 / SENSEX |
| `POST` | `/api/benchmark/run` | Execute benchmark suite and persist to SQLite |
| `GET` | `/api/benchmark/results` | Retrieve latest benchmark results (falls back to committed `results.json` on fresh deploy) |
| `GET` | `/api/health` | Server health & engine summary |

**Socket.IO Events**: `market:snapshot`, `orderbook:update`, `trade:executed`, `order:update`, `portfolio:update`.

---

## 8. Installation & Local Setup

```bash
# 0. Clone the repository
git clone https://github.com/agasthya2006/stockx.git
cd stockx

# 1. Install backend dependencies & run all 46 tests
cd backend
npm install
npm test

# 2. Start backend server (http://localhost:5000)
npm start

# 3. In a second terminal, install frontend & start Vite dev server (http://localhost:5173)
cd ../frontend
npm install
npm run dev
```

To re-run benchmarks locally and regenerate `results.json`, `results.csv`, and `BENCHMARK_REPORT.md`:

```bash
cd backend
node --expose-gc benchmarks/runBenchmark.js 10000 50000 100000 --iterations=5 --save --export
node --expose-gc benchmarks/runBenchmark.js 500000 1000000 --iterations=5 --naive-max=100000 --save --export
```

---

## 9. Deployment Guide (Vercel + Render)

> **GitHub Repository**: [https://github.com/agasthya2006/stockx](https://github.com/agasthya2006/stockx)  
> **Live Frontend (Vercel)**: [https://stockx-lilac.vercel.app](https://stockx-lilac.vercel.app)  
> **Live Backend API (Render)**: [https://stockx-backend-1fz7.onrender.com/api/health](https://stockx-backend-1fz7.onrender.com/api/health)

### Backend (Render — Free Tier)
1. Push this repository to GitHub.
2. In Render, click **New → Blueprint** and select this repo (uses [render.yaml](render.yaml)).
3. Set `CORS_ORIGIN` to your Vercel frontend URL (e.g., `https://stockx.vercel.app`).
4. Verify `GET https://<your-render-url>/api/health` returns `{ "status": "ok" }`.

### Frontend (Vercel)
1. Import this repo in Vercel with **Root Directory** set to `frontend` (uses [frontend/vercel.json](frontend/vercel.json)).
2. Add environment variables from [frontend/.env.example](frontend/.env.example):
   - `VITE_API_URL=https://<your-render-url>`
   - `VITE_SOCKET_URL=https://<your-render-url>`
3. Deploy and verify Socket.IO status pill shows **LIVE**.

### Free-Tier Limitations & Alternatives
- **Render free tier** spins down after 15 minutes of inactivity (first request takes ~30–50s cold start) and uses an **ephemeral filesystem** (runtime SQLite resets on redeploy). StockX handles this gracefully by automatically falling back to the committed `backend/benchmarks/results.json` for benchmark visualizations on fresh boots.
- **Alternatives**: **Railway** or **Fly.io** (persistent volumes + no aggressive cold-start sleep for WebSockets).

---

## 10. Screenshots

_Capture screenshots after launching `npm start` and `npm run dev` locally or after deployment:_
- `Dashboard` — Watchlist, Price Chart, Market Depth, Order Ticket
- `Live Order Book` — Highlighted Best Bid / Best Ask & FIFO order counts
- `Benchmark Dashboard` — 5 Recharts visualizations & SHA-256 parity table

---

## 11. Demo Script (3–5 Minutes)

1. **Introduce StockX** (30s): Angel One–style NSE simulator built around Price-Time Priority with zero real money/auth.
2. **Explain Algorithm** (45s): Integer paise ticks, AVL Tree price levels (`O(log P)`), FIFO Doubly Linked List (`O(1)`), Hash Map cancellation (`O(1)`).
3. **Place a SELL Order** (30s): Open Trading Terminal, pick `RELIANCE`, place resting SELL above LTP → show depth level & FIFO order count rise live.
4. **Place a Crossing BUY Order** (30s): Switch trader profile to `Ananya`, buy at/above best ask → show instant execution at maker's price & Trade History update.
5. **Partial Fill** (30s): Place a larger BUY sweeping part of a resting level → show `PARTIALLY_FILLED` status with exact `filled` vs `remaining` quantities.
6. **Cancellation** (25s): Open **My Orders**, click `Cancel` on active order → show instant order book removal & locked cash unlocked in **Portfolio**.
7. **Live Updates** (20s): Show two browser tabs updating simultaneously over Socket.IO.
8. **Benchmark Dashboard** (60s): Compare Naive vs Optimized curves (`1.98x → 30.45x → 109.97x`), explain 1M events in ~2.15s, highlight SHA-256 parity `PASS` badges and honest Naive skip note at 500K/1M.

---

## 12. Interview Preparation (Quick Answers)

1. **Why AVL Tree instead of an array?**
   Arrays require $O(N)$ linear scans for best-price lookup or $O(N)$ shifting on sorted inserts/deletes. An AVL tree keeps height strictly bounded at $\approx 1.44 \log_2(P)$, delivering $O(\log P)$ price-level maintenance and $O(1)$ top-of-book access via cached min/max pointers.
2. **Why FIFO for same-price orders?**
   Fairness and regulatory Price-Time Priority: among traders offering the exact same price, the one who took market risk earliest must be rewarded with execution priority first.
3. **How does the HashMap help cancellation?**
   Without it, cancelling an order requires scanning the book ($O(N)$). Storing `orderId -> { queueNode, queue, tree }` lets us jump directly to the doubly linked list node and unlink it in $O(1)$ (only touching the AVL tree in $O(\log P)$ if that price level becomes empty).
4. **What happens during a partial fill?**
   When `fillQty = min(incoming.remaining, resting.remaining)`, both orders reduce `remainingQuantity` and increase `filledQuantity` by `fillQty`, a trade prints at the resting order's price, the fully exhausted side leaves the book, and any leftover quantity either continues matching or rests with status `PARTIALLY_FILLED`.
5. **What is Price-Time Priority?**
   The standard continuous double-auction rule used by NSE/BSE: **best price first** (highest bid / lowest ask), breaking equal-price ties by **earliest arrival time**.
6. **What are the time and space complexities?**
   See Section 5 table: Naive is $O(N)$ scan/cancel ($O(N^2)$ over a stream); Optimized is $O(1)$ best-price peek, $O(1)$ non-emptying cancel, and $O(\log P)$ price-level insert/delete with $O(N_{\text{total}} + P)$ space.
7. **How did you benchmark both implementations?**
   Pre-generated deterministic streams (40/30/15/15 split, outside the timed loop) run 5 times each on both engines using `process.hrtime.bigint()` and `process.memoryUsage().heapUsed`, verifying identical trade logs, order books, remaining quantities, and cancellations with streaming SHA-256 digests.
8. **What are the limitations of this simulator?**
   Single-process Node.js event loop (no distributed matching cluster or FIX protocol), limit orders only (no market/stop/IOC/FOK order types), no circuit breakers or auction sessions, no self-trade prevention, and SQLite persistence resets on free-tier ephemeral containers.

---

## 13. Final Evaluation Checklist

- [x] Both matching engines work independently (`NaiveMatchingEngine` & `OptimizedMatchingEngine`)
- [x] AVL Tree is genuinely self-balancing (`LL/LR/RR/RL` rotations verified by `validateInvariants()`)
- [x] FIFO priority verified on identical prices and identical timestamps
- [x] HashMap-based $O(1)$ cancellation verified across head/middle/tail & empty-level cleanup
- [x] Partial fills & multi-level sweeps verified
- [x] All REST APIs + Socket.IO real-time updates verified (46/46 backend tests + E2E Axios/WebSocket test)
- [x] Actual 5-run benchmark results measured, saved to SQLite, and exported (`results.json`, `results.csv`, `BENCHMARK_REPORT.md`)
- [x] Trade logs, order books, remaining quantities, and cancellations match 100% (SHA-256 parity `PASS`)
- [x] React Angel One–style frontend built cleanly (`vite build`, 7 pages + Ask AI, Axios, Socket.IO, 5 Recharts charts)
- [x] Deployment configs created (`.gitignore`, `vercel.json`, `render.yaml`, `.env.example` files)
- [x] GitHub repository pushed (`https://github.com/agasthya2006/stockx`)
- [x] Live deployment verified (Frontend: `https://stockx-lilac.vercel.app` · Backend: `https://stockx-backend-1fz7.onrender.com`)
- [ ] Backup demo video recording (user-side action)
