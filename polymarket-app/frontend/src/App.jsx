import { useState, useEffect, useCallback } from 'react';

const API_BASE_URL = 'http://localhost:3001/api';
const WS_URL = 'ws://localhost:3001/ws';

/**
 * Custom hook for WebSocket connection
 */
function useWebSocket() {
  const [ws, setWs] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const websocket = new WebSocket(WS_URL);

    websocket.onopen = () => {
      console.log('✅ WebSocket connected');
      setConnected(true);
    };

    websocket.onclose = () => {
      console.log('🔌 WebSocket disconnected');
      setConnected(false);
    };

    websocket.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    setWs(websocket);

    return () => {
      websocket.close();
    };
  }, []);

  const subscribe = useCallback((marketId, callback) => {
    if (ws && connected) {
      const subId = `sub_${marketId}_${Date.now()}`;
      ws.send(JSON.stringify({ type: 'subscribe', marketId, subscriptionId: subId }));
      
      const messageHandler = (event) => {
        const data = JSON.parse(event.data);
        if (data.marketId === marketId || data.subscriptionId === subId) {
          callback(data);
        }
      };

      ws.addEventListener('message', messageHandler);

      return () => {
        ws.removeEventListener('message', messageHandler);
        ws.send(JSON.stringify({ type: 'unsubscribe', subscriptionId: subId }));
      };
    }
    return () => {};
  }, [ws, connected]);

  return { ws, connected, subscribe };
}

/**
 * Market Card Component
 */
function MarketCard({ market, onClick }) {
  const outcomes = market.outcomes || [];

  return (
    <div className="market-card" onClick={() => onClick(market)}>
      <div className="market-card-header">
        <h3 className="market-title">{market.question || market.title || 'Untitled Market'}</h3>
        <span className="market-volume">
          Vol: ${market.volume ? Number(market.volume).toLocaleString() : '0'}
        </span>
      </div>
      
      <div className="market-outcomes">
        {outcomes.slice(0, 4).map((outcome, index) => (
          <div key={outcome.id || index} className="outcome-item">
            <div className="outcome-name">{outcome.name || outcome.label || `Outcome ${index + 1}`}</div>
            <div className="outcome-price">
              ${(outcome.price || outcome.lastPrice || 0).toFixed(2)}
            </div>
            <div className="outcome-probability">
              {((outcome.price || outcome.lastPrice || 0) * 100).toFixed(1)}% prob.
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Market Detail Component with Real-time Updates
 */
function MarketDetail({ market, onBack, wsSubscribe }) {
  const [marketData, setMarketData] = useState(market);
  const [lastUpdate, setLastUpdate] = useState(new Date());

  useEffect(() => {
    // Subscribe to real-time updates
    const unsubscribe = wsSubscribe(market.condition_id || market.id, (data) => {
      if (data.type === 'market_update' && data.data) {
        setMarketData(data.data);
        setLastUpdate(new Date(data.timestamp));
      }
    });

    return () => unsubscribe();
  }, [market.condition_id, market.id, wsSubscribe]);

  const orderBook = marketData.orderBook || { bids: [], asks: [] };

  return (
    <div className="market-detail">
      <button className="back-button" onClick={onBack}>
        ← Back to Markets
      </button>

      <div className="detail-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
          <h2 className="detail-title">{marketData.question || marketData.title}</h2>
          <span className="live-indicator">
            <span className="live-dot"></span>
            LIVE
          </span>
        </div>
        
        <div className="detail-meta">
          <span>Volume: ${marketData.volume ? Number(marketData.volume).toLocaleString() : '0'}</span>
          <span>Open Interest: ${marketData.openInterest ? Number(marketData.openInterest).toLocaleString() : '0'}</span>
          <span>Last Updated: {lastUpdate.toLocaleTimeString()}</span>
        </div>
      </div>

      <div className="order-book">
        <h3>Order Book</h3>
        <div className="order-book-grid">
          <div className="order-side bids">
            <h4>Bids (Buy)</h4>
            {(orderBook.bids || []).slice(0, 10).map((bid, index) => (
              <div key={index} className="order-row">
                <span className="order-price" style={{ color: '#27ae60' }}>
                  ${(bid.price || 0).toFixed(2)}
                </span>
                <span className="order-size">{bid.size || bid.amount || 0} shares</span>
              </div>
            ))}
            {(orderBook.bids || []).length === 0 && (
              <div style={{ color: '#999', fontStyle: 'italic' }}>No bids</div>
            )}
          </div>

          <div className="order-side asks">
            <h4>Asks (Sell)</h4>
            {(orderBook.asks || []).slice(0, 10).map((ask, index) => (
              <div key={index} className="order-row">
                <span className="order-price" style={{ color: '#e74c3c' }}>
                  ${(ask.price || 0).toFixed(2)}
                </span>
                <span className="order-size">{ask.size || ask.amount || 0} shares</span>
              </div>
            ))}
            {(orderBook.asks || []).length === 0 && (
              <div style={{ color: '#999', fontStyle: 'italic' }}>No asks</div>
            )}
          </div>
        </div>
      </div>

      {marketData.outcomes && marketData.outcomes.length > 0 && (
        <div className="order-book" style={{ marginTop: '30px' }}>
          <h3>Outcomes</h3>
          <div className="market-outcomes">
            {marketData.outcomes.map((outcome, index) => (
              <div key={outcome.id || index} className="outcome-item">
                <div className="outcome-name">{outcome.name || outcome.label || `Outcome ${index + 1}`}</div>
                <div className="outcome-price">
                  ${(outcome.price || outcome.lastPrice || 0).toFixed(2)}
                </div>
                <div className="outcome-probability">
                  {((outcome.price || outcome.lastPrice || 0) * 100).toFixed(1)}% prob.
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Main App Component
 */
function App() {
  const [markets, setMarkets] = useState([]);
  const [selectedMarket, setSelectedMarket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(0);
  const [pagination, setPagination] = useState({ page: 0, limit: 20, total: 0, hasMore: false });
  
  const { subscribe } = useWebSocket();

  const fetchMarkets = useCallback(async (pageNum = 0) => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`${API_BASE_URL}/markets?page=${pageNum}&limit=20`);
      const result = await response.json();
      
      if (result.success) {
        setMarkets(result.data);
        setPagination(result.pagination);
        setPage(pageNum);
      } else {
        setError(result.error || 'Failed to fetch markets');
      }
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMarkets(0);
  }, [fetchMarkets]);

  const handleMarketClick = async (market) => {
    // Fetch full details when a market is selected
    try {
      const response = await fetch(`${API_BASE_URL}/markets/${market.condition_id || market.id}`);
      const result = await response.json();
      
      if (result.success) {
        setSelectedMarket(result.data);
      } else {
        setSelectedMarket(market);
      }
    } catch (err) {
      setSelectedMarket(market);
    }
  };

  const handleBack = () => {
    setSelectedMarket(null);
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 0 && newPage <= Math.ceil(pagination.total / pagination.limit)) {
      fetchMarkets(newPage);
    }
  };

  if (loading && markets.length === 0) {
    return (
      <div className="app-container">
        <div className="header">
          <h1>🎯 Polymarket Markets</h1>
          <p>Real-time prediction market data</p>
        </div>
        <div className="loading">
          <p>Loading markets...</p>
        </div>
      </div>
    );
  }

  if (error && markets.length === 0) {
    return (
      <div className="app-container">
        <div className="header">
          <h1>🎯 Polymarket Markets</h1>
          <p>Real-time prediction market data</p>
        </div>
        <div className="error">
          <p>Error: {error}</p>
          <button 
            onClick={() => fetchMarkets(0)}
            style={{ marginTop: '20px', padding: '10px 20px', background: '#667eea', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <div className="header">
        <h1>🎯 Polymarket Markets</h1>
        <p>Real-time prediction market data • Page {pagination.page + 1}</p>
      </div>

      {selectedMarket ? (
        <MarketDetail 
          market={selectedMarket} 
          onBack={handleBack}
          wsSubscribe={subscribe}
        />
      ) : (
        <>
          <div className="markets-list">
            {markets.map((market) => (
              <MarketCard 
                key={market.condition_id || market.id} 
                market={market}
                onClick={handleMarketClick}
              />
            ))}
          </div>

          {markets.length === 0 && (
            <div className="no-markets">
              <p>No markets found</p>
            </div>
          )}

          <div className="pagination">
            <button 
              onClick={() => handlePageChange(page - 1)}
              disabled={page === 0}
            >
              ← Previous
            </button>
            <span>
              Page {page + 1} of {Math.ceil(pagination.total / pagination.limit) || 1}
            </span>
            <button 
              onClick={() => handlePageChange(page + 1)}
              disabled={!pagination.hasMore}
            >
              Next →
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default App;
