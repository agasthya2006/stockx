import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '';

const client = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 180_000, // Allow long-running 5-iteration benchmark requests
});

client.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const serverMessage = error.response?.data?.error;
    const err = new Error(serverMessage || error.message || 'Network request failed');
    err.status = error.response?.status;
    err.code = error.response?.data?.code;
    return Promise.reject(err);
  }
);

export const api = {
  getHealth: () => client.get('/api/health'),
  getMarketQuotes: () => client.get('/api/market/quotes'),
  getOrderBook: (symbol) => client.get(`/api/orderbook/${encodeURIComponent(symbol)}`),
  getTrades: (symbol) =>
    symbol ? client.get(`/api/trades/${encodeURIComponent(symbol)}`) : client.get('/api/trades'),
  getOrders: (params = {}) => client.get('/api/orders', { params }),
  placeOrder: (payload) => client.post('/api/orders', payload),
  cancelOrder: (orderId) => client.delete(`/api/orders/${encodeURIComponent(orderId)}`),
  getPortfolio: (traderId) => client.get('/api/portfolio', { params: { traderId: traderId || 'Agasthya' } }),
  getBenchmarkResults: () => client.get('/api/benchmark/results'),
  runBenchmark: (payload) => client.post('/api/benchmark/run', payload),
  getAiInsights: () => client.get('/api/ai/insights'),
  askAi: (question, traderId) => client.post('/api/ai/ask', { question, traderId }),
};
