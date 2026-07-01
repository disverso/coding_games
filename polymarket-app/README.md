# Polymarket CLOB Client Application

A full-stack Node.js application for interacting with Polymarket's CLOB (Central Limit Order Book) API, featuring real-time market data updates.

## Project Structure

```
polymarket-app/
├── backend/           # Node.js Express + WebSocket server
│   ├── src/
│   │   ├── index.js              # Main server entry point
│   │   └── polymarketService.js  # CLOB client service
│   ├── .env.example
│   └── package.json
└── frontend/          # React + Vite frontend
    ├── src/
    │   ├── App.jsx
    │   ├── main.jsx
    │   └── index.css
    ├── index.html
    └── package.json
```

## Features

### Backend (Node.js + Express)
- **REST API** for market data and order management
- **WebSocket server** for real-time market updates
- **CLOB Client integration** using official Polymarket SDK
- **Pagination support** for market listings (20 per page)
- **Order placement** (buy/sell)
- **Order cancellation**
- **Balance checking**

### Frontend (React + Vite)
- **Markets list view** with pagination (20 markets per page)
- **Market detail view** with real-time updates
- **Live order book** display
- **WebSocket connection** for live data
- **Responsive design**

## Installation

### Backend Setup

```bash
cd polymarket-app/backend

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env and add your private key

# Start the server
npm start
# Or for development with auto-reload:
npm run dev
```

### Frontend Setup

```bash
cd polymarket-app/frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

## Environment Variables

### Backend (.env)

```env
# Your wallet private key (REQUIRED for trading)
POLYMARKET_PRIVATE_KEY=your_private_key_here

# CLOB API URL
CLOB_API_URL=https://clob.polymarket.com

# Server configuration
PORT=3001
FRONTEND_URL=http://localhost:3000
```

⚠️ **Security Warning**: Never commit your `.env` file or share your private key!

## API Endpoints

### REST API (http://localhost:3001/api)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/markets?page=0&limit=20` | Get paginated markets list |
| GET | `/markets/:marketId` | Get market details with order book |
| POST | `/orders` | Place an order |
| DELETE | `/orders/:orderId` | Cancel an order |
| GET | `/orders` | Get open orders |
| GET | `/balance` | Get user balance |

### WebSocket (ws://localhost:3001/ws)

Connect to the WebSocket server for real-time updates:

```javascript
const ws = new WebSocket('ws://localhost:3001/ws');

// Subscribe to market updates
ws.send(JSON.stringify({
  type: 'subscribe',
  marketId: '0x...'
}));

// Receive updates
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log('Update:', data);
};

// Unsubscribe
ws.send(JSON.stringify({
  type: 'unsubscribe',
  subscriptionId: 'sub_...'
}));
```

## Usage Examples

### Fetching Markets (Backend)

```javascript
import polymarketService from './polymarketService.js';

// Get first page of markets (20 items)
const markets = await polymarketService.getMarkets(0, 20);
console.log(markets.data);

// Get market details
const details = await polymarketService.getMarketDetails('0x_market_id');
console.log(details.data);
```

### Placing an Order

```javascript
const order = await polymarketService.placeOrder(
  '0x_market_id',  // Market ID
  'BUY',           // Direction: BUY or SELL
  50,              // Price in cents ($0.50)
  100,             // Number of shares
  'outcome_token'  // Outcome token ID
);
```

### Real-time Updates

```javascript
// Subscribe to market updates
const subId = polymarketService.subscribeToMarket('0x_market_id', (data) => {
  console.log('Real-time update:', data);
});

// Unsubscribe later
polymarketService.unsubscribe(subId);
```

## CLOB Client Methods

The `PolymarketService` class provides these methods:

- `initialize()` - Initialize CLOB client with wallet
- `getMarkets(page, limit, filters)` - Get paginated markets
- `getMarketDetails(marketId)` - Get market details with order book
- `getOrderBook(marketId, outcome)` - Get order book for a market
- `placeOrder(marketId, direction, price, size, outcome)` - Place an order
- `cancelOrder(orderId)` - Cancel an order
- `getOpenOrders()` - Get user's open orders
- `getBalance()` - Get user's balance
- `subscribeToMarket(marketId, callback)` - Subscribe to real-time updates
- `unsubscribe(subscriptionId)` - Unsubscribe from updates

## Development

### Running in Development Mode

Terminal 1 (Backend):
```bash
cd polymarket-app/backend
npm run dev
```

Terminal 2 (Frontend):
```bash
cd polymarket-app/frontend
npm run dev
```

Access the app at http://localhost:3000

### Building for Production

```bash
# Build frontend
cd polymarket-app/frontend
npm run build

# The built files will be in dist/
```

## Notes

- The application uses Polygon mainnet (chain ID 137) by default
- For testnet, change `CLOB_API_URL` to `https://clob.sandbox.polymarket.com`
- Real-time updates poll every 2 seconds by default
- The frontend proxies API requests through Vite dev server

## License

MIT
