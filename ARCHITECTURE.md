# STOCKX — System & Algorithm Architecture

This document explains the internal architecture, data-structure design, matching execution flow, persistence layer, real-time protocol, and deployment topology of **STOCKX**.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend (React 18 + Vite + Tailwind + Recharts)"]
    UI["7 Pages + Ask AI Assistant (Angel One Dark Pro UI)"]
    AX["Axios REST Client (src/services/api.js)"]
    SIO_C["Socket.IO Client (src/services/socket.js)"]
    UI --> AX
    SIO_C --> UI
  end

  subgraph Server["Backend (Node.js v24 + Express + Socket.IO)"]
    EXP["Express Router (/api/*)"]
    SIO_S["Socket.IO Server"]
    MS["MatchingService (Ledger + Locking + Seeding + Hydration)"]
    AI["AiAssistantService (Live Book & Timing Heuristics)"]
    BS["BenchmarkService (5-Run Harness + JSON Fallback)"]
    DB["StockXDatabase (SQLite via node:sqlite)"]

    EXP --> MS
    EXP --> AI
    EXP --> BS
    AI --> MS
    AI --> BS
    MS --> DB
    BS --> DB
    MS --> SIO_S
  end

  subgraph Engines["Independent Matching Engines"]
    OPT["OptimizedMatchingEngine (AVL Tree + FIFO DLL + Map)"]
    NAIVE["NaiveMatchingEngine (Array Baseline)"]
  end

  AX -->|"HTTP JSON"| EXP
  SIO_S -->|"WebSocket Events"| SIO_C
  MS --> OPT
  BS --> OPT
  BS --> NAIVE
```

---

## 2. Core Data Structure Layout (`OptimizedMatchingEngine`)

Each stock symbol (`RELIANCE`, `TCS`, `INFY`, `HDFCBANK`, `ICICIBANK`, `WIPRO`) owns an isolated pair of self-balancing **AVL Trees** (`bids` and `asks`), while a global **Hash Map** (`activeIndex`) enables direct $O(1)$ cancellation without scanning any queue or tree.

```mermaid
flowchart LR
  MAP["activeIndex (Map) : orderId -> { order, queueNode, queue, tree }"]
  subgraph SymbolBook["SymbolBook (e.g., RELIANCE)"]
    BIDS["bids: AVLTree (max = bestBid in O(1))"]
    ASKS["asks: AVLTree (min = bestAsk in O(1))"]
    LVL["AVLNode (priceTick = 245050, height)"]
    Q["FIFOQueue (head <-> ... <-> tail, size, totalQuantity)"]
    BIDS --> LVL --> Q
    ASKS -->|"same structure"| LVL
  end
  MAP -.->|"O(1) direct pointer to FIFOQueue & QueueNode"| Q
```

### Key Design Decisions
1. **Strict Integer Price Ticks**: All matching and ledger calculations use positive safe integers (`1 INR = 100 paise` ticks, e.g. `₹2,450.50` → `245050`), completely eliminating IEEE-754 floating-point drift.
2. **Cached Extreme Pointers (`_minNode` / `_maxNode`)**: Rotations preserve sorted key order, so cached min/max pointers stay valid across all LL/LR/RR/RL rotations—giving $O(1)$ best bid and best ask lookups.
3. **Pointer Safety Across 2-Child AVL Deletion**: `activeIndex` stores a reference to the **`FIFOQueue` object** rather than the `AVLNode`. When deleting an interior node with 2 children swaps `node.price`/`node.value` with its in-order successor, every existing `FIFOQueue` reference remains valid without pointer rewrites.
4. **Incremental Level Aggregates**: `FIFOQueue` updates `size` and `totalQuantity` incrementally on enqueue, dequeue, partial fill, and cancellation so aggregated depth snapshots run in $O(P)$ without scanning individual resting orders.
5. **Complete Engine Independence**: `NaiveMatchingEngine` and `OptimizedMatchingEngine` share zero code or mutable state, ensuring differential parity tests genuinely catch discrepancies.

---

## 3. Order Matching & Settlement Sequence

```mermaid
sequenceDiagram
  actor Trader
  participant UI as React Terminal
  participant API as Express (/api/orders)
  participant MS as MatchingService
  participant ENG as OptimizedMatchingEngine
  participant DB as SQLite (stockx.db)
  participant WS as Socket.IO

  Trader->>UI: Submit BUY/SELL Limit Order
  UI->>API: POST /api/orders
  API->>MS: placeOrder(payload)
  MS->>MS: Validate & convert price to integer ticks
  MS->>MS: Reserve cash (BUY) or shares (SELL)
  MS->>ENG: placeOrder({ symbol, side, priceTicks, qty })
  loop While remainingQty > 0 & best opposite crosses
    ENG->>ENG: Peek bestAsk (BUY) or bestBid (SELL)
    ENG->>ENG: Match oldest FIFO order at maker price
    ENG->>ENG: Remove exhausted order & empty AVL level
  end
  ENG-->>MS: { order, trades, status, addedToBook }
  MS->>DB: Upsert order, insert trades, save portfolios & tx ledger
  MS->>WS: Emit orderbook:update, trade:executed, order:update, portfolio:update
  MS-->>API: 201 JSON response
  WS-->>UI: Live updates to all connected clients
```

---

## 4. SQLite Persistence Schema (`backend/data/stockx.db`)

Uses Node.js 24's built-in `node:sqlite` (`DatabaseSync`)—zero native C++ addon builds.

| Table | Purpose | Primary Key |
| --- | --- | --- |
| `orders` | All active and historical limit orders (`price_ticks`, quantities, `status`, `sequence`) | `order_id` |
| `trades` | Executed trade audit log (`buyer_order_id`, `seller_order_id`, `price_ticks`, `quantity`) | `trade_id` |
| `portfolios` | Trader cash balance, locked margin, realized P&L | `trader_id` |
| `holdings` | Per-trader, per-symbol owned quantity, locked quantity, weighted avg. cost | `(trader_id, symbol)` |
| `transactions` | Double-entry cash/share settlement ledger per trader | `tx_id` |
| `benchmark_runs` | Persisted 5-run benchmark JSON payloads & environment metadata | `id` (auto) |

### Startup Hydration
On backend startup, `MatchingService._hydrateFromDatabase()`:
1. Restores all saved `portfolios`, `holdings`, and `transactions`.
2. Loads all saved `orders` (ascending by `sequence`) and `trades` into `OptimizedMatchingEngine.hydrateState()`, reconstructing exact AVL Trees, FIFO Queues, and `activeIndex` pointers.
3. Rebuilds live intraday LTP, OHLC, volume, and price-history arrays from saved trades.
4. Seeds initial 5-level `MarketMaker` depth **only** when the database contains no saved orders, preventing duplicate liquidity across restarts.

---

## 5. Real-Time Socket.IO Contract

| Event | Direction | Payload Summary |
| --- | --- | --- |
| `market:snapshot` | Server → Client | Initial quotes for all 6 symbols, simulated indices, engine stats |
| `subscribe` / `unsubscribe` | Client → Server | Symbol room subscription (`RELIANCE`, `TCS`, etc.) |
| `orderbook:update` | Server → Client | Updated aggregated book, `marketQuote`, engine stats |
| `trade:executed` | Server → Client | Executed trade details + updated `marketQuote` |
| `order:update` | Server → Client | `{ event: 'PLACED' \| 'CANCELLED', order }` |
| `portfolio:update` | Server → Client | `{ traderId }` triggering fresh ledger sync |

---

## 6. Benchmarking & Parity Architecture

1. **Deterministic Event Generator** (`backend/benchmarks/generateEvents.js`): Uses a seeded Mulberry32 PRNG (`seed=20261226`) to produce identical arrays of `10K`, `50K`, `100K`, `500K`, and `1M` events (40% resting limits, 30% marketable orders, 15% cancellations, 15% near-touch limits).
2. **Isolation**: Event generation runs strictly outside the timed loop (`process.hrtime.bigint()`). Memory is sampled continuously via `process.memoryUsage().heapUsed`.
3. **5-Iteration Averaging**: Measures total time, average latency, separate insertion / matching / cancellation latencies, throughput, peak heap memory, trades, partial fills, cancellations, and max resting orders.
4. **Abort-on-Mismatch Parity Check**: Computes streaming SHA-256 digests over every executed trade, final FIFO order book, final order remaining quantities, and cancellation outcomes. Any mismatch immediately throws and invalidates the run.
5. **Artifacts & Ephemeral Deploy Fallback**: Exports `results.json`, `results.csv`, and `BENCHMARK_REPORT.md`. On fresh deployments where SQLite is empty (e.g. Render free tier), `BenchmarkService` reads `backend/benchmarks/results.json` automatically.

---

## 7. Ask AI Analytics Service

`backend/services/aiAssistantService.js` provides deterministic, zero-API-key market insights computed directly from live `MatchingService` state:
- **Order-book imbalance** (`bidQty / (bidQty + askQty) - 50%`)
- **Spread & liquidity rating**
- **Short-term SMA momentum** from live trade history
- **Composite simulated heuristic score** (`-100` to `+100`) producing `BUY BIAS`, `SELL BIAS`, or `NEUTRAL` plus derived support/resistance entry zones
- **NSE session timing guide** (`09:15–09:45`, `09:45–11:30`, `11:30–01:30`, `02:30–03:30`)
- Natural-language handlers for stock analysis, comparisons, portfolio reviews, timing advice, and AVL/FIFO benchmark summaries.

---

## 8. Deployment Topology

```mermaid
flowchart LR
  USER["Browser"] --> VERCEL["Vercel (Static React/Vite SPA - frontend/)"]
  VERCEL -->|"VITE_API_URL / REST"| RENDER["Render Free Tier (Node 24 - backend/)"]
  VERCEL <-->|"VITE_SOCKET_URL / WSS"| RENDER
  RENDER --> SQLITE["SQLite (stockx.db)"]
  RENDER -.->|"Fallback on cold boot"| JSON["benchmarks/results.json"]
```
