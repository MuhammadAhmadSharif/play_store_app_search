import gplay from 'google-play-scraper';

const APP_CACHE_TTL_MS = 25 * 60 * 1000;      // 25 mins
const SUGGEST_CACHE_TTL_MS = 30 * 60 * 1000;  // 30 mins
const SEARCH_ID_CACHE_TTL_MS = 12 * 60 * 1000; // 12 mins
const PRIVACY_CACHE_TTL_MS = 30 * 60 * 1000;  // 30 mins
const IOS_CACHE_TTL_MS = 20 * 60 * 1000;      // 20 mins

const MAX_APP_CACHE = 1200;
const MAX_SUGGEST_CACHE = 800;
const MAX_SEARCH_CACHE = 400;
const MAX_PRIVACY_CACHE = 400;
const MAX_IOS_CACHE = 300;

const appDetailCache = new Map();
const suggestCache = new Map();
const searchIdsCache = new Map();
const dataSafetyCache = new Map();
const permissionsCache = new Map();
const iosSearchCache = new Map();
const inFlightApps = new Map();

function setBounded(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Exponential backoff retry wrapper to gracefully handle Google Play 429 / transient errors.
 */
export async function withRetry(fn, { retries = 2, baseDelayMs = 450 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const status = err?.status || err?.statusCode || 0;
      const isRetryable =
        status === 429 ||
        status >= 500 ||
        msg.includes('429') ||
        msg.includes('too many') ||
        msg.includes('timeout') ||
        msg.includes('econnreset') ||
        msg.includes('etimedout') ||
        msg.includes('fetch failed');

      if (!isRetryable || attempt === retries) break;
      const jitter = Math.round(Math.random() * 180);
      await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
    }
  }
  throw lastErr;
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
 * Cached & request-deduplicated gplay.app() lookup with 429 backoff.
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

  const promise = withRetry(() => gplay.app({ appId, country: c, lang: l }), { retries: 2, baseDelayMs: 400 })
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
    const raw = await withRetry(() => gplay.suggest({ term: clean, country: c, lang: l }), { retries: 1, baseDelayMs: 350 });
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
    const html = await withRetry(async () => {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'accept-language': `${l}-${c.toUpperCase()},${l};q=0.9,en;q=0.8`,
        },
      });
      if (response.status === 429 || response.status >= 500) {
        const err = new Error(`Play Store HTTP ${response.status}`);
        err.status = response.status;
        throw err;
      }
      if (!response.ok) return '';
      return response.text();
    }, { retries: 2, baseDelayMs: 500 });

    if (!html) return [];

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
 * Cached Google Play Data Safety lookup (gplay.datasafety).
 */
export async function getDataSafetyCached(appId, { lang = 'en' } = {}) {
  if (!appId) return null;
  const l = String(lang || 'en').toLowerCase();
  const key = `ds:${appId}:${l}`;
  const cached = dataSafetyCache.get(key);
  if (cached && Date.now() - cached.cachedAt < PRIVACY_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const data = await withRetry(() => gplay.datasafety({ appId, lang: l }), { retries: 1, baseDelayMs: 400 });
    setBounded(dataSafetyCache, key, { cachedAt: Date.now(), data }, MAX_PRIVACY_CACHE);
    return data;
  } catch {
    return null;
  }
}

/**
 * Cached Google Play Permissions lookup (gplay.permissions).
 */
export async function getPermissionsCached(appId, { lang = 'en' } = {}) {
  if (!appId) return [];
  const l = String(lang || 'en').toLowerCase();
  const key = `perm:${appId}:${l}`;
  const cached = permissionsCache.get(key);
  if (cached && Date.now() - cached.cachedAt < PRIVACY_CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const raw = await withRetry(() => gplay.permissions({ appId, lang: l }), { retries: 1, baseDelayMs: 400 });
    const list = Array.isArray(raw) ? raw : [];
    setBounded(permissionsCache, key, { cachedAt: Date.now(), data: list }, MAX_PRIVACY_CACHE);
    return list;
  } catch {
    return [];
  }
}

/**
 * Free, zero-API-key Apple iOS App Store search via official iTunes Search API.
 */
export async function searchAppStoreCached(term, { country = 'us', limit = 10 } = {}) {
  const clean = String(term || '').trim();
  if (!clean) return [];
  const c = String(country || 'us').toLowerCase();
  const lim = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 25);
  const key = `ios:${clean.toLowerCase()}:${c}:${lim}`;

  const cached = iosSearchCache.get(key);
  if (cached && Date.now() - cached.cachedAt < IOS_CACHE_TTL_MS) {
    return cached.data;
  }

  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', clean);
  url.searchParams.set('country', c);
  url.searchParams.set('entity', 'software');
  url.searchParams.set('limit', String(lim));

  try {
    const json = await withRetry(async () => {
      const res = await fetch(url, {
        headers: { 'accept': 'application/json' },
      });
      if (res.status === 429 || res.status >= 500) {
        const err = new Error(`iTunes HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      if (!res.ok) return { results: [] };
      return res.json();
    }, { retries: 2, baseDelayMs: 400 });

    const apps = (json?.results || []).map((item, idx) => ({
      rank: idx + 1,
      trackId: item.trackId,
      bundleId: item.bundleId || null,
      title: item.trackName || 'Unknown',
      developer: item.artistName || '—',
      icon: item.artworkUrl100 || item.artworkUrl60 || null,
      score: item.averageUserRating != null ? parseFloat(Number(item.averageUserRating).toFixed(2)) : 0,
      ratings: item.userRatingCount || 0,
      price: item.price || 0,
      priceText: item.formattedPrice || (item.price ? `$${item.price}` : 'Free'),
      free: (item.price || 0) === 0,
      genre: item.primaryGenreName || null,
      released: item.releaseDate ? item.releaseDate.slice(0, 10) : null,
      updated: item.currentVersionReleaseDate ? item.currentVersionReleaseDate.slice(0, 10) : null,
      version: item.version || null,
      fileSizeMB: item.fileSizeBytes ? +(Number(item.fileSizeBytes) / (1024 * 1024)).toFixed(1) : null,
      url: item.trackViewUrl || null,
      screenshots: Array.isArray(item.screenshotUrls) ? item.screenshotUrls.slice(0, 4) : [],
    }));

    setBounded(iosSearchCache, key, { cachedAt: Date.now(), data: apps }, MAX_IOS_CACHE);
    return apps;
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
    dataSafetyCached: dataSafetyCache.size,
    permissionsCached: permissionsCache.size,
    iosSearchesCached: iosSearchCache.size,
  };
}
