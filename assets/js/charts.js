/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — charts.js
   Coin grid with sparklines + interactive main price chart
═══════════════════════════════════════════════════════════ */

const CfpCharts = (() => {

  let mainChart = null;
  let activeCoinId = 'bitcoin';
  let activePeriod = 1;
  let activeType = 'line';
  let currentCoins = [];
  let currency = 'usd';
  let rates = { usd: 1 };

  // Coin-specific chart colors
  const COIN_COLORS = {
    bitcoin:      { line: 'rgba(247,147,26,1)',  fill: 'rgba(247,147,26,0.15)' },
    ethereum:     { line: 'rgba(63,136,191,1)',   fill: 'rgba(63,136,191,0.15)' },
    solana:       { line: 'rgba(148,100,255,1)',  fill: 'rgba(148,100,255,0.15)' },
    ripple:       { line: 'rgba(0,170,228,1)',    fill: 'rgba(0,170,228,0.15)' },
    cardano:      { line: 'rgba(0,153,255,1)',    fill: 'rgba(0,153,255,0.15)' },
    binancecoin:  { line: 'rgba(243,186,47,1)',   fill: 'rgba(243,186,47,0.15)' },
    dogecoin:     { line: 'rgba(192,162,72,1)',   fill: 'rgba(192,162,72,0.15)' },
  };
  const DEFAULT_COLOR = { line: 'rgba(0,200,150,1)', fill: 'rgba(0,200,150,0.15)' };

  function getCoinColor(coinId) {
    return COIN_COLORS[coinId] || DEFAULT_COLOR;
  }

  // ─── Sparkline (tiny 7d chart on coin tile) ───
  function buildSparkline(canvas, prices, change24h) {
    if (!canvas || !prices || prices.length < 2) return;
    const ctx = canvas.getContext('2d');
    const isUp = change24h >= 0;
    const color = isUp ? 'rgba(0,230,118,0.8)' : 'rgba(255,77,77,0.8)';

    // Sample sparkline down to ~24 points max
    const step = Math.max(1, Math.floor(prices.length / 24));
    const sampled = prices.filter((_, i) => i % step === 0);

    new Chart(ctx, {
      type: 'line',
      data: {
        labels: sampled.map(() => ''),
        datasets: [{
          data: sampled,
          borderColor: color,
          borderWidth: 1.5,
          fill: false,
          tension: 0.3,
          pointRadius: 0,
        }]
      },
      options: {
        responsive: false,
        animation: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: { display: false },
        },
      }
    });
  }

  // ─── Coin Grid ───
  function renderCoinGrid(coins, cur, r) {
    currentCoins = coins;
    currency = cur;
    rates = r;

    const grid = document.getElementById('coin-grid');
    if (!grid) return;

    grid.innerHTML = '';

    coins.forEach(coin => {
      const change = coin.change24h ?? 0;
      const sign = change >= 0 ? '+' : '';
      const changeCls = change >= 0 ? 'positive' : 'negative';
      const price = CfpApi.formatPrice(coin.price, currency, rates);
      const isActive = coin.id === activeCoinId;

      const tile = document.createElement('div');
      tile.className = 'coin-tile' + (isActive ? ' selected-coin' : '');
      tile.setAttribute('role', 'listitem');
      tile.setAttribute('data-coin-id', coin.id);
      tile.setAttribute('title', `${coin.name} — click to view chart`);

      tile.innerHTML = `
        <div class="coin-tile-header">
          <img class="coin-icon" src="${coin.image}" alt="${coin.symbol}" loading="lazy"
               onerror="this.src='assets/img/favicon.svg'">
          <span class="coin-symbol">${coin.symbol}</span>
          <span class="coin-rank">#${coin.rank}</span>
        </div>
        <div class="coin-price">${price}</div>
        <div class="coin-change ${changeCls}">${sign}${change.toFixed(2)}%</div>
        <div class="coin-sparkline-wrap">
          <canvas class="coin-sparkline" width="135" height="36"></canvas>
        </div>
      `;

      tile.addEventListener('click', () => selectCoin(coin.id));
      grid.appendChild(tile);

      // Draw sparkline
      const canvas = tile.querySelector('.coin-sparkline');
      buildSparkline(canvas, coin.sparkline, change);
    });

    // Update chart coin selector buttons
    updateCoinSelectorButtons(coins);
  }

  function updateCoinSelectorButtons(coins) {
    const selector = document.getElementById('chart-coin-selector');
    if (!selector) return;

    // Only show top 6 in selector
    const topCoins = coins.slice(0, 6);
    selector.innerHTML = topCoins.map(coin => `
      <button class="coin-select-btn ${coin.id === activeCoinId ? 'active' : ''}"
              data-coin-id="${coin.id}">
        ${coin.symbol}
      </button>
    `).join('');

    selector.querySelectorAll('.coin-select-btn').forEach(btn => {
      btn.addEventListener('click', () => selectCoin(btn.dataset.coinId));
    });
  }

  function selectCoin(coinId) {
    activeCoinId = coinId;

    // Update tile selection
    document.querySelectorAll('.coin-tile').forEach(t => {
      t.classList.toggle('selected-coin', t.dataset.coinId === coinId);
    });

    // Update coin selector buttons
    document.querySelectorAll('.coin-select-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.coinId === coinId);
    });

    loadMainChart();
  }

  // ─── Sort coin grid ───
  function sortGrid(by) {
    if (!currentCoins.length) return;

    const sorted = [...currentCoins].sort((a, b) => {
      if (by === 'price')   return b.price - a.price;
      if (by === 'change')  return b.change24h - a.change24h;
      return (a.rank || 999) - (b.rank || 999); // market_cap = default
    });

    renderCoinGrid(sorted, currency, rates);
  }

  // ─── Main Price Chart ───
  async function loadMainChart() {
    const canvas = document.getElementById('main-price-chart');
    if (!canvas) return;

    const loadingEl = document.getElementById('chart-loading');
    if (loadingEl) loadingEl.classList.add('visible');

    try {
      const chartData = await CfpApi.fetchChart(activeCoinId, activePeriod, currency);
      renderMainChart(canvas, chartData.prices, activeCoinId, activePeriod);
    } catch (err) {
      console.error('[Charts] loadMainChart failed:', err);
    } finally {
      if (loadingEl) loadingEl.classList.remove('visible');
    }
  }

  function renderMainChart(canvas, pricePoints, coinId, days) {
    const ctx = canvas.getContext('2d');
    const colors = getCoinColor(coinId);

    // Sample data for performance (max 200 points)
    const maxPoints = 200;
    const step = Math.max(1, Math.floor(pricePoints.length / maxPoints));
    const sampled = pricePoints.filter((_, i) => i % step === 0);

    const labels = sampled.map(([ts]) => {
      const d = new Date(ts);
      if (days <= 1) {
        return d.getHours().toString().padStart(2,'0') + ':00';
      }
      if (days <= 30) {
        return d.toLocaleDateString('en-US', { month:'short', day:'numeric' });
      }
      return d.toLocaleDateString('en-US', { month:'short', year:'2-digit' });
    });

    const values = sampled.map(([, p]) => {
      const r = rates[currency] ?? 1;
      return p * r;
    });

    if (mainChart) {
      mainChart.destroy();
      mainChart = null;
    }

    // Gradient fill for line chart
    let fillColor = colors.fill;
    if (activeType === 'line') {
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.offsetHeight || 280);
      gradient.addColorStop(0,   colors.fill.replace('0.15', '0.4'));
      gradient.addColorStop(1,   colors.fill.replace('0.15', '0'));
      fillColor = gradient;
    }

    const coinName = currentCoins.find(c => c.id === coinId)?.name || coinId;
    const curSym   = CfpApi.CURRENCY_SYMBOLS[currency] ?? '$';

    mainChart = new Chart(ctx, {
      type: activeType,
      data: {
        labels,
        datasets: [{
          label: coinName,
          data: values,
          borderColor: colors.line,
          backgroundColor: fillColor,
          borderWidth: activeType === 'line' ? 2 : 1,
          fill: activeType === 'line',
          tension: 0.3,
          pointRadius: 0,
          pointHoverRadius: 4,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(15,15,20,0.92)',
            titleColor: colors.line,
            bodyColor: '#e8e8f0',
            borderColor: colors.line,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: ctx => `  ${curSym}${ctx.raw.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: currency === 'jpy' ? 0 : 2 })}`,
            }
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: {
              color: '#55556a',
              font: { size: 10 },
              maxTicksLimit: 8,
              maxRotation: 0,
              autoSkip: true,
            }
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: {
              color: '#55556a',
              font: { size: 10 },
              callback: v => curSym + (v >= 1000 ? v.toLocaleString() : v.toFixed(2)),
            }
          }
        }
      }
    });
  }

  // ─── Period / Type button wiring ───
  function initControls() {
    document.querySelectorAll('.period-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activePeriod = parseInt(btn.dataset.period);
        loadMainChart();
      });
    });

    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeType = btn.dataset.type;
        loadMainChart();
      });
    });

    document.querySelectorAll('.sort-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        sortGrid(btn.dataset.sort);
      });
    });
  }

  function updateCurrency(cur, r) {
    currency = cur;
    rates = r;
    if (currentCoins.length) renderCoinGrid(currentCoins, currency, rates);
    if (mainChart) loadMainChart();
  }

  return {
    init: initControls,
    renderCoinGrid,
    loadMainChart,
    updateCurrency,
    sortGrid,
  };

})();

window.CfpCharts = CfpCharts;
