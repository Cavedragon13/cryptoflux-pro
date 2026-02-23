/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — app.js
   Main orchestrator: init, theme, tabs, currency, polling
═══════════════════════════════════════════════════════════ */

const CfpApp = (() => {

  let displayCurrency = 'usd';
  let exchangeRates   = { usd: 1, eur: 0.92, gbp: 0.79, jpy: 149.5, aud: 1.53 };
  let lastCoins       = [];

  // ─── Theme ───
  function initTheme() {
    const html = document.documentElement;
    const btn  = document.getElementById('theme-toggle');
    const saved = localStorage.getItem('cfp-theme');

    if (saved === 'light') {
      html.classList.add('light-mode');
      if (btn) btn.textContent = '🌙';
    } else {
      // Default: dark mode
      if (btn) btn.textContent = '☀️';
      if (!saved) localStorage.setItem('cfp-theme', 'dark');
    }

    btn?.addEventListener('click', () => {
      const isLight = html.classList.toggle('light-mode');
      btn.textContent = isLight ? '🌙' : '☀️';
      localStorage.setItem('cfp-theme', isLight ? 'light' : 'dark');
    });
  }

  // ─── Tab Routing ───
  function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Tab links inside widget bodies
    document.querySelectorAll('.tab-link').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        switchTab(link.dataset.tab);
      });
    });
  }

  function switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tabId);
      b.setAttribute('aria-selected', b.dataset.tab === tabId ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      const isActive = p.id === 'tab-' + tabId;
      p.classList.toggle('active', isActive);
      p.hidden = !isActive;
    });
  }

  // ─── Currency Switcher ───
  function initCurrencySwitcher() {
    const sel = document.getElementById('currency-switcher');
    if (!sel) return;

    const saved = localStorage.getItem('cfp-currency');
    if (saved && sel.querySelector(`option[value="${saved}"]`)) {
      sel.value = saved;
      displayCurrency = saved;
    }

    sel.addEventListener('change', () => {
      displayCurrency = sel.value;
      localStorage.setItem('cfp-currency', displayCurrency);
      applyCurrencyUpdate();
    });
  }

  function applyCurrencyUpdate() {
    if (lastCoins.length) {
      CfpTicker.update(lastCoins, displayCurrency, exchangeRates);
      CfpCharts.updateCurrency(displayCurrency, exchangeRates);
      CfpPortfolio.setCurrency(displayCurrency, exchangeRates);
    }
  }

  // ─── Market Indices (static closing data) ───
  const MARKET_INDICES = [
    { name: 'S&P 500',  ticker: 'SPX',  value: 5648.40,  change: +0.53 },
    { name: 'Dow Jones',ticker: 'DJI',  value: 41985.35, change: +0.38 },
    { name: 'NASDAQ',   ticker: 'COMP', value: 18013.98, change: +0.61 },
    { name: 'FTSE 100', ticker: 'FTSE', value: 8317.80,  change: -0.12 },
    { name: 'Nikkei',   ticker: 'N225', value: 38026.17, change: +0.29 },
    { name: 'DAX',      ticker: 'DAX',  value: 18720.44, change: +0.41 },
  ];

  function renderMarkets() {
    const grid = document.getElementById('markets-grid');
    const sidebar = document.getElementById('sidebar-market-indices');

    const tiles = MARKET_INDICES.map(m => {
      const cls  = m.change >= 0 ? 'positive' : 'negative';
      const sign = m.change >= 0 ? '+' : '';
      return `<div class="market-tile">
        <div class="market-tile-name">${m.name} <span style="opacity:0.5;font-size:0.65rem">${m.ticker}</span></div>
        <div class="market-tile-value ${cls}">${m.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
        <div class="market-tile-change ${cls}">${sign}${m.change.toFixed(2)}%</div>
      </div>`;
    }).join('');

    if (grid) grid.innerHTML = tiles;

    if (sidebar) {
      sidebar.innerHTML = MARKET_INDICES.map(m => {
        const cls  = m.change >= 0 ? 'positive' : 'negative';
        const sign = m.change >= 0 ? '+' : '';
        return `<div class="index-row">
          <span class="index-name">${m.name}</span>
          <div style="text-align:right">
            <div class="index-value">${m.value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</div>
            <div class="index-change ${cls}">${sign}${m.change.toFixed(2)}%</div>
          </div>
        </div>`;
      }).join('');
    }
  }

  // ─── Market Overview Bar ───
  function renderGlobalStats(stats) {
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    set('stat-mcap',    CfpApi.formatLargeNum(stats.marketCap));
    set('stat-volume',  CfpApi.formatLargeNum(stats.volume24h));
    set('stat-btc-dom', stats.btcDominance?.toFixed(1) + '%');
    set('stat-coins',   stats.activeCoins?.toLocaleString() ?? '--');

    const trend = stats.marketCapChange24h;
    const trendEl = document.getElementById('stat-trend');
    if (trendEl && trend != null) {
      const sign = trend >= 0 ? '+' : '';
      const cls  = trend >= 0 ? 'positive' : 'negative';
      trendEl.className = 'stat-value ' + cls;
      trendEl.textContent = sign + trend.toFixed(2) + '%';
    }
  }

  // ─── Last Updated ───
  function updateTimestamp() {
    const el = document.getElementById('last-updated-text');
    if (!el) return;
    const now = new Date();
    el.textContent = 'Updated ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  // ─── Main data refresh cycle ───
  async function refresh() {
    try {
      // Fetch prices (cached for 5min)
      const coins = await CfpApi.fetchTop20(displayCurrency);
      lastCoins = coins;

      CfpTicker.update(coins, displayCurrency, exchangeRates);
      CfpCharts.renderCoinGrid(coins, displayCurrency, exchangeRates);
      CfpPortfolio.updatePrices(coins, displayCurrency, exchangeRates);
      CfpAlerts.updatePrices(coins);

      // Load initial chart if not loaded yet
      CfpCharts.loadMainChart();

      updateTimestamp();
    } catch (err) {
      console.error('[App] refresh failed:', err);
    }
  }

  async function refreshGlobal() {
    try {
      const stats = await CfpApi.fetchGlobal();
      renderGlobalStats(stats);
    } catch (err) {
      console.warn('[App] global stats failed:', err);
    }
  }

  async function refreshRates() {
    try {
      const rates = await CfpApi.fetchRates();
      exchangeRates = rates;
      applyCurrencyUpdate();
    } catch (err) {
      console.warn('[App] rates failed, using defaults:', err);
    }
  }

  // ─── Init ───
  async function init() {
    initTheme();
    initTabs();
    initCurrencySwitcher();
    renderMarkets();

    // Init modules
    CfpCharts.init();
    CfpPortfolio.init();
    CfpAlerts.init();
    CfpNews.init();

    // Connect tab links in sidebar widgets after render
    document.querySelectorAll('.tab-link').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        switchTab(link.dataset.tab);
      });
    });

    // Fetch rates first so currency conversion is ready
    await refreshRates();

    // First data load
    await refresh();
    await refreshGlobal();

    // Polling intervals
    setInterval(refresh,       5  * 60 * 1000);   // prices: every 5 min
    setInterval(refreshGlobal, 30 * 60 * 1000);   // global: every 30 min
    setInterval(refreshRates,  60 * 60 * 1000);   // rates:  every 1 hour
  }

  return { init, switchTab };

})();

window.CfpApp = CfpApp;

// Boot
document.addEventListener('DOMContentLoaded', () => CfpApp.init());
