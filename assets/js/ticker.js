/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — ticker.js
   Sticky scrolling ticker bar — top 6 coins with 24h change
═══════════════════════════════════════════════════════════ */

const CfpTicker = (() => {

  const TICKER_COINS = ['bitcoin','ethereum','solana','ripple','cardano','binancecoin'];

  function renderTicker(coins, currency, rates) {
    const track = document.getElementById('ticker-track');
    if (!track) return;

    // Filter to ticker coins only (in order)
    const subset = TICKER_COINS
      .map(id => coins.find(c => c.id === id))
      .filter(Boolean);

    if (!subset.length) return;

    function buildItems() {
      return subset.map(coin => {
        const price  = CfpApi.formatPrice(coin.price, currency, rates);
        const change = coin.change24h ?? 0;
        const sign   = change >= 0 ? '+' : '';
        const cls    = change >= 0 ? 'positive' : 'negative';
        return `<span class="ticker-item">
          <span class="ticker-symbol">${coin.symbol}</span>
          <span class="ticker-price">${price}</span>
          <span class="ticker-change ${cls}">${sign}${change.toFixed(2)}%</span>
        </span>`;
      }).join('');
    }

    // Duplicate items for seamless CSS loop
    const html = buildItems() + buildItems();
    track.innerHTML = html;
  }

  function init(coins, currency, rates) {
    renderTicker(coins, currency, rates);
  }

  function update(coins, currency, rates) {
    renderTicker(coins, currency, rates);
  }

  return { init, update };

})();

window.CfpTicker = CfpTicker;
