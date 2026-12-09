import gplay from 'google-play-scraper';

const APP_CACHE_TTL_MS = 25 * 60 * 1000;      // 25 mins
const SUGGEST_CACHE_TTL_MS = 30 * 60 * 1000;  // 30 mins
const SEARCH_ID_CACHE_TTL_MS = 12 * 60 * 1000; // 12 mins

const MAX_APP_CACHE = 1200;
const MAX_SUGGEST_CACHE = 800;
const MAX_SEARCH_CACHE = 400;

const appDetailCache = new Map();
const suggestCache = new Map();
const searchIdsCache = new Map();
const inFlightApps = new Map();

function setBounded(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

/**
 * Concurrency-limited async mapper
 */
export async function mapLimit(items, limit, mapper) {
  if (!Array.isArray(items) || !items.length) return [];
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = await mapper(items[idx], idx);
      } catch {
        results[idx] = null;
      }
    }
  }

  const workers = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

/**
 * Cached & request-deduplicated gplay.app() lookup.
 * Prevents Search, ASO, Trending, and Idea Finder from re-fetching the same app twice.
 */
export async function getAppDetailCached(appId, { country = 'us', lang = 'en' } = {}) {
  if (!appId) return null;
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const key = `${appId}:${c}:${l}`;

  const cached = appDetailCache.get(key);
  if (cached && Date.now() - cached.cachedAt < APP_CACHE_TTL_MS) {
    return cached.data;
  }

  if (inFlightApps.has(key)) {
    return inFlightApps.get(key);
  }

  const promise = gplay.app({ appId, country: c, lang: l })
    .then(data => {
      if (data) {
        setBounded(appDetailCache, key, { cachedAt: Date.now(), data }, MAX_APP_CACHE);
      }
      return data;
    })
    .catch(() => null)
    .finally(() => {
      inFlightApps.delete(key);
    });

  inFlightApps.set(key, promise);
  return promise;
}

/**
 * Cached gplay.suggest() autocomplete lookup.
 */
export async function getSuggestCached(term, { country = 'us', lang = 'en' } = {}) {
  const clean = String(term || '').trim();
  if (!clean) return [];
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const key = `${clean.toLowerCase()}:${c}:${l}`;

  const cached = suggestCache.get(key);
  if (cached && Date.now() - cached.cachedAt < SUGGEST_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const raw = await gplay.suggest({ term: clean, country: c, lang: l });
    const list = Array.isArray(raw) ? raw.map(s => String(s || '').trim()).filter(Boolean) : [];
    setBounded(suggestCache, key, { cachedAt: Date.now(), data: list }, MAX_SUGGEST_CACHE);
    return list;
  } catch {
    return [];
  }
}

/**
 * Direct Play Store search HTML fallback returning ranked package IDs (cached).
 */
export async function scrapeSearchIdsCached(term, { country = 'us', lang = 'en', num = 30 } = {}) {
  const clean = String(term || '').trim();
  if (!clean) return [];
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const key = `${clean.toLowerCase()}:${c}:${l}:${num}`;

  const cached = searchIdsCache.get(key);
  if (cached && Date.now() - cached.cachedAt < SEARCH_ID_CACHE_TTL_MS) {
    return cached.data;
  }

  const url = new URL('https://play.google.com/store/search');
  url.searchParams.set('q', clean);
  url.searchParams.set('c', 'apps');
  url.searchParams.set('hl', l);
  url.searchParams.set('gl', c);

  try {
    const response = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'accept-language': `${l}-${c.toUpperCase()},${l};q=0.9,en;q=0.8`,
      },
    });
    if (!response.ok) return [];

    const html = await response.text();
    const ids = [];
    const seen = new Set();
    const appIdPattern = /\/store\/apps\/details\?id=([A-Za-z0-9._]+)/g;

    for (const match of html.matchAll(appIdPattern)) {
      const appId = decodeURIComponent(match[1]);
      if (seen.has(appId)) continue;
      seen.add(appId);
      ids.push(appId);
      if (ids.length >= num) break;
    }

    setBounded(searchIdsCache, key, { cachedAt: Date.now(), data: ids }, MAX_SEARCH_CACHE);
    return ids;
  } catch {
    return [];
  }
}

/**
 * Shared cache telemetry for diagnostics / status badges.
 */
export function getCacheStats() {
  return {
    appsCached: appDetailCache.size,
    suggestionsCached: suggestCache.size,
    searchesCached: searchIdsCache.size,
  };
}
