import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { TradingTerminalPage } from './pages/TradingTerminalPage';
import { OrderBookPage } from './pages/OrderBookPage';
import { TradeHistoryPage } from './pages/TradeHistoryPage';
import { MyOrdersPage } from './pages/MyOrdersPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { BenchmarkPage } from './pages/BenchmarkPage';
import { AskAIPage } from './pages/AskAIPage';
import { api } from './services/api';
import { getSocket } from './services/socket';

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [selectedSymbol, setSelectedSymbol] = useState(() => {
    try {
      return localStorage.getItem('stockx_selected_symbol') || 'RELIANCE';
    } catch {
      return 'RELIANCE';
    }
  });
  const [traderId, setTraderId] = useState(() => {
    const legacyMap = { Aarav: 'Agasthya', Priya: 'Ananya', Meera: 'Vijaya' };
    try {
      const saved = localStorage.getItem('stockx_trader_id');
      return legacyMap[saved] || saved || 'Agasthya';
    } catch {
      return 'Agasthya';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('stockx_selected_symbol', selectedSymbol);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedSymbol]);

  useEffect(() => {
    try {
      localStorage.setItem('stockx_trader_id', traderId);
    } catch {
      // Ignore storage quota errors
    }
  }, [traderId]);

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('stockx_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('stockx_theme', theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [quotes, setQuotes] = useState([]);
  const [indices, setIndices] = useState([]);
  const [engineStats, setEngineStats] = useState(null);
  const [orderBook, setOrderBook] = useState(null);
  const [orders, setOrders] = useState([]);
  const [allTrades, setAllTrades] = useState([]);
  const [portfolio, setPortfolio] = useState(null);
  const [benchmarkResults, setBenchmarkResults] = useState([]);
  const [prefill, setPrefill] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const selectedSymbolRef = useRef(selectedSymbol);
  const traderIdRef = useRef(traderId);
  selectedSymbolRef.current = selectedSymbol;
  traderIdRef.current = traderId;

  const loadInitialState = useCallback(async (sym, trader) => {
    try {
      setLoading(true);
      setLoadError(null);
      const [quotesRes, bookRes, ordersRes, tradesRes, portfolioRes, benchRes] =
        await Promise.all([
          api.getMarketQuotes(),
          api.getOrderBook(sym),
          api.getOrders({ traderId: trader }),
          api.getTrades(),
          api.getPortfolio(trader),
          api.getBenchmarkResults(),
        ]);
      setQuotes(quotesRes.quotes || []);
      setIndices(quotesRes.indices || []);
      setEngineStats(quotesRes.engineStats || null);
      setOrderBook(bookRes);
      setOrders(ordersRes.orders || []);
      setAllTrades(tradesRes.trades || []);
      setPortfolio(portfolioRes);
      setBenchmarkResults(benchRes.results || []);
    } catch (err) {
      setLoadError(
        err.message || 'Unable to connect to StockX backend on http://localhost:5000'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Load initial data on mount
  useEffect(() => {
    loadInitialState(selectedSymbol, traderId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Reload order book when switching selected symbol
  useEffect(() => {
    api
      .getOrderBook(selectedSymbol)
      .then(setOrderBook)
      .catch(() => {});
  }, [selectedSymbol]);

  // Reload orders & portfolio when switching trader profile
  useEffect(() => {
    api
      .getPortfolio(traderId)
      .then(setPortfolio)
      .catch(() => {});
    api
      .getOrders({ traderId })
      .then((res) => setOrders(res.orders || []))
      .catch(() => {});
  }, [traderId]);

  // Wire Socket.IO real-time updates
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      socket.emit('subscribe', selectedSymbolRef.current);
    };
    const onDisconnect = () => setConnected(false);

    const onMarketSnapshot = (payload) => {
      if (payload.quotes) setQuotes(payload.quotes);
      if (payload.indices) setIndices(payload.indices);
      if (payload.stats) setEngineStats(payload.stats);
    };

    const onOrderBookUpdate = (payload) => {
      if (payload.stats) setEngineStats(payload.stats);
      if (payload.symbol === selectedSymbolRef.current && payload.orderBook) {
        setOrderBook(payload.orderBook);
      }
      if (payload.marketQuote) {
        setQuotes((prev) =>
          prev.map((q) => (q.symbol === payload.symbol ? payload.marketQuote : q))
        );
      }
    };

    const onTradeExecuted = (payload) => {
      if (payload.trade) {
        setAllTrades((prev) => {
          if (prev.some((t) => t.tradeId === payload.trade.tradeId)) return prev;
          return [payload.trade, ...prev].slice(0, 300);
        });
      }
      if (payload.marketQuote) {
        setQuotes((prev) =>
          prev.map((q) => (q.symbol === payload.symbol ? payload.marketQuote : q))
        );
      }
      // Refresh derived indices cleanly
      api
        .getMarketQuotes()
        .then((res) => {
          setIndices(res.indices || []);
          setEngineStats(res.engineStats || null);
        })
        .catch(() => {});
    };

    const onOrderUpdate = (payload) => {
      if (!payload.order) return;
      if (payload.order.traderId === traderIdRef.current) {
        api
          .getOrders({ traderId: traderIdRef.current })
          .then((res) => setOrders(res.orders || []))
          .catch(() => {});
      }
    };

    const onPortfolioUpdate = (payload) => {
      if (payload.traderId === traderIdRef.current) {
        api
          .getPortfolio(traderIdRef.current)
          .then(setPortfolio)
          .catch(() => {});
        api
          .getOrders({ traderId: traderIdRef.current })
          .then((res) => setOrders(res.orders || []))
          .catch(() => {});
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('market:snapshot', onMarketSnapshot);
    socket.on('orderbook:update', onOrderBookUpdate);
    socket.on('trade:executed', onTradeExecuted);
    socket.on('order:update', onOrderUpdate);
    socket.on('portfolio:update', onPortfolioUpdate);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('market:snapshot', onMarketSnapshot);
      socket.off('orderbook:update', onOrderBookUpdate);
      socket.off('trade:executed', onTradeExecuted);
      socket.off('order:update', onOrderUpdate);
      socket.off('portfolio:update', onPortfolioUpdate);
    };
  }, []);

  const handlePlaceOrder = async (payload) => {
    const res = await api.placeOrder(payload);
    // Immediate state refresh alongside Socket.IO events
    if (res.orderBook && res.order?.symbol === selectedSymbol) {
      setOrderBook(res.orderBook);
    }
    const [ordersRes, portfolioRes] = await Promise.all([
      api.getOrders({ traderId }),
      api.getPortfolio(traderId),
    ]);
    setOrders(ordersRes.orders || []);
    setPortfolio(portfolioRes);
    return res;
  };

  const handleCancelOrder = async (orderId) => {
    const res = await api.cancelOrder(orderId);
    const [ordersRes, portfolioRes] = await Promise.all([
      api.getOrders({ traderId }),
      api.getPortfolio(traderId),
    ]);
    setOrders(ordersRes.orders || []);
    setPortfolio(portfolioRes);
    return res;
  };

  const handlePriceClick = (price, side) => {
    setPrefill({ price, side, nonce: Date.now() });
  };

  const handleRunBenchmark = async (params) => {
    const res = await api.runBenchmark(params);
    setBenchmarkResults(res.results || []);
    return res;
  };

  const handleRefreshBenchmarks = async () => {
    const res = await api.getBenchmarkResults();
    setBenchmarkResults(res.results || []);
  };

  const symbolTrades = allTrades.filter((t) => t.symbol === selectedSymbol);
  const openOrderCount = orders.filter(
    (o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED'
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-ao-bg text-ao-text">
      <TopBar
        indices={indices}
        connected={connected}
        traderId={traderId}
        availableTraders={portfolio?.availableTraders || ['Agasthya', 'Ananya', 'Rohan', 'Vijaya']}
        onTraderChange={setTraderId}
        portfolio={portfolio}
        engineStats={engineStats}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <div className="flex flex-1 min-h-0">
        <Sidebar
          activePage={activePage}
          onNavigate={setActivePage}
          openOrderCount={openOrderCount}
        />

        <main className="flex-1 overflow-y-auto p-4 lg:p-5">
          {loading && !loadError && (
            <div className="mb-4 px-3 py-2 rounded-lg bg-ao-panel border border-ao-border text-xs text-ao-muted flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-ao-primary border-t-transparent animate-spin" />
              Connecting to StockX matching engine and loading market depth...
            </div>
          )}

          {loadError && (
            <div className="mb-4 p-3 rounded-lg bg-ao-sellSoft border border-ao-sell/40 text-xs text-red-200 flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => loadInitialState(selectedSymbol, traderId)}
                className="px-2.5 py-1 rounded bg-ao-sell/30 hover:bg-ao-sell/50 font-semibold text-white"
              >
                Retry
              </button>
            </div>
          )}

          {activePage === 'dashboard' && (
            <DashboardPage
              quotes={quotes}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              orderBook={orderBook}
              trades={symbolTrades}
              portfolio={portfolio}
              traderId={traderId}
              engineStats={engineStats}
              prefill={prefill}
              onPriceClick={handlePriceClick}
              onPlaceOrder={handlePlaceOrder}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'terminal' && (
            <TradingTerminalPage
              quotes={quotes}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              orderBook={orderBook}
              orders={orders}
              trades={symbolTrades}
              portfolio={portfolio}
              traderId={traderId}
              prefill={prefill}
              onPriceClick={handlePriceClick}
              onPlaceOrder={handlePlaceOrder}
              onCancelOrder={handleCancelOrder}
            />
          )}

          {activePage === 'orderbook' && (
            <OrderBookPage
              quotes={quotes}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              orderBook={orderBook}
              onPriceClick={handlePriceClick}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'trades' && (
            <TradeHistoryPage
              quotes={quotes}
              allTrades={allTrades}
              orders={orders}
              onCancelOrder={handleCancelOrder}
            />
          )}

          {activePage === 'orders' && (
            <MyOrdersPage
              orders={orders}
              traderId={traderId}
              onCancelOrder={handleCancelOrder}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'portfolio' && (
            <PortfolioPage
              portfolio={portfolio}
              traderId={traderId}
              onSelectSymbol={setSelectedSymbol}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'benchmark' && (
            <BenchmarkPage
              results={benchmarkResults}
              onRunBenchmark={handleRunBenchmark}
              onRefresh={handleRefreshBenchmarks}
            />
          )}

          {activePage === 'askai' && (
            <AskAIPage
              traderId={traderId}
              onSelectSymbol={setSelectedSymbol}
              onPriceClick={handlePriceClick}
              onNavigate={setActivePage}
            />
          )}
        </main>
      </div>
    </div>
  );
}
