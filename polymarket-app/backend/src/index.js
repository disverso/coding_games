import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import http from 'http';
import dotenv from 'dotenv';
import polymarketService from './polymarketService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

// Middleware
app.use(cors({
  origin: [FRONTEND_URL, 'http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));
app.use(express.json());

// Initialize Polymarket service
polymarketService.initialize();

/**
 * REST API Routes
 */

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Get paginated list of markets
app.get('/api/markets', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 0;
    const limit = parseInt(req.query.limit) || 20;
    const filters = {
      closed: req.query.closed === 'true',
      archived: req.query.archived === 'true',
      category: req.query.category,
    };

    const result = await polymarketService.getMarkets(page, limit, filters);
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(500).json(result);
    }
  } catch (error) {
    console.error('Error in /api/markets:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      data: [],
      pagination: { page: 0, limit: 20, total: 0, hasMore: false },
    });
  }
});

// Get market details by ID
app.get('/api/markets/:marketId', async (req, res) => {
  try {
    const { marketId } = req.params;
    const result = await polymarketService.getMarketDetails(marketId);
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(404).json(result);
    }
  } catch (error) {
    console.error(`Error in /api/markets/${req.params.marketId}:`, error);
    res.status(500).json({
      success: false,
      error: error.message,
      data: null,
    });
  }
});

// Place an order (requires authentication)
app.post('/api/orders', async (req, res) => {
  try {
    const { marketId, direction, price, size, outcome } = req.body;

    if (!marketId || !direction || !price || !size || !outcome) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: marketId, direction, price, size, outcome',
      });
    }

    const result = await polymarketService.placeOrder(marketId, direction, price, size, outcome);
    
    if (result.success) {
      res.status(201).json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (error) {
    console.error('Error placing order:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Cancel an order
app.delete('/api/orders/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    const result = await polymarketService.cancelOrder(orderId);
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (error) {
    console.error('Error cancelling order:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Get open orders
app.get('/api/orders', async (req, res) => {
  try {
    const result = await polymarketService.getOpenOrders();
    res.json(result);
  } catch (error) {
    console.error('Error fetching open orders:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      data: [],
    });
  }
});

// Get user balance
app.get('/api/balance', async (req, res) => {
  try {
    const result = await polymarketService.getBalance();
    if (result.success) {
      res.json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (error) {
    console.error('Error fetching balance:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      data: null,
    });
  }
});

/**
 * WebSocket Server for Real-time Updates
 */
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Store active subscriptions per connection
const connections = new Map();

wss.on('connection', (ws) => {
  const clientId = `client_${Date.now()}`;
  connections.set(clientId, { ws, subscriptions: new Set() });

  console.log(`🔌 Client connected: ${clientId}`);

  ws.on('message', async (message) => {
    try {
      const msg = JSON.parse(message.toString());

      switch (msg.type) {
        case 'subscribe': {
          const { marketId } = msg;
          if (!marketId) {
            ws.send(JSON.stringify({ type: 'error', message: 'marketId required' }));
            break;
          }

          // Subscribe to market updates
          const subId = polymarketService.subscribeToMarket(marketId, (data) => {
            if (ws.readyState === ws.OPEN) {
              ws.send(JSON.stringify(data));
            }
          });

          connections.get(clientId).subscriptions.add(subId);
          
          ws.send(JSON.stringify({
            type: 'subscribed',
            subscriptionId: subId,
            marketId,
          }));

          // Send initial data
          const details = await polymarketService.getMarketDetails(marketId);
          if (details.success && ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({
              type: 'market_update',
              marketId,
              data: details.data,
              timestamp: new Date().toISOString(),
            }));
          }
          break;
        }

        case 'unsubscribe': {
          const { subscriptionId } = msg;
          if (subscriptionId) {
            polymarketService.unsubscribe(subscriptionId);
            const clientData = connections.get(clientId);
            if (clientData) {
              clientData.subscriptions.delete(subscriptionId);
            }
            ws.send(JSON.stringify({
              type: 'unsubscribed',
              subscriptionId,
            }));
          }
          break;
        }

        case 'ping': {
          ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          break;
        }

        default:
          ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
      }
    } catch (error) {
      console.error('Error processing WebSocket message:', error);
      ws.send(JSON.stringify({ type: 'error', message: error.message }));
    }
  });

  ws.on('close', () => {
    console.log(`🔌 Client disconnected: ${clientId}`);
    
    // Clean up subscriptions
    const clientData = connections.get(clientId);
    if (clientData) {
      for (const subId of clientData.subscriptions) {
        polymarketService.unsubscribe(subId);
      }
      connections.delete(clientId);
    }
  });

  ws.on('error', (error) => {
    console.error(`WebSocket error for ${clientId}:`, error);
  });

  // Send welcome message
  ws.send(JSON.stringify({
    type: 'connected',
    clientId,
    timestamp: new Date().toISOString(),
  }));
});

// Start real-time update polling
setInterval(() => {
  polymarketService.startRealTimeUpdates(2000);
}, 2000);

// Start server
server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   🚀 Polymarket Backend Server Running                    ║
║                                                           ║
║   REST API:  http://localhost:${PORT}/api                 ║
║   WebSocket: ws://localhost:${PORT}/ws                    ║
║                                                           ║
║   Endpoints:                                              ║
║   GET  /api/health          - Health check                ║
║   GET  /api/markets         - List markets (paginated)    ║
║   GET  /api/markets/:id     - Market details              ║
║   POST /api/orders          - Place order                 ║
║   DELETE /api/orders/:id    - Cancel order                ║
║   GET  /api/orders          - Get open orders             ║
║   GET  /api/balance         - Get user balance            ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

export default app;
