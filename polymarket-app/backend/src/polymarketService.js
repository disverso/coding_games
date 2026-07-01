import { ClobClient } from '@polymarket/clob-client';
import { Wallet } from 'ethers';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Polymarket CLOB Client Service
 * Handles all interactions with Polymarket's CLOB API
 */
class PolymarketService {
  constructor() {
    this.client = null;
    this.wsClients = new Map(); // Store WebSocket clients for real-time data
    this.initialized = false;
  }

  /**
   * Initialize the CLOB client with wallet
   */
  async initialize() {
    if (this.initialized) {
      console.log('CLOB client already initialized');
      return;
    }

    const privateKey = process.env.POLYMARKET_PRIVATE_KEY;
    const clobUrl = process.env.CLOB_API_URL || 'https://clob.polymarket.com';

    if (!privateKey || privateKey === 'your_private_key_here') {
      console.warn('⚠️  No private key configured. Running in read-only mode.');
      console.warn('   Copy .env.example to .env and add your private key for trading.');
      this.initialized = true;
      return;
    }

    try {
      const wallet = new Wallet(privateKey);
      this.client = new ClobClient({
        host: clobUrl,
        signer: wallet,
        chainId: 137, // Polygon mainnet
      });

      console.log('✅ CLOB client initialized successfully');
      this.initialized = true;
    } catch (error) {
      console.error('❌ Failed to initialize CLOB client:', error.message);
      this.initialized = true; // Still mark as initialized to allow read-only operations
    }
  }

  /**
   * Get list of markets with pagination
   * @param {number} page - Page number (starting from 0)
   * @param {number} limit - Number of markets per page
   * @param {object} filters - Optional filters
   * @returns {Promise<object>} Paginated markets data
   */
  async getMarkets(page = 0, limit = 20, filters = {}) {
    try {
      // Using CLOB API v2 endpoints (current as of 2026)
      const params = new URLSearchParams({
        limit: limit.toString(),
        offset: (page * limit).toString(),
      });

      if (filters.closed) {
        params.append('closed', filters.closed.toString());
      }
      if (filters.archived) {
        params.append('archived', filters.archived.toString());
      }
      if (filters.category) {
        params.append('category', filters.category);
      }

      const response = await fetch(
        `${process.env.CLOB_API_URL || 'https://clob.polymarket.com'}/markets?${params}`
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      
      return {
        success: true,
        data: data.data || [],
        pagination: {
          page,
          limit,
          total: data.total || data.length,
          hasMore: (page + 1) * limit < (data.total || data.length),
        },
      };
    } catch (error) {
      console.error('Error fetching markets:', error);
      return {
        success: false,
        error: error.message,
        data: [],
        pagination: { page, limit, total: 0, hasMore: false },
      };
    }
  }

  /**
   * Get detailed information for a specific market
   * @param {string} marketId - The market ID (condition ID)
   * @returns {Promise<object>} Market details
   */
  async getMarketDetails(marketId) {
    try {
      const response = await fetch(
        `${process.env.CLOB_API_URL || 'https://clob.polymarket.com'}/markets/${marketId}`
      );

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      // Fetch order book for real-time pricing
      const orderBook = await this.getOrderBook(marketId);

      return {
        success: true,
        data: {
          ...data,
          orderBook,
          lastUpdated: new Date().toISOString(),
        },
      };
    } catch (error) {
      console.error(`Error fetching market ${marketId}:`, error);
      return {
        success: false,
        error: error.message,
        data: null,
      };
    }
  }

  /**
   * Get order book for a market
   * @param {string} marketId - The market ID
   * @param {string} outcome - Optional specific outcome
   * @returns {Promise<object>} Order book data
   */
  async getOrderBook(marketId, outcome = null) {
    try {
      const endpoint = outcome
        ? `/book/${marketId}?outcome=${outcome}`
        : `/book/${marketId}`;

      const response = await fetch(
        `${process.env.CLOB_API_URL || 'https://clob.polymarket.com'}${endpoint}`
      );

      if (!response.ok) {
        return { bids: [], asks: [] };
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error(`Error fetching order book for ${marketId}:`, error);
      return { bids: [], asks: [] };
    }
  }

  /**
   * Place an order on a market
   * @param {string} marketId - The market ID
   * @param {string} direction - 'BUY' or 'SELL'
   * @param {number} price - Price in cents (e.g., 50 = $0.50)
   * @param {number} size - Number of shares
   * @param {string} outcome - Outcome token ID
   * @returns {Promise<object>} Order result
   */
  async placeOrder(marketId, direction, price, size, outcome) {
    if (!this.client) {
      return {
        success: false,
        error: 'CLOB client not initialized. Please configure your private key.',
      };
    }

    try {
      const orderPayload = {
        tokenID: outcome,
        action: direction.toLowerCase(), // 'buy' or 'sell'
        price: price / 100, // Convert cents to dollars
        size: size,
        expiration: 0, // Good till cancelled
      };

      const result = await this.client.createAndPostOrder(orderPayload);

      return {
        success: true,
        data: result,
        message: `Order placed successfully: ${direction} ${size} shares at $${price / 100}`,
      };
    } catch (error) {
      console.error('Error placing order:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Cancel an order
   * @param {string} orderId - The order ID to cancel
   * @returns {Promise<object>} Cancel result
   */
  async cancelOrder(orderId) {
    if (!this.client) {
      return {
        success: false,
        error: 'CLOB client not initialized.',
      };
    }

    try {
      const result = await this.client.cancel(orderId);
      return {
        success: true,
        data: result,
        message: 'Order cancelled successfully',
      };
    } catch (error) {
      console.error('Error cancelling order:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get user's open orders
   * @returns {Promise<object>} List of open orders
   */
  async getOpenOrders() {
    if (!this.client) {
      return {
        success: false,
        error: 'CLOB client not initialized.',
        data: [],
      };
    }

    try {
      const orders = await this.client.openOrders;
      return {
        success: true,
        data: orders,
      };
    } catch (error) {
      console.error('Error fetching open orders:', error);
      return {
        success: false,
        error: error.message,
        data: [],
      };
    }
  }

  /**
   * Get user's balance
   * @returns {Promise<object>} Balance information
   */
  async getBalance() {
    if (!this.client) {
      return {
        success: false,
        error: 'CLOB client not initialized.',
        data: null,
      };
    }

    try {
      const balance = await this.client.balance;
      return {
        success: true,
        data: balance,
      };
    } catch (error) {
      console.error('Error fetching balance:', error);
      return {
        success: false,
        error: error.message,
        data: null,
      };
    }
  }

  /**
   * Subscribe to real-time market data via WebSocket
   * @param {string} marketId - The market ID to subscribe to
   * @param {Function} callback - Callback function for updates
   * @returns {string} Subscription ID
   */
  subscribeToMarket(marketId, callback) {
    const subId = `sub_${marketId}_${Date.now()}`;
    
    // Store subscription
    if (!this.wsClients.has(marketId)) {
      this.wsClients.set(marketId, new Set());
    }
    this.wsClients.get(marketId).add({ id: subId, callback });

    console.log(`📡 Subscribed to market ${marketId} (${this.wsClients.get(marketId).size} subscribers)`);

    return subId;
  }

  /**
   * Unsubscribe from market updates
   * @param {string} subscriptionId - The subscription ID
   */
  unsubscribe(subscriptionId) {
    for (const [marketId, subscribers] of this.wsClients.entries()) {
      for (const sub of subscribers) {
        if (sub.id === subscriptionId) {
          subscribers.delete(sub);
          console.log(`🔌 Unsubscribed from market ${marketId}`);
          return;
        }
      }
    }
  }

  /**
   * Broadcast update to all subscribers of a market
   * @param {string} marketId - The market ID
   * @param {object} data - Update data
   */
  broadcastUpdate(marketId, data) {
    const subscribers = this.wsClients.get(marketId);
    if (subscribers) {
      for (const sub of subscribers) {
        try {
          sub.callback(data);
        } catch (error) {
          console.error(`Error broadcasting to subscriber ${sub.id}:`, error);
        }
      }
    }
  }

  /**
   * Start polling for real-time updates on active subscriptions
   * @param {number} intervalMs - Polling interval in milliseconds
   */
  startRealTimeUpdates(intervalMs = 2000) {
    const activeMarkets = Array.from(this.wsClients.keys());
    
    if (activeMarkets.length === 0) {
      return;
    }

    console.log(`🔄 Starting real-time updates for ${activeMarkets.length} markets`);

    const poll = async () => {
      for (const marketId of activeMarkets) {
        try {
          const details = await this.getMarketDetails(marketId);
          if (details.success) {
            this.broadcastUpdate(marketId, {
              type: 'market_update',
              marketId,
              data: details.data,
              timestamp: new Date().toISOString(),
            });
          }
        } catch (error) {
          console.error(`Error polling market ${marketId}:`, error);
        }
      }
    };

    // Initial poll
    poll();
    
    // Set up interval
    const intervalId = setInterval(poll, intervalMs);
    
    return () => clearInterval(intervalId);
  }
}

// Export singleton instance
export const polymarketService = new PolymarketService();
export default polymarketService;
