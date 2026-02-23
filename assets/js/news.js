/* ═══════════════════════════════════════════════════════════
   CryptoFlux Pro — news.js
   RSS aggregation via allorigins.win CORS proxy → DOMParser
   Fallback: rss2json.com (rate-limited free tier)
═══════════════════════════════════════════════════════════ */

const CfpNews = (() => {

  const FEEDS = [
    { url: 'https://cointelegraph.com/rss', source: 'CoinTelegraph', cat: 'crypto' },
    { url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', source: 'CoinDesk', cat: 'crypto' },
    { url: 'https://decrypt.co/feed', source: 'Decrypt', cat: 'crypto' },
    { url: 'https://feeds.reuters.com/reuters/businessNews', source: 'Reuters Business', cat: 'finance' },
  ];

  let allArticles = [];
  let activeCategory = 'all';

  // ─── Fetch single feed via allorigins.win ───
  async function fetchFeedViaProxy(feedUrl) {
    const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(feedUrl)}`;
    const res = await fetch(proxyUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`allorigins ${res.status}`);
    const json = await res.json();
    if (!json.contents) throw new Error('Empty response from allorigins');
    return json.contents;
  }

  // ─── Fetch single feed via rss2json.com (fallback) ───
  async function fetchFeedViaRss2Json(feedUrl) {
    const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}&count=10`;
    const res = await fetch(proxyUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`rss2json ${res.status}`);
    const json = await res.json();
    if (json.status !== 'ok' || !Array.isArray(json.items)) throw new Error('rss2json bad response');

    // Already parsed — return items directly
    return json.items.map(item => ({
      title:       item.title || '',
      link:        item.link || '#',
      description: item.description ? stripHtml(item.description) : '',
      pubDate:     item.pubDate ? new Date(item.pubDate) : new Date(),
    }));
  }

  // ─── Parse RSS XML string ───
  function parseRss(xmlString) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlString, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('XML parse error');

      const items = [...doc.querySelectorAll('item')];
      return items.slice(0, 10).map(item => ({
        title:       item.querySelector('title')?.textContent?.trim() || '',
        link:        item.querySelector('link')?.textContent?.trim() ||
                     item.querySelector('link')?.getAttribute('href') || '#',
        description: stripHtml(
          item.querySelector('description')?.textContent ||
          item.querySelector('content\\:encoded')?.textContent || ''
        ),
        pubDate: (() => {
          const raw = item.querySelector('pubDate')?.textContent;
          return raw ? new Date(raw) : new Date();
        })(),
      }));
    } catch {
      return [];
    }
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').trim().substring(0, 250);
  }

  function timeAgo(date) {
    if (!(date instanceof Date) || isNaN(date)) return '';
    const secs = Math.floor((Date.now() - date) / 1000);
    if (secs < 60)   return 'just now';
    if (secs < 3600) return Math.floor(secs / 60) + 'm ago';
    if (secs < 86400)return Math.floor(secs / 3600) + 'h ago';
    return Math.floor(secs / 86400) + 'd ago';
  }

  // ─── Fetch all feeds ───
  async function fetchAllFeeds() {
    const grid = document.getElementById('news-grid');
    if (grid) grid.innerHTML = '<div class="news-loading">Fetching news feeds…</div>';

    const results = await Promise.allSettled(
      FEEDS.map(feed => fetchOneFeed(feed))
    );

    allArticles = results
      .flatMap((r, i) => {
        if (r.status === 'fulfilled' && r.value.length) {
          return r.value.map(a => ({ ...a, cat: FEEDS[i].cat, feedSource: FEEDS[i].source }));
        }
        return [];
      })
      .sort((a, b) => b.pubDate - a.pubDate);

    renderNews(allArticles, activeCategory);
  }

  async function fetchOneFeed(feed) {
    // Try allorigins.win first, then rss2json
    try {
      const xml = await fetchFeedViaProxy(feed.url);
      const items = parseRss(xml);
      if (items.length) return items;
      throw new Error('No items parsed');
    } catch {
      try {
        return await fetchFeedViaRss2Json(feed.url);
      } catch {
        return [];
      }
    }
  }

  // ─── Render ───
  function renderNews(articles, cat) {
    activeCategory = cat;
    const grid = document.getElementById('news-grid');
    if (!grid) return;

    const filtered = cat === 'all'
      ? articles
      : articles.filter(a => a.cat === cat);

    if (!filtered.length) {
      grid.innerHTML = '<div class="news-loading">No articles found. Try a different category or check back later.</div>';
      return;
    }

    grid.innerHTML = filtered.map(a => `
      <article class="news-card" data-cat="${a.cat}">
        <div class="news-card-source">${a.feedSource || 'News'}</div>
        <div class="news-card-title">
          <a href="${a.link}" target="_blank" rel="noopener noreferrer">${escHtml(a.title)}</a>
        </div>
        <div class="news-card-desc">${escHtml(a.description)}</div>
        <div class="news-card-time">${timeAgo(a.pubDate)}</div>
      </article>
    `).join('');
  }

  function escHtml(str) {
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(str || ''));
    return div.innerHTML;
  }

  // ─── Category filter ───
  function initFilters() {
    document.querySelectorAll('.news-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.news-cat-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderNews(allArticles, btn.dataset.cat);
      });
    });
  }

  // ─── Public ───
  function init() {
    initFilters();
    fetchAllFeeds();
    // Refresh every 15 minutes
    setInterval(fetchAllFeeds, 15 * 60 * 1000);
  }

  return { init };

})();

window.CfpNews = CfpNews;
