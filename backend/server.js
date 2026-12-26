'use strict';

const http = require('node:http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const { StockXDatabase } = require('./services/database');
const { MatchingService } = require('./services/matchingService');
const { BenchmarkService } = require('./services/benchmarkService');
const { AiAssistantService } = require('./services/aiAssistantService');
const { createOrderRoutes } = require('./routes/orderRoutes');
const { createTradeRoutes } = require('./routes/tradeRoutes');
const { createBenchmarkRoutes } = require('./routes/benchmarkRoutes');
const { createAiRoutes } = require('./routes/aiRoutes');

/**
 * Builds the Express + HTTP + Socket.IO StockX backend application.
 * Exported as a factory so tests can spin up isolated ephemeral servers cleanly.
 * @param {object} [options]
 */
function createApp(options = {}) {
  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: options.corsOrigin || '*',
      methods: ['GET', 'POST', 'DELETE'],
    },
  });

  app.use(cors({ origin: options.corsOrigin || '*' }));
  app.use(express.json({ limit: '1mb' }));

  const db = options.db !== undefined ? options.db : new StockXDatabase(options.dbPath);

  const matchingService = new MatchingService({
    db,
    seedInitialMarket: options.seedInitialMarket !== false,
    onEvent: (eventName, payload) => {
      io.emit(eventName, payload);
    },
  });

  const benchmarkService = new BenchmarkService(db, {
    allowFileFallback: options.allowBenchmarkFileFallback === true,
  });

  const aiService = new AiAssistantService(matchingService, benchmarkService);

  // Socket.IO connection lifecycle
  io.on('connection', (socket) => {
    socket.emit('market:snapshot', {
      ...matchingService.getAllQuotes(),
      stats: matchingService.getEngineStats(),
    });

    socket.on('subscribe', (symbol) => {
      if (typeof symbol === 'string' && symbol.trim().length > 0) {
        const normalized = symbol.trim().toUpperCase();
        socket.join(`symbol:${normalized}`);
        try {
          socket.emit('orderbook:update', {
            symbol: normalized,
            orderBook: matchingService.getOrderBook(normalized),
            marketQuote: matchingService.getQuote(normalized),
            stats: matchingService.getEngineStats(),
          });
        } catch {
          // Ignore invalid symbol subscriptions.
        }
      }
    });

    socket.on('unsubscribe', (symbol) => {
      if (typeof symbol === 'string' && symbol.trim().length > 0) {
        socket.leave(`symbol:${symbol.trim().toUpperCase()}`);
      }
    });
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'StockX Matching Engine API',
      timestamp: Date.now(),
      engine: matchingService.getEngineStats(),
    });
  });

  // REST API Routes
  app.use('/api', createOrderRoutes(matchingService));
  app.use('/api', createTradeRoutes(matchingService));
  app.use('/api', createBenchmarkRoutes(benchmarkService));
  app.use('/api', createAiRoutes(aiService));

  // 404 handler for unknown API routes
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Centralized error handler
  app.use((err, req, res, _next) => {
    const status = err.statusCode || 500;
    if (status >= 500) {
      console.error('[StockX API Error]', err);
    }
    res.status(status).json({
      error: err.message || 'Internal server error',
      code: err.code || undefined,
    });
  });

  return { app, server, io, db, matchingService, benchmarkService };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 5000;
  const rawOrigins = process.env.CORS_ORIGIN;
  const corsOrigin = rawOrigins
    ? rawOrigins.split(',').map((o) => o.trim()).filter(Boolean)
    : '*';
  const { server } = createApp({ corsOrigin, allowBenchmarkFileFallback: true });
  server.listen(PORT, () => {
    console.log(`StockX backend running on http://localhost:${PORT}`);
    console.log('Engine: OptimizedMatchingEngine (AVL Tree + FIFO Queue + Hash Map)');
    console.log(`CORS allowed origins: ${Array.isArray(corsOrigin) ? corsOrigin.join(', ') : corsOrigin}`);
  });
}

module.exports = { createApp };
