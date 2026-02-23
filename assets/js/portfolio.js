/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — portfolio.js
   Holdings CRUD, P&L calculation, localStorage persistence
═══════════════════════════════════════════════════════════ */

const CfpPortfolio = (() => {

  const STORAGE_KEY = 'cfp_portfolio';
  let currentPrices = {};   // coinId → USD price
  let currentRates  = { usd: 1, eur: 0.92, gbp: 0.79, jpy: 149.5, aud: 1.53 };
  let displayCurrency = 'usd';
  let knownCoins = [];      // [{id, symbol, name, image}]

  // ─── Storage ───
  function loadPortfolio() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const { holdings } = JSON.parse(raw);
      return Array.isArray(holdings) ? holdings : [];
    } catch {
      return [];
    }
  }

  function savePortfolio(holdings) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 1,
      holdings,
      updatedAt: Date.now(),
    }));
  }

  // ─── P&L ───
  function calcHolding(holding) {
    const usdPrice   = currentPrices[holding.coinId] ?? holding.buyPrice;
    const rate       = currentRates[displayCurrency] ?? 1;
    const costUsd    = holding.amount * holding.buyPrice;
    const valueUsd   = holding.amount * usdPrice;
    const plUsd      = valueUsd - costUsd;
    const plPct      = costUsd > 0 ? (plUsd / costUsd) * 100 : 0;
    return {
      costBasis:  costUsd * rate,
      currentVal: valueUsd * rate,
      pl:         plUsd * rate,
      plPct,
      currentPriceConverted: usdPrice * rate,
    };
  }

  // ─── Render ───
  function render() {
    const holdings = loadPortfolio();
    const empty    = document.getElementById('portfolio-empty');
    const tableWrap= document.getElementById('portfolio-table-wrap');
    const tbody    = document.getElementById('portfolio-tbody');
    const totalVal = document.getElementById('portfolio-total-value');
    const totalPl  = document.getElementById('portfolio-total-pl');
    const coinSel  = document.getElementById('holding-coin');
    const alertSel = document.getElementById('alert-coin');

    // Populate coin selectors if we have known coins
    if (knownCoins.length) {
      [coinSel, alertSel].forEach(sel => {
        if (!sel) return;
        const currentVal = sel.value;
        sel.innerHTML = '<option value="">Select a coin…</option>' +
          knownCoins.slice(0, 20).map(c =>
            `<option value="${c.id}" ${c.id === currentVal ? 'selected' : ''}>${c.name} (${c.symbol})</option>`
          ).join('');
      });
    }

    if (!holdings.length) {
      if (empty) empty.hidden = false;
      if (tableWrap) tableWrap.hidden = true;
      if (totalVal) totalVal.textContent = CfpApi.formatPrice(0, displayCurrency, currentRates);
      if (totalPl)  { totalPl.textContent = 'P&L: $0.00 (0.00%)'; totalPl.className = 'portfolio-total-pl neutral'; }
      updateSidebarPortfolio([], 0, 0);
      return;
    }

    if (empty) empty.hidden = true;
    if (tableWrap) tableWrap.hidden = false;

    let totalValueSum = 0;
    let totalCostSum  = 0;
    const curSym = CfpApi.CURRENCY_SYMBOLS[displayCurrency] ?? '$';

    tbody.innerHTML = holdings.map(h => {
      const calc = calcHolding(h);
      totalValueSum += calc.currentVal;
      totalCostSum  += calc.costBasis;

      const plCls  = calc.pl >= 0 ? 'positive' : 'negative';
      const plSign = calc.pl >= 0 ? '+' : '';
      const coin   = knownCoins.find(c => c.id === h.coinId) || { image: 'assets/img/favicon.svg', symbol: h.coinSymbol || h.coinId };
      const imgSrc = coin.image || 'assets/img/favicon.svg';

      return `<tr>
        <td>
          <div class="holding-coin-cell">
            <img class="holding-icon" src="${imgSrc}" alt="${coin.symbol}" onerror="this.src='assets/img/favicon.svg'">
            <strong>${coin.symbol || h.coinId.toUpperCase()}</strong>
          </div>
        </td>
        <td>${h.amount.toLocaleString('en-US', { maximumFractionDigits: 8 })}</td>
        <td>${curSym}${h.buyPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td>${CfpApi.formatPrice(currentPrices[h.coinId] ?? h.buyPrice, displayCurrency, currentRates)}</td>
        <td>${curSym}${calc.currentVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="${plCls}">${plSign}${curSym}${Math.abs(calc.pl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="${plCls}">${plSign}${calc.plPct.toFixed(2)}%</td>
        <td><button class="delete-holding-btn" data-id="${h.id}" title="Remove holding">✕</button></td>
      </tr>`;
    }).join('');

    // Wire delete buttons
    tbody.querySelectorAll('.delete-holding-btn').forEach(btn => {
      btn.addEventListener('click', () => removeHolding(btn.dataset.id));
    });

    // Totals
    const totalPl_val = totalValueSum - totalCostSum;
    const totalPl_pct = totalCostSum > 0 ? (totalPl_val / totalCostSum) * 100 : 0;
    const plSign = totalPl_val >= 0 ? '+' : '';
    const plCls  = totalPl_val >= 0 ? 'positive' : 'negative';

    if (totalVal) totalVal.textContent = `${curSym}${totalValueSum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (totalPl)  {
      totalPl.textContent = `P&L: ${plSign}${curSym}${Math.abs(totalPl_val).toFixed(2)} (${plSign}${totalPl_pct.toFixed(2)}%)`;
      totalPl.className = 'portfolio-total-pl ' + plCls;
    }

    updateSidebarPortfolio(holdings, totalValueSum, totalPl_val);
  }

  function updateSidebarPortfolio(holdings, totalVal, totalPl) {
    const sidebar = document.getElementById('sidebar-portfolio-summary');
    if (!sidebar) return;
    const curSym = CfpApi.CURRENCY_SYMBOLS[displayCurrency] ?? '$';

    if (!holdings.length) {
      sidebar.innerHTML = `<p class="widget-empty">No holdings yet — <a href="#" class="tab-link" data-tab="portfolio">add one</a></p>`;
      // Re-wire tab link
      sidebar.querySelector('.tab-link')?.addEventListener('click', e => {
        e.preventDefault();
        window.CfpApp?.switchTab('portfolio');
      });
      return;
    }

    const plCls  = totalPl >= 0 ? 'positive' : 'negative';
    const plSign = totalPl >= 0 ? '+' : '';

    const rows = holdings.slice(0, 5).map(h => {
      const calc = calcHolding(h);
      const pCls = calc.pl >= 0 ? 'positive' : 'negative';
      const pSign = calc.pl >= 0 ? '+' : '';
      return `<div class="sidebar-holding-row">
        <span class="sidebar-holding-coin">${h.coinSymbol || h.coinId.toUpperCase()}</span>
        <span class="sidebar-holding-pl ${pCls}">${pSign}${calc.plPct.toFixed(1)}%</span>
      </div>`;
    }).join('');

    sidebar.innerHTML = `
      <div style="margin-bottom:0.5rem">
        <div style="font-size:1rem;font-weight:700;font-family:monospace">${curSym}${totalVal.toFixed(2)}</div>
        <div class="${plCls}" style="font-size:0.78rem;font-weight:600">${plSign}${curSym}${Math.abs(totalPl).toFixed(2)}</div>
      </div>
      ${rows}
    `;
  }

  // ─── CRUD ───
  function addHolding(coinId, amount, buyPrice, buyDate) {
    const coin = knownCoins.find(c => c.id === coinId) || {};
    const holding = {
      id:         'h_' + Date.now(),
      coinId,
      coinSymbol: (coin.symbol || coinId).toUpperCase(),
      coinName:   coin.name || coinId,
      amount:     parseFloat(amount),
      buyPrice:   parseFloat(buyPrice),
      buyDate:    buyDate || '',
    };
    const holdings = loadPortfolio();
    holdings.push(holding);
    savePortfolio(holdings);
    render();
  }

  function removeHolding(id) {
    const holdings = loadPortfolio().filter(h => h.id !== id);
    savePortfolio(holdings);
    render();
  }

  // ─── Form wiring ───
  function initForm() {
    const addBtn    = document.getElementById('add-holding-btn');
    const form      = document.getElementById('portfolio-form');
    const saveBtn   = document.getElementById('save-holding-btn');
    const cancelBtn = document.getElementById('cancel-holding-btn');
    const errEl     = document.getElementById('holding-error');

    if (!addBtn || !form) return;

    addBtn.addEventListener('click', () => {
      form.hidden = !form.hidden;
    });

    cancelBtn?.addEventListener('click', () => {
      form.hidden = true;
      if (errEl) errEl.hidden = true;
    });

    saveBtn?.addEventListener('click', () => {
      const coinId   = document.getElementById('holding-coin').value;
      const amount   = parseFloat(document.getElementById('holding-amount').value);
      const buyPrice = parseFloat(document.getElementById('holding-buy-price').value);
      const buyDate  = document.getElementById('holding-date').value;

      if (!coinId) { showErr(errEl, 'Please select a coin.'); return; }
      if (!amount || amount <= 0) { showErr(errEl, 'Amount must be greater than 0.'); return; }
      if (!buyPrice || buyPrice <= 0) { showErr(errEl, 'Buy price must be greater than 0.'); return; }

      addHolding(coinId, amount, buyPrice, buyDate);
      form.hidden = true;
      if (errEl) errEl.hidden = true;

      // Reset form
      document.getElementById('holding-coin').value = '';
      document.getElementById('holding-amount').value = '';
      document.getElementById('holding-buy-price').value = '';
      document.getElementById('holding-date').value = '';
    });
  }

  function showErr(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }

  // ─── Public API ───
  function updatePrices(coins, cur, r) {
    currentPrices = {};
    coins.forEach(c => { currentPrices[c.id] = c.price; });
    currentRates = r;
    displayCurrency = cur;
    knownCoins = coins.map(c => ({ id: c.id, symbol: c.symbol, name: c.name, image: c.image }));
    render();
  }

  function setCurrency(cur, r) {
    displayCurrency = cur;
    currentRates = r;
    render();
  }

  function init() {
    initForm();
    render();
  }

  return { init, updatePrices, setCurrency };

})();

window.CfpPortfolio = CfpPortfolio;
