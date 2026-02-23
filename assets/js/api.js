/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — api.js
   Cache engine + 3-tier API fallback (CoinGecko → CoinCap → Binance)
═══════════════════════════════════════════════════════════ */

const CfpApi = (() => {

  // ─── Cache ───
  const CACHE = new Map();
  const TTL = {
    prices:  5  * 60 * 1000,   // 5 min
    charts:  15 * 60 * 1000,   // 15 min
    global:  30 * 60 * 1000,   // 30 min
    news:    15 * 60 * 1000,   // 15 min
  };

  // Coin ID mappings between APIs
  const COINGECKO_IDS = [
    'bitcoin','ethereum','tether','binancecoin','solana',
    'ripple','usd-coin','cardano','dogecoin','tron',
    'avalanche-2','chainlink','polkadot','wrapped-bitcoin','bitcoin-cash',
    'near','litecoin','uniswap','dai','internet-computer'
  ];

  const COINCAP_IDS = {
    'bitcoin':'bitcoin','ethereum':'ethereum','tether':'tether',
    'binancecoin':'binance-coin','solana':'solana',
    'ripple':'xrp','usd-coin':'usd-coin','cardano':'cardano',
    'dogecoin':'dogecoin','tron':'tron'
  };

  const BINANCE_SYMBOLS = [
    'BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT',
    'ADAUSDT','DOGEUSDT','TRXUSDT','AVAXUSDT','LINKUSDT'
  ];

  // ─── Status badge updater ───
  function setApiStatus(state, source = '') {
    const badge = document.getElementById('api-status-badge');
    if (!badge) return;
    badge.className = 'api-badge api-' + state;
    const labels = {
      ok:         '● Live',
      limited:    '● ' + source,
      stale:      '● Cached',
      connecting: '● Connecting',
      error:      '● Offline',
    };
    badge.textContent = labels[state] || '● ' + state;
  }

  // ─── Core fetch with timeout ───
  async function timedFetch(url, ms = 8000) {
    const ctrl = new AbortController();
    const id = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(id);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      clearTimeout(id);
      throw e;
    }
  }

  // ─── Generic cached fallback fetcher ───
  async function fetchWithFallback(cacheKey, ttl, fetchers) {
    const cached = CACHE.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < ttl) {
      return cached.data;
    }

    let lastErr = null;
    for (const [name, fn] of fetchers) {
      try {
        const data = await fn();
        CACHE.set(cacheKey, { ts: Date.now(), data, source: name });
        setApiStatus('ok', name);
        return data;
      } catch (err) {
        console.warn(`[API] ${name} failed:`, err.message);
        lastErr = err;
        setApiStatus('limited', name);
      }
    }

    // All failed — serve stale cache if available
    if (cached) {
      setApiStatus('stale');
      return cached.data;
    }

    setApiStatus('error');
    throw lastErr;
  }

  // ══════════════════════════════════════
  // CoinGecko — Primary
  // ══════════════════════════════════════
  async function cgFetchMarkets(currency = 'usd') {
    const res = await timedFetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=${currency}` +
      `&order=market_cap_desc&per_page=20&page=1&sparkline=true` +
      `&price_change_percentage=24h`
    );
    const data = await res.json();
    // Normalize to internal format
    return data.map(c => ({
      id:          c.id,
      symbol:      c.symbol.toUpperCase(),
      name:        c.name,
      image:       c.image,
      price:       c.current_price,
      change24h:   c.price_change_percentage_24h ?? 0,
      marketCap:   c.market_cap,
      volume24h:   c.total_volume,
      rank:        c.market_cap_rank,
      sparkline:   c.sparkline_in_7d?.price ?? [],
    }));
  }

  async function cgFetchGlobal() {
    const res = await timedFetch('https://api.coingecko.com/api/v3/global');
    const d = (await res.json()).data;
    return {
      marketCap:   d.total_market_cap.usd,
      volume24h:   d.total_volume.usd,
      btcDominance: d.market_cap_percentage.btc,
      activeCoins: d.active_cryptocurrencies,
      marketCapChange24h: d.market_cap_change_percentage_24h_usd,
    };
  }

  async function cgFetchChart(coinId, days, currency = 'usd') {
    const interval = days <= 1 ? 'hourly' : days <= 90 ? 'daily' : 'daily';
    const res = await timedFetch(
      `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart` +
      `?vs_currency=${currency}&days=${days}&interval=${interval}`
    );
    const raw = await res.json();
    return {
      prices: raw.prices,   // [[timestamp_ms, price], ...]
      source: 'CoinGecko',
    };
  }

  async function cgFetchRates(currency) {
    // Derive exchange rates by fetching BTC price in multiple currencies
    const res = await timedFetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=bitcoin` +
      `&vs_currencies=usd,eur,gbp,jpy,aud`
    );
    const data = await res.json();
    const btcPrices = data.bitcoin;
    // Rate relative to USD
    const usdRate = btcPrices.usd;
    return {
      usd: 1,
      eur: btcPrices.eur / usdRate,
      gbp: btcPrices.gbp / usdRate,
      jpy: btcPrices.jpy / usdRate,
      aud: btcPrices.aud / usdRate,
    };
  }

  // ══════════════════════════════════════
  // CoinCap — Fallback 1
  // ══════════════════════════════════════
  async function ccFetchMarkets() {
    const res = await timedFetch('https://api.coincap.io/v2/assets?limit=20');
    const { data } = await res.json();
    return data.map((c, i) => ({
      id:        c.id,
      symbol:    c.symbol,
      name:      c.name,
      image:     `https://assets.coincap.io/assets/icons/${c.symbol.toLowerCase()}@2x.png`,
      price:     parseFloat(c.priceUsd) || 0,
      change24h: parseFloat(c.changePercent24Hr) || 0,
      marketCap: parseFloat(c.marketCapUsd) || 0,
      volume24h: parseFloat(c.volumeUsd24Hr) || 0,
      rank:      parseInt(c.rank) || (i + 1),
      sparkline: [],
    }));
  }

  async function ccFetchChart(coincapId, days) {
    const end   = Date.now();
    const start = end - days * 24 * 60 * 60 * 1000;
    const interval = days <= 1 ? 'h1' : days <= 7 ? 'h6' : days <= 90 ? 'd1' : 'd1';
    const res = await timedFetch(
      `https://api.coincap.io/v2/assets/${coincapId}/history` +
      `?interval=${interval}&start=${start}&end=${end}`
    );
    const { data } = await res.json();
    return {
      prices: data.map(p => [parseInt(p.time), parseFloat(p.priceUsd)]),
      source: 'CoinCap',
    };
  }

  // ══════════════════════════════════════
  // Binance — Fallback 2 (prices only)
  // ══════════════════════════════════════
  async function bnFetchPrices() {
    const symbolsParam = encodeURIComponent(JSON.stringify(BINANCE_SYMBOLS));
    const res = await timedFetch(
      `https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`
    );
    const data = await res.json();

    // Binance doesn't give rank or market cap — fake rank from order
    return data.map((t, i) => {
      const symbol = t.symbol.replace('USDT', '');
      return {
        id:        symbol.toLowerCase(),
        symbol:    symbol,
        name:      symbol,
        image:     `https://assets.coincap.io/assets/icons/${symbol.toLowerCase()}@2x.png`,
        price:     parseFloat(t.lastPrice) || 0,
        change24h: parseFloat(t.priceChangePercent) || 0,
        marketCap: 0,
        volume24h: parseFloat(t.quoteVolume) || 0,
        rank:      i + 1,
        sparkline: [],
      };
    });
  }

  // ══════════════════════════════════════
  // Public API
  // ══════════════════════════════════════
  async function fetchTop20(currency = 'usd') {
    return fetchWithFallback(`markets:${currency}`, TTL.prices, [
      ['CoinGecko', () => cgFetchMarkets(currency)],
      ['CoinCap',   () => ccFetchMarkets()],
      ['Binance',   () => bnFetchPrices()],
    ]);
  }

  async function fetchGlobal() {
    return fetchWithFallback('global', TTL.global, [
      ['CoinGecko', () => cgFetchGlobal()],
    ]);
  }

  async function fetchChart(coinId, days, currency = 'usd') {
    const ccId = COINCAP_IDS[coinId] || coinId;
    return fetchWithFallback(`chart:${coinId}:${days}:${currency}`, TTL.charts, [
      ['CoinGecko', () => cgFetchChart(coinId, days, currency)],
      ['CoinCap',   () => ccFetchChart(ccId, days)],
    ]);
  }

  async function fetchRates() {
    return fetchWithFallback('rates', TTL.prices, [
      ['CoinGecko', () => cgFetchRates()],
      // Fallback: hardcoded ECB approximate rates (updated periodically)
      ['Static', () => Promise.resolve({
        usd: 1, eur: 0.92, gbp: 0.79, jpy: 149.5, aud: 1.53
      })],
    ]);
  }

  function getCached(key) {
    return CACHE.get(key)?.data ?? null;
  }

  function getCacheAge(key) {
    const entry = CACHE.get(key);
    if (!entry) return null;
    return Math.floor((Date.now() - entry.ts) / 1000);
  }

  // Format currency helpers
  const CURRENCY_SYMBOLS = { usd: '$', eur: '€', gbp: '£', jpy: '¥', aud: 'A$' };
  const CURRENCY_LOCALES = { usd: 'en-US', eur: 'de-DE', gbp: 'en-GB', jpy: 'ja-JP', aud: 'en-AU' };

  function formatPrice(usdPrice, currency = 'usd', rates = { usd:1,eur:0.92,gbp:0.79,jpy:149.5,aud:1.53 }) {
    const rate = rates[currency] ?? 1;
    const converted = usdPrice * rate;
    const sym = CURRENCY_SYMBOLS[currency] ?? '$';
    if (currency === 'jpy') {
      return sym + Math.round(converted).toLocaleString();
    }
    if (converted >= 1000) {
      return sym + converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (converted >= 1) {
      return sym + converted.toFixed(2);
    }
    return sym + converted.toFixed(6);
  }

  function formatLargeNum(n) {
    if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9)  return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6)  return '$' + (n / 1e6).toFixed(2) + 'M';
    return '$' + n.toFixed(0);
  }

  // Expose
  return {
    fetchTop20,
    fetchGlobal,
    fetchChart,
    fetchRates,
    getCached,
    getCacheAge,
    formatPrice,
    formatLargeNum,
    COINGECKO_IDS,
    CURRENCY_SYMBOLS,
    setApiStatus,
  };

})();

window.CfpApi = CfpApi;
