import gplay from 'google-play-scraper';
import { analyzeKeyword } from './aso.js';
import { getAppDetailCached, scrapeSearchIdsCached, mapLimit } from './cache.js';

const searchCache = new Map();
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 mins
const MAX_SEARCH_RESULT_CACHE = 200;

const ALL_CATEGORY_FANOUT = [
  'TOOLS',
  'PRODUCTIVITY',
  'AUTO_AND_VEHICLES',
  'PHOTOGRAPHY',
  'MUSIC_AND_AUDIO',
  'BOOKS_AND_REFERENCE',
  'HEALTH_AND_FITNESS',
  'FINANCE',
  'TRAVEL_AND_LOCAL',
  'EDUCATION',
  'MAPS_AND_NAVIGATION',
  'GAME',
];

function setBounded(map, key, value, max) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > max) {
    map.delete(map.keys().next().value);
  }
}

/**
 * Calculates a smart relevance score for an app against a search query
 */
export function scoreAppRelevance(app, query) {
  if (!app || !query) return 0;
  const q = query.toLowerCase().trim();
  const title = (app.title || '').toLowerCase().trim();
  const appId = (app.appId || '').toLowerCase().trim();
  const dev = (app.developer || '').toLowerCase().trim();
  const summary = (app.summary || '').toLowerCase().trim();

  let score = 0;

  // 1. Exact package ID match
  if (appId === q) return 10000;
  if (appId.includes(q)) score += 600;

  // 2. Title matches
  if (title === q) {
    score += 5000;
  } else if (
    title.startsWith(q + ' ') ||
    title.startsWith(q + ':') ||
    title.startsWith(q + ' -') ||
    title.startsWith(q + ' –') ||
    title.startsWith(q + ' |')
  ) {
    score += 3800;
  } else if (title.includes(q)) {
    score += 2000;
  }

  // 3. Multi-word title token matching
  const qWords = q.split(/\s+/).filter(Boolean);
  if (qWords.length > 1) {
    const titleWords = new Set(title.split(/[^a-z0-9]+/).filter(Boolean));
    const matched = qWords.filter(w => titleWords.has(w)).length;
    if (matched === qWords.length) score += 2500;
    else score += matched * 500;
  }

  // 4. Developer / Brand match
  if (dev === q) score += 1600;
  else if (dev.includes(q)) score += 800;

  // 5. Summary / Description matching
  if (summary.includes(q)) score += 200;

  // 6. Popularity & legitimacy tier
  const installs = app.minInstalls || app.maxInstalls || 0;
  if (installs >= 100_000_000) score += 400;
  else if (installs >= 10_000_000) score += 250;
  else if (installs >= 1_000_000) score += 120;
  else if (installs >= 100_000) score += 50;

  // Rating contribution
  const rating = app.score || 0;
  score += Math.round(rating * 10);

  return score;
}

export async function scrapeSearchPackageIds(term, { country = 'us', lang = 'en', num = 25 } = {}) {
  return scrapeSearchIdsCached(term, { country, lang, num });
}

function normalizeAppDetail(raw) {
  if (!raw || !raw.appId) return null;

  let screenshots = [];
  if (Array.isArray(raw.screenshots)) {
    screenshots = raw.screenshots
      .map(s => (typeof s === 'string' ? s : s && s.url ? s.url : null))
      .filter(Boolean)
      .slice(0, 5);
  }

  const now = Date.now();
  const relMs = raw.released ? new Date(raw.released).getTime() : NaN;
  const ageDays = Number.isFinite(relMs) ? Math.max(1, Math.round((now - relMs) / (1000 * 60 * 60 * 24))) : null;
  const installsNum = raw.minInstalls || raw.maxInstalls || 0;
  const estDailyVel = (installsNum >= 500 && ageDays && ageDays >= 7)
    ? Math.round((installsNum * 1.5) / ageDays)
    : null;

  return {
    title: raw.title || null,
    appId: raw.appId || null,
    developer: raw.developer || null,
    developerId: raw.developerId || null,
    icon: raw.icon || null,
    score: raw.score != null ? parseFloat(Number(raw.score).toFixed(2)) : null,
    ratings: raw.ratings || null,
    reviews: raw.reviews || null,
    minInstalls: raw.minInstalls || 0,
    maxInstalls: raw.maxInstalls || 0,
    installs: raw.installs || (raw.minInstalls ? `${raw.minInstalls.toLocaleString()}+` : null),
    free: raw.free != null ? raw.free : true,
    price: raw.price || null,
    priceText: raw.priceText || (raw.free ? 'Free' : null),
    offersIAP: Boolean(raw.offersIAP),
    adSupported: Boolean(raw.adSupported),
    contentRating: raw.contentRating || null,
    genre: raw.genre || null,
    genreId: raw.genreId || null,
    summary: raw.summary || null,
    description: raw.description || null,
    url: raw.url || `https://play.google.com/store/apps/details?id=${encodeURIComponent(raw.appId)}`,
    released: raw.released || null,
    updated: raw.updated || null,
    ageDays,
    estDailyVel,
    version: raw.version || null,
    androidVersion: raw.androidVersion || null,
    recentChanges: raw.recentChanges || null,
    editorsChoice: Boolean(raw.editorsChoice),
    screenshots,
  };
}

/**
 * Executes an optimized, cached, country-aware app search with zero duplicate ASO fetches.
 */
export async function searchAppsWithRelevance(options) {
  const startedAt = Date.now();
  const {
    q = '',
    country = 'us',
    lang = 'en',
    sort = '1',
    num = 30,
    category = '',
    minInstalls,
    maxInstalls,
    minRating,
    minReviews,
    price,
    contentRating,
    releasedAfter,
    releasedBefore,
    allCategories = '',
  } = options;

  const qTerm = String(q || '').trim();
  const c = String(country || 'us').trim().toLowerCase();
  const l = String(lang || 'en').trim().toLowerCase();
  const fetchLimit = Math.min(Math.max(parseInt(num, 10) || 30, 10), 80);
  const useAllCategories = !qTerm && String(allCategories) === 'true';

  const cacheKey = JSON.stringify({
    qTerm, c, l, sort, num: fetchLimit, category, minInstalls, maxInstalls,
    minRating, minReviews, price, contentRating, releasedAfter, releasedBefore, useAllCategories,
  });
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < SEARCH_CACHE_TTL_MS) {
    return { ...cached.data, cached: true, elapsedMs: Date.now() - startedAt };
  }

  let candidates = [];
  let directApp = null;
  let scope = 'standard';

  // 1. Exact package ID lookup
  const isPackageId = /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(qTerm);
  if (isPackageId) {
    const exactApp = await getAppDetailCached(qTerm, { country: c, lang: l });
    if (exactApp) {
      directApp = normalizeAppDetail(exactApp);
      if (directApp) directApp._isExactPackage = true;
    }
  }

  // 2. Gather candidate package IDs
  const hasDateOrTightFilter = Boolean(releasedAfter || releasedBefore || minInstalls || maxInstalls || minRating || minReviews || category);
  const candidatePoolSize = hasDateOrTightFilter
    ? Math.min(Math.max(fetchLimit + 15, 35), 65)
    : Math.min(fetchLimit + 5, 55);

  if (qTerm) {
    // Prefer gplay.search first, fall back to HTML scrape if empty
    const scraperItems = await gplay.search({ term: qTerm, country: c, lang: l, num: candidatePoolSize }).catch(() => []);
    if (Array.isArray(scraperItems) && scraperItems.length) {
      candidates = scraperItems.map(item => ({ appId: item.appId }));
    } else {
      const scrapedIds = await scrapeSearchIdsCached(qTerm, { country: c, lang: l, num: candidatePoolSize });
      candidates = scrapedIds.map(appId => ({ appId }));
    }
  } else if (useAllCategories) {
    scope = 'all-categories';
    const perCat = Math.max(4, Math.ceil(candidatePoolSize / ALL_CATEGORY_FANOUT.length));
    const batches = await mapLimit(ALL_CATEGORY_FANOUT, 6, async (catId) => {
      const catVal = gplay.category[catId] || catId;
      return gplay.list({
        collection: gplay.collection.TOP_FREE,
        category: catVal,
        country: c,
        lang: l,
        num: perCat,
      }).catch(() => []);
    });
    const seen = new Set();
    for (const item of batches.flat()) {
      if (!item?.appId || seen.has(item.appId)) continue;
      seen.add(item.appId);
      candidates.push({ appId: item.appId });
      if (candidates.length >= candidatePoolSize) break;
    }
  } else {
    const chart = await gplay.list({
      collection: gplay.collection.TOP_FREE,
      ...(category ? { category: gplay.category[category] || category } : {}),
      country: c,
      lang: l,
      num: candidatePoolSize,
    }).catch(() => []);
    candidates = chart.map(item => ({ appId: item.appId }));
  }

  if (directApp) {
    candidates = [{ appId: directApp.appId }, ...candidates.filter(item => item.appId !== directApp.appId)];
  }

  // 3. Enrich candidate details with higher concurrency (8 workers) + shared cache
  const enrichedApps = await mapLimit(candidates.slice(0, candidatePoolSize), 8, async (candidate) => {
    if (directApp && candidate.appId === directApp.appId) {
      return directApp;
    }
    const full = await getAppDetailCached(candidate.appId, { country: c, lang: l });
    return normalizeAppDetail(full);
  });

  // Preserve original Play Store rank order for ASO analysis BEFORE relevance re-sorting
  const rawStoreOrderApps = enrichedApps.filter(Boolean);
  let apps = [...rawStoreOrderApps];

  // 4. Score relevance when searching by keyword
  if (qTerm) {
    apps = apps.map((app, idx) => ({
      ...app,
      _playRank: idx + 1,
      _relevance: scoreAppRelevance(app, qTerm),
    }));

    if (sort === '1' || !sort) {
      apps.sort((a, b) => (b._relevance || 0) - (a._relevance || 0));
    }
  }

  // 5. Apply Filters
  if (category) {
    const selectedCat = gplay.category[category] || category;
    apps = apps.filter(a => a.genreId === selectedCat || (selectedCat === 'GAME' && a.genreId?.startsWith('GAME_')));
  }
  if (minInstalls) {
    const target = parseInt(minInstalls, 10);
    if (!isNaN(target) && target > 0) {
      apps = apps.filter(a => (a.minInstalls || a.maxInstalls || 0) >= target);
    }
  }
  if (maxInstalls) {
    const target = parseInt(maxInstalls, 10);
    if (!isNaN(target) && target > 0) {
      apps = apps.filter(a => (a.minInstalls || 0) <= target);
    }
  }
  if (minRating) {
    const target = parseFloat(minRating);
    if (!isNaN(target) && target > 0) {
      apps = apps.filter(a => (a.score || 0) >= target);
    }
  }
  if (minReviews) {
    const target = parseInt(minReviews, 10);
    if (!isNaN(target) && target > 0) {
      apps = apps.filter(a => (a.reviews || 0) >= target);
    }
  }
  if (price === 'free') apps = apps.filter(a => a.free === true);
  if (price === 'paid') apps = apps.filter(a => a.free === false);
  if (contentRating && contentRating !== 'any') {
    apps = apps.filter(a => a.contentRating === contentRating);
  }
  if (releasedAfter || releasedBefore) {
    apps = apps.filter(a => {
      const d = a.released ? new Date(a.released) : (a.updated ? new Date(a.updated) : null);
      if (!d || isNaN(d.getTime())) return false;
      if (releasedAfter && d < new Date(releasedAfter)) return false;
      if (releasedBefore && d > new Date(releasedBefore)) return false;
      return true;
    });
  }

  // Sort overrides
  if (sort === '2') {
    apps.sort((a, b) => (b.score || 0) - (a.score || 0));
  } else if (sort === '3') {
    apps.sort((a, b) => {
      const bDate = b.released ? new Date(b.released).getTime() : (b.updated ? new Date(b.updated).getTime() : 0);
      const aDate = a.released ? new Date(a.released).getTime() : (a.updated ? new Date(a.updated).getTime() : 0);
      return bDate - aDate;
    });
  } else if (sort === '4') {
    apps.sort((a, b) => (b.estDailyVel || 0) - (a.estDailyVel || 0));
  } else if (sort === '5') {
    apps.sort((a, b) => (b.minInstalls || 0) - (a.minInstalls || 0));
  }

  // 6. Zero-duplicate-fetch ASO summary using already-fetched Top 10 store-order apps!
  let asoSummary = null;
  if (qTerm && rawStoreOrderApps.length) {
    const asoData = await analyzeKeyword(qTerm, {
      country: c,
      lang: l,
      preloadedApps: rawStoreOrderApps.slice(0, 10),
    }).catch(() => null);

    if (asoData) {
      asoSummary = {
        term: qTerm,
        country: c,
        volumeScore: asoData.volume.score,
        volumeTier: asoData.volume.tier,
        monthlySearches: asoData.volume.searchesPerMonth,
        difficultyScore: asoData.difficulty.score,
        difficultyLabel: asoData.difficulty.label,
        crackabilityScore: asoData.crackability?.score ?? 50,
        crackabilityLabel: asoData.crackability?.label ?? '',
        opportunityScore: asoData.opportunity.score,
        opportunityLabel: asoData.opportunity.label,
        badgeClass: asoData.opportunity.badgeClass,
        under100kCount: asoData.stats.under100kCount,
        totalRanked: asoData.stats.totalRanked,
        avgRating: asoData.stats.avgRating,
        stale180Count: asoData.stats.stale180Count,
      };
    }
  }

  const finalApps = apps.slice(0, fetchLimit);
  const result = {
    total: finalApps.length,
    totalScanned: rawStoreOrderApps.length,
    apps: finalApps,
    country: c,
    lang: l,
    scope,
    enriched: Boolean(releasedAfter || releasedBefore),
    asoSummary,
    q: qTerm,
    cached: false,
    elapsedMs: Date.now() - startedAt,
  };

  setBounded(searchCache, cacheKey, { cachedAt: Date.now(), data: result }, MAX_SEARCH_RESULT_CACHE);
  return result;
}
