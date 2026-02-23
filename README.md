# CryptoFlux Pro

Live cryptocurrency dashboard — tracks 20 coins in real time with portfolio tracking, price alerts, news aggregation, and Google AdSense-ready ad slots.

**Live site:** [Coming soon — see deployment notes below]

## Features

- **Live Ticker** — BTC, ETH, SOL, ADA, BNB, XRP scrolling price bar (5-min refresh)
- **Top 20 Grid** — Price tiles with 7-day sparklines, sort by market cap / price / 24h change
- **Interactive Charts** — Line/bar, 24h/7d/30d/1y periods, coin switcher, gradient fills
- **Market Overview** — Total cap, 24h volume, BTC dominance, trend
- **Portfolio Tracker** — Add holdings, track P&L in 5 currencies (USD/EUR/GBP/JPY/AUD), localStorage
- **Price Alerts** — Browser notifications when target price is reached
- **News Feed** — RSS aggregation from CoinTelegraph, CoinDesk, Decrypt, Reuters
- **Global Market Indices** — S&P 500, Dow, NASDAQ, FTSE, Nikkei, DAX
- **Dark Mode** — Default dark, toggle with ☀️/🌙, persists via localStorage
- **4 AdSense Slots** — Leaderboard top, 2× rectangle, sticky sidebar (see below)

## Tech Stack

- Vanilla HTML5 + CSS3 + JavaScript (ES6+)
- [Chart.js 4.4](https://www.chartjs.org/) — charts and sparklines
- [CoinGecko API](https://www.coingecko.com/api) — primary (free, no key needed)
- [CoinCap API](https://coincap.io) — fallback 1
- [Binance API](https://binance.com/api) — fallback 2
- [AllOrigins](https://allorigins.win) — CORS proxy for RSS feeds
- No build step — pure static files, deploy anywhere

## Local Development

```bash
cd cryptoflux-pro
python3 -m http.server 8888
# Open http://localhost:8888
```

Or with Node:
```bash
npx serve .
```

## Deployment (Hostinger)

Upload contents via SFTP to `public_html/` (or a subdirectory):
```bash
# Using lftp or the Hostinger hPanel file manager
lftp -e "mirror -R . /public_html/cryptoflux" sftp://your-host
```

Or use hPanel → Files → File Manager → Upload.

## Google AdSense Setup

1. Submit this site for AdSense review at https://www.google.com/adsense/
2. Once approved, get your Publisher ID (`ca-pub-XXXXXXXXXX`)
3. In `index.html`, uncomment the AdSense script tag in `<head>` and replace `XXXXXXXXXX` with your pub ID
4. For each ad slot, uncomment the `<ins class="adsbygoogle">` block and replace both `data-ad-client` and `data-ad-slot` values

**Ad slot locations:**
| ID | Location | Size |
|----|----------|------|
| `ad-top` | Above header (leaderboard) | 728×90 / 320×50 mobile |
| `ad-mid` | After coin grid (in-content) | 300×250 |
| `ad-sidebar` | Right sidebar (sticky) | 300×250 |
| `ad-news` | News tab in-feed | 300×250 |

## API Architecture

```
CoinGecko /coins/markets → CoinCap /v2/assets → Binance /ticker/24hr
                    ↓
            In-memory cache (Map)
            TTL: prices 5min, charts 15min, global 30min
                    ↓
            API status badge: Live / Limited / Stale / Offline
```

## Data Storage (localStorage)

| Key | Contents |
|-----|----------|
| `cfp_portfolio` | Holdings array with coinId, amount, buyPrice, buyDate |
| `cfp_alerts` | Price alerts with condition, targetPrice, notified flag |
| `cfp-theme` | `"dark"` or `"light"` |
| `cfp-currency` | `"usd"`, `"eur"`, `"gbp"`, `"jpy"`, or `"aud"` |

## Data Sources

- Prices: [CoinGecko](https://www.coingecko.com) (free tier, no API key required)
- News: RSS feeds from CoinTelegraph, CoinDesk, Decrypt, Reuters
- Exchange rates: Derived from CoinGecko multi-currency BTC price
- Market indices: Static closing data (updated manually)

---

*For informational purposes only. Not financial advice.*
