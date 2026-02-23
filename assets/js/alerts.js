/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — alerts.js
   Price alerts with browser Notification API, localStorage
═══════════════════════════════════════════════════════════ */

const CfpAlerts = (() => {

  const STORAGE_KEY = 'cfp_alerts';
  let currentPrices = {};
  let knownCoins = [];

  // ─── Storage ───
  function loadAlerts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const { alerts } = JSON.parse(raw);
      return Array.isArray(alerts) ? alerts : [];
    } catch {
      return [];
    }
  }

  function saveAlerts(alerts) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, alerts, updatedAt: Date.now() }));
  }

  // ─── Notification ───
  function checkNotificationPermission() {
    const banner = document.getElementById('notif-permission-banner');
    if (!banner) return;

    if (!('Notification' in window)) {
      banner.hidden = true;
      return;
    }

    if (Notification.permission === 'default') {
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function fireNotification(alert, currentPrice) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    const dirText = alert.condition === 'above' ? 'risen above' : 'fallen below';
    const body = `${alert.coinSymbol} has ${dirText} $${alert.targetPrice.toLocaleString()}. Current: $${currentPrice.toFixed(2)}`;

    try {
      new Notification('CryptoFlux Pro Alert 🔔', {
        body,
        icon: 'assets/img/favicon.svg',
        tag:  alert.id,
      });
    } catch (e) {
      console.warn('[Alerts] Notification failed:', e);
    }
  }

  // ─── Check alerts against current prices ───
  function checkAlerts(prices) {
    currentPrices = prices;
    const alerts = loadAlerts();
    let dirty = false;

    for (const alert of alerts) {
      if (!alert.active || alert.notified) continue;
      const price = prices[alert.coinId];
      if (price == null) continue;

      const triggered =
        (alert.condition === 'above' && price >= alert.targetPrice) ||
        (alert.condition === 'below' && price <= alert.targetPrice);

      if (triggered) {
        alert.triggeredAt = Date.now();
        alert.notified    = true;
        alert.active      = false;
        dirty = true;
        fireNotification(alert, price);
      }
    }

    if (dirty) saveAlerts(alerts);
    renderAlerts(alerts);
    updateSidebarAlerts(alerts);
  }

  // ─── Render ───
  function renderAlerts(alerts) {
    const list     = document.getElementById('alerts-list');
    const emptyEl  = document.getElementById('alerts-empty');
    if (!list || !emptyEl) return;

    const active = alerts.filter(a => a.active || a.notified);

    if (!active.length) {
      emptyEl.hidden = false;
      list.innerHTML = '';
      return;
    }
    emptyEl.hidden = true;

    list.innerHTML = active.map(alert => {
      const isTriggered = alert.notified;
      const condText = alert.condition === 'above' ? '↑ above' : '↓ below';
      const statusText = isTriggered ? 'Triggered ✓' : 'Active';
      const statusCls  = isTriggered ? 'triggered' : 'active';
      const rowCls     = isTriggered ? 'alert-row triggered' : 'alert-row';

      return `<div class="${rowCls}" data-alert-id="${alert.id}">
        <div>
          <div class="alert-coin-name">${alert.coinSymbol}</div>
          <div class="alert-desc">Price ${condText} <span class="alert-target">$${alert.targetPrice.toLocaleString()}</span></div>
        </div>
        <div style="display:flex;align-items:center;gap:0.75rem">
          <span class="alert-status ${statusCls}">${statusText}</span>
          <button class="delete-alert-btn" data-id="${alert.id}" title="Remove alert">✕</button>
        </div>
      </div>`;
    }).join('');

    list.querySelectorAll('.delete-alert-btn').forEach(btn => {
      btn.addEventListener('click', () => removeAlert(btn.dataset.id));
    });
  }

  function updateSidebarAlerts(alerts) {
    const sidebar = document.getElementById('sidebar-alerts-summary');
    if (!sidebar) return;

    const active = alerts.filter(a => a.active && !a.notified);

    if (!active.length) {
      sidebar.innerHTML = `<p class="widget-empty">No active alerts — <a href="#" class="tab-link" data-tab="alerts">set one</a></p>`;
      sidebar.querySelector('.tab-link')?.addEventListener('click', e => {
        e.preventDefault();
        window.CfpApp?.switchTab('alerts');
      });
      return;
    }

    sidebar.innerHTML = active.slice(0, 5).map(a => {
      const condIcon = a.condition === 'above' ? '↑' : '↓';
      return `<div class="sidebar-alert-row">
        <span class="sidebar-alert-coin">${a.coinSymbol} ${condIcon}</span>
        <span class="sidebar-alert-target">$${a.targetPrice.toLocaleString()}</span>
      </div>`;
    }).join('');
  }

  // ─── CRUD ───
  function addAlert(coinId, condition, targetPrice) {
    const coin = knownCoins.find(c => c.id === coinId) || {};
    const alert = {
      id:          'a_' + Date.now(),
      coinId,
      coinSymbol:  (coin.symbol || coinId).toUpperCase(),
      condition,
      targetPrice: parseFloat(targetPrice),
      createdAt:   Date.now(),
      triggeredAt: null,
      notified:    false,
      active:      true,
    };
    const alerts = loadAlerts();
    alerts.push(alert);
    saveAlerts(alerts);
    checkAlerts(currentPrices);
  }

  function removeAlert(id) {
    const alerts = loadAlerts().filter(a => a.id !== id);
    saveAlerts(alerts);
    renderAlerts(alerts);
    updateSidebarAlerts(alerts);
  }

  // ─── Form wiring ───
  function initForm() {
    const addBtn    = document.getElementById('add-alert-btn');
    const form      = document.getElementById('alert-form');
    const saveBtn   = document.getElementById('save-alert-btn');
    const cancelBtn = document.getElementById('cancel-alert-btn');
    const errEl     = document.getElementById('alert-error');
    const enableBtn = document.getElementById('enable-notif-btn');

    enableBtn?.addEventListener('click', async () => {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        document.getElementById('notif-permission-banner').hidden = true;
      }
    });

    addBtn?.addEventListener('click', () => {
      if (form) form.hidden = !form.hidden;
    });

    cancelBtn?.addEventListener('click', () => {
      if (form) form.hidden = true;
      if (errEl) errEl.hidden = true;
    });

    saveBtn?.addEventListener('click', () => {
      const coinId    = document.getElementById('alert-coin').value;
      const condition = document.getElementById('alert-condition').value;
      const price     = parseFloat(document.getElementById('alert-price').value);

      if (!coinId) { showErr(errEl, 'Please select a coin.'); return; }
      if (!price || price <= 0) { showErr(errEl, 'Target price must be greater than 0.'); return; }

      addAlert(coinId, condition, price);

      if (form) form.hidden = true;
      if (errEl) errEl.hidden = true;

      // Reset form
      document.getElementById('alert-coin').value = '';
      document.getElementById('alert-price').value = '';
    });
  }

  function showErr(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }

  // ─── Public ───
  function init() {
    checkNotificationPermission();
    initForm();
    const alerts = loadAlerts();
    renderAlerts(alerts);
    updateSidebarAlerts(alerts);
  }

  function updatePrices(coins) {
    const prices = {};
    coins.forEach(c => { prices[c.id] = c.price; });
    knownCoins = coins.map(c => ({ id: c.id, symbol: c.symbol, name: c.name }));
    checkAlerts(prices);
  }

  return { init, updatePrices };

})();

window.CfpAlerts = CfpAlerts;
