import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import gplay from 'google-play-scraper';
import {
  analyzeKeyword,
  compareKeywordAcrossCountries,
  compareKeywordsBatch,
  extractMetadataKeywords,
} from './aso.js';
import { searchAppsWithRelevance } from './searchService.js';
import {
  getAppDetailCached,
  getSuggestCached,
  getDataSafetyCached,
  getPermissionsCached,
  getCacheStats,
  mapLimit,
} from './cache.js';
import {
  listTrendingPresets,
  buildTrendingPlan,
  scanTrendingBatch,
  runBoundedTrendingDiscovery,
} from './trendingService.js';
import {
  listNichePacks,
  expandSeedToCandidates,
  generateFreshPackKeywords,
  evaluateIdeaNiche,
  generateIdeaBlueprint,
  discoverIdeas,
} from './ideaEngine.js';
import {
  checkAppKeywordRanks,
  auditStoreListing,
  fetchVisualComparator,
  analyzeLocalizationOpportunities,
  analyzeKeywordGap,
  comparePrivacyAndPermissions,
  comparePlayVsIos,
} from './asoTools.js';
import {
  shuffleAndValidateKeywords,
  simulateMobileSerp,
  analyzeAppReviewSentiment,
  fetchMetadataSnapshot,
  computeAsoVisibilityAndImpact,
  harvestSimilarCluster,
} from './asoProTools.js';

const app = express();
const PORT = process.env.PORT || 3000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

app.disable('etag');
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});
app.use(express.static(path.join(__dirname, '../public')));

const TRENDING_CATEGORIES = Object.keys(gplay.category);
const TRENDING_CACHE_TTL_MS = 15 * 60 * 1000;
const trendingCache = new Map();

// ─── Helpers ────────────────────────────────────────────────────────────────

function pickUseful(raw) {
  if (!raw) return null;

  let screenshots = [];
  if (Array.isArray(raw.screenshots)) {
    screenshots = raw.screenshots
      .map(s => (typeof s === 'string' ? s : s && s.url ? s.url : null))
      .filter(Boolean)
      .slice(0, 6);
  }

  const now = Date.now();
  const relMs = raw.released ? new Date(raw.released).getTime() : NaN;
  const ageDays = Number.isFinite(relMs) ? Math.max(1, Math.round((now - relMs) / 86400000)) : null;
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
    minInstalls: raw.minInstalls || null,
    maxInstalls: raw.maxInstalls || null,
    installs: raw.installs || null,
    free: raw.free != null ? raw.free : null,
    price: raw.price || null,
    priceText: raw.priceText || null,
    offersIAP: Boolean(raw.offersIAP),
    adSupported: Boolean(raw.adSupported),
    contentRating: raw.contentRating || null,
    genre: raw.genre || null,
    genreId: raw.genreId || null,
    summary: raw.summary || null,
    url: raw.url || null,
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

function normalizeTrendingParams(query) {
  const parseBoundedInt = (value, fallback, min, max) => {
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
  };
  const parseBoundedFloat = (value, fallback, min, max) => {
    const parsed = parseFloat(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
  };

  return {
    daysBack: parseBoundedInt(query.daysBack, 90, 0, 365),
    minRating: parseBoundedFloat(query.minRating, 0, 0, 5),
    minInstalls: parseBoundedInt(query.minInstalls, 0, 0, Number.MAX_SAFE_INTEGER),
    maxResults: parseBoundedInt(query.maxResults, 8, 1, 20),
    country: String(query.country || 'us').trim().toLowerCase(),
    lang: String(query.lang || 'en').trim().toLowerCase() || 'en',
  };
}

function getTrendingCacheEntry(key) {
  const entry = trendingCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt >= TRENDING_CACHE_TTL_MS) {
    trendingCache.delete(key);
    return null;
  }
  return entry;
}

// ─── Core Search & Autocomplete ─────────────────────────────────────────────

app.get('/api/search', async (req, res) => {
  try {
    const data = await searchAppsWithRelevance(req.query);
    res.json(data);
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: err.message || 'Search failed' });
  }
});

app.get('/api/suggest', async (req, res) => {
  try {
    const { q = '', lang = 'en', country = 'us' } = req.query;
    const term = String(q).trim();
    if (term.length < 2) return res.json([]);
    const results = await getSuggestCached(term, { lang, country });
    res.json(Array.isArray(results) ? results.slice(0, 8) : []);
  } catch (err) {
    console.error('Suggest error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch suggestions' });
  }
});

app.get('/api/cache-stats', (_req, res) => {
  res.json(getCacheStats());
});

app.get('/api/categories', (_req, res) => {
  const cats = TRENDING_CATEGORIES.map(k => ({ id: k, name: k.replace(/_/g, ' ') }));
  res.json(cats);
});

// ─── Trending Discovery (Fast Chunked Streaming + Bounded Legacy) ───────────

app.get('/api/trending/presets', (_req, res) => {
  res.json({ presets: listTrendingPresets() });
});

app.get('/api/trending/plan', (req, res) => {
  const { focus = 'utilities', depth = 'quick', country = 'us', customKeywords = '' } = req.query;
  res.json(buildTrendingPlan({ focus, depth, country, customKeywords }));
});

app.post('/api/trending/batch', async (req, res) => {
  try {
    const result = await scanTrendingBatch(req.body || {});
    res.json(result);
  } catch (err) {
    console.error('Trending batch error:', err.message);
    res.status(500).json({ error: err.message || 'Trending batch failed' });
  }
});

app.get('/api/trending-categories', (_req, res) => {
  res.json({ categories: TRENDING_CATEGORIES, presets: listTrendingPresets() });
});

app.get('/api/trending-cache-status', (req, res) => {
  const params = normalizeTrendingParams(req.query);
  const key = JSON.stringify(params);
  const entry = getTrendingCacheEntry(key);
  if (!entry) return res.json({ cachedAt: null, totalApps: 0, expiresIn: 0 });
  const expiresIn = Math.max(0, TRENDING_CACHE_TTL_MS - (Date.now() - entry.cachedAt));
  res.json({ cachedAt: new Date(entry.cachedAt).toISOString(), totalApps: entry.response.total || 0, expiresIn });
});

app.get('/api/trending-discovery', async (req, res) => {
  try {
    const params = normalizeTrendingParams(req.query);
    const focus = String(req.query.focus || 'utilities').trim();
    const depth = String(req.query.depth || 'quick').trim();
    const key = JSON.stringify({ ...params, focus, depth });
    const cached = getTrendingCacheEntry(key);
    if (cached) return res.json(cached.response);

    const response = await runBoundedTrendingDiscovery({
      focus,
      depth,
      country: params.country || 'us',
      daysBack: params.daysBack,
      minRating: params.minRating,
      minInstalls: params.minInstalls,
      maxResults: params.maxResults,
      lang: params.lang,
    });

    trendingCache.set(key, { cachedAt: Date.now(), response });
    res.json(response);
  } catch (err) {
    console.error('Trending discovery error:', err.message);
    res.status(500).json({ error: err.message || 'Trending discovery failed' });
  }
});

// ─── App Lookup, Top Charts, Developer, Reviews, Similar ────────────────────

app.get('/api/app/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { lang = 'en', country = 'us', includePrivacy = 'false' } = req.query;
    const result = await getAppDetailCached(appId, { lang, country });
    if (!result) return res.status(404).json({ error: 'App not found' });

    const appData = pickUseful(result);
    if (appData) {
      appData.description = result.description || null;
      appData.extractedKeywords = extractMetadataKeywords(result);
      if (String(includePrivacy) === 'true') {
        const [dataSafety, permissions] = await Promise.all([
          getDataSafetyCached(appId, { lang }),
          getPermissionsCached(appId, { lang }),
        ]);
        appData.dataSafety = dataSafety;
        appData.permissions = permissions;
      }
    }
    res.json(appData);
  } catch (err) {
    console.error('App detail error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch app details' });
  }
});

app.get('/api/app/:appId/privacy', async (req, res) => {
  try {
    const { appId } = req.params;
    const { lang = 'en' } = req.query;
    const [dataSafety, permissions] = await Promise.all([
      getDataSafetyCached(appId, { lang }),
      getPermissionsCached(appId, { lang }),
    ]);
    res.json({ appId, dataSafety, permissions });
  } catch (err) {
    console.error('App privacy error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch privacy data' });
  }
});

// Top charts (now supports country + optional full detail enrichment for indie/velocity filtering)
app.get('/api/top', async (req, res) => {
  try {
    const {
      category = '',
      collection = 'TOP_FREE',
      num = '30',
      lang = 'en',
      country = 'us',
      enrich = 'true',
    } = req.query;
    const collectionMap = {
      TOP_FREE: gplay.collection.TOP_FREE,
      TOP_PAID: gplay.collection.TOP_PAID,
      GROSSING: gplay.collection.GROSSING,
      TOP_FREE_GAMES: gplay.collection.TOP_FREE,
      TOP_PAID_GAMES: gplay.collection.TOP_PAID,
    };
    const lim = Math.min(Math.max(parseInt(num, 10) || 30, 10), 60);
    const listResults = await gplay.list({
      collection: collectionMap[collection] || gplay.collection.TOP_FREE,
      ...(category ? { category: gplay.category[category] || category } : {}),
      num: lim,
      lang,
      country,
    });

    let apps;
    if (String(enrich) === 'true') {
      const detailed = await mapLimit(listResults.slice(0, lim), 8, async (item) => {
        const full = await getAppDetailCached(item.appId, { country, lang });
        return pickUseful(full || item);
      });
      apps = detailed.filter(Boolean);
    } else {
      apps = listResults.map(pickUseful).filter(Boolean);
    }

    res.json({ total: apps.length, country, collection, category, apps });
  } catch (err) {
    console.error('Top charts error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch top charts' });
  }
});

app.get('/api/similar/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { lang = 'en', country = 'us' } = req.query;
    const results = await gplay.similar({ appId, lang, country });
    res.json({ total: results.length, apps: results.map(pickUseful).filter(Boolean) });
  } catch (err) {
    console.error('Similar error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch similar apps' });
  }
});

// Developer portfolio with aggregated analytics (total installs, avg rating, genres, indie velocity)
app.get('/api/developer/:devId', async (req, res) => {
  try {
    const { devId } = req.params;
    const { lang = 'en', country = 'us', num = '30' } = req.query;
    const lim = Math.min(Math.max(parseInt(num, 10) || 30, 5), 60);
    const rawList = await gplay.developer({ devId, lang, country, num: lim });

    // Enrich top 40 apps via shared cache to get accurate installs, release dates, genres
    const detailed = await mapLimit(rawList.slice(0, Math.min(lim, 40)), 8, async (item) => {
      const full = await getAppDetailCached(item.appId, { country, lang });
      return pickUseful(full || item);
    });
    const apps = detailed.filter(Boolean);

    const totalMinInstalls = apps.reduce((s, a) => s + (a.minInstalls || 0), 0);
    const rated = apps.filter(a => (a.score || 0) > 0);
    const avgRating = rated.length ? +(rated.reduce((s, a) => s + a.score, 0) / rated.length).toFixed(2) : 0;
    const adSupportedCount = apps.filter(a => a.adSupported).length;
    const iapCount = apps.filter(a => a.offersIAP).length;

    const genreCounts = {};
    for (const a of apps) {
      if (a.genre) genreCounts[a.genre] = (genreCounts[a.genre] || 0) + 1;
    }
    const topGenres = Object.entries(genreCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([genre, count]) => ({ genre, count }));

    const sortedByDate = [...apps]
      .filter(a => a.released && !isNaN(new Date(a.released).getTime()))
      .sort((a, b) => new Date(b.released) - new Date(a.released));

    const portfolio = {
      developerName: apps[0]?.developer || devId,
      totalApps: apps.length,
      totalMinInstalls,
      avgRating,
      adSupportedCount,
      iapCount,
      topGenres,
      newestRelease: sortedByDate[0] ? { title: sortedByDate[0].title, released: sortedByDate[0].released } : null,
    };

    res.json({ total: apps.length, portfolio, apps });
  } catch (err) {
    console.error('Developer error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch developer apps' });
  }
});

app.get('/api/reviews/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { lang = 'en', country = 'us', sort = '2', num = '20' } = req.query;
    const sortMap = { '1': gplay.sort.NEWEST, '2': gplay.sort.RATING, '3': gplay.sort.HELPFULNESS };
    const result = await gplay.reviews({
      appId,
      lang,
      country,
      sort: sortMap[sort] || gplay.sort.RATING,
      num: Math.min(parseInt(num, 10) || 20, 50),
    });
    const reviews = result && result.data ? result.data : (Array.isArray(result) ? result : []);
    res.json({ total: reviews.length, reviews });
  } catch (err) {
    console.error('Reviews error:', err.message);
    res.status(500).json({ error: err.message || 'Could not fetch reviews' });
  }
});

// ─── Keyword ASO & Volume Intelligence ──────────────────────────────────────

app.get('/api/keyword-analysis', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Search keyword is required (q param)' });
    const analysis = await analyzeKeyword(keyword, { country, lang });
    res.json(analysis);
  } catch (err) {
    console.error('Keyword analysis error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword analysis failed' });
  }
});

app.get('/api/keyword-compare', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const raw = String(q).trim();
    if (!raw) return res.status(400).json({ error: 'Keywords required (q param)' });
    const comparison = await compareKeywordsBatch(raw, { country, lang });
    res.json(comparison);
  } catch (err) {
    console.error('Keyword batch compare error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword comparison failed' });
  }
});

app.post('/api/keyword-compare', async (req, res) => {
  try {
    const { keywords = [], country = 'us', lang = 'en' } = req.body || {};
    const list = Array.isArray(keywords) ? keywords : String(keywords || '').trim();
    if (!list || (Array.isArray(list) && !list.length)) {
      return res.status(400).json({ error: 'Provide keywords array or comma/newline-separated string' });
    }
    const comparison = await compareKeywordsBatch(list, { country, lang });
    res.json(comparison);
  } catch (err) {
    console.error('Keyword POST batch compare error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword comparison failed' });
  }
});

app.get('/api/keyword-countries', async (req, res) => {
  try {
    const { q = '', countries } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Search keyword is required (q param)' });
    const countryList = countries
      ? String(countries).split(',').map(c => c.trim().toLowerCase()).filter(Boolean)
      : ['us', 'gb', 'de', 'in', 'pk', 'fr', 'br', 'jp'];
    const results = await compareKeywordAcrossCountries(keyword, countryList);
    res.json({ keyword, countries: results });
  } catch (err) {
    console.error('Keyword countries comparison error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword countries comparison failed' });
  }
});

app.get('/api/app-keywords/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { lang = 'en', country = 'us' } = req.query;
    const appDetail = await getAppDetailCached(appId, { lang, country });
    if (!appDetail) return res.status(404).json({ error: 'App not found' });
    const keywords = extractMetadataKeywords(appDetail);
    res.json({ appId, title: appDetail.title, totalKeywords: keywords.length, keywords });
  } catch (err) {
    console.error('App keywords error:', err.message);
    res.status(500).json({ error: err.message || 'Could not extract keywords' });
  }
});

// ─── Organic App Idea Finder (Zero AI API Key) ──────────────────────────────

app.get('/api/ideas/packs', (_req, res) => {
  res.json({ packs: listNichePacks() });
});

// Generate brand-new Daily or Weekly rotated + live Google Play autocomplete keywords (skipping seen keywords!)
app.post('/api/ideas/fresh-pack', async (req, res) => {
  try {
    const {
      pack = 'daily_fresh',
      cadence = 'daily',
      country = 'us',
      lang = 'en',
      limit = 10,
      excludeKeywords = [],
      skipDeadTraps = true,
      nonce = '',
    } = req.body || {};

    const result = await generateFreshPackKeywords({
      pack: String(pack || 'daily_fresh').trim(),
      cadence: cadence === 'weekly' ? 'weekly' : 'daily',
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
      limit: parseInt(limit, 10) || 10,
      excludeKeywords: Array.isArray(excludeKeywords) ? excludeKeywords : [],
      skipDeadTraps: skipDeadTraps !== false,
      nonce: String(nonce || ''),
    });
    res.json(result);
  } catch (err) {
    console.error('Fresh pack generation error:', err.message);
    res.status(500).json({ error: err.message || 'Could not generate fresh pack keywords' });
  }
});

app.get('/api/ideas/fresh-pack', async (req, res) => {
  try {
    const {
      pack = 'daily_fresh',
      cadence = 'daily',
      country = 'us',
      lang = 'en',
      limit = '10',
      exclude = '',
      skipDeadTraps = 'true',
      nonce = '',
    } = req.query;

    const result = await generateFreshPackKeywords({
      pack: String(pack || 'daily_fresh').trim(),
      cadence: cadence === 'weekly' ? 'weekly' : 'daily',
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
      limit: parseInt(limit, 10) || 10,
      excludeKeywords: exclude ? String(exclude).split(',').map(s => s.trim()).filter(Boolean) : [],
      skipDeadTraps: skipDeadTraps !== 'false',
      nonce: String(nonce || ''),
    });
    res.json(result);
  } catch (err) {
    console.error('Fresh pack generation error:', err.message);
    res.status(500).json({ error: err.message || 'Could not generate fresh pack keywords' });
  }
});

app.get('/api/ideas/expand', async (req, res) => {
  try {
    const { seed = '', country = 'us', lang = 'en', limit = '10', skipDeadTraps = 'true' } = req.query;
    const cleanSeed = String(seed).trim();
    if (!cleanSeed) return res.status(400).json({ error: 'Seed topic is required (seed param)' });
    const result = await expandSeedToCandidates(cleanSeed, {
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
      limit: parseInt(limit, 10) || 10,
      skipDeadTraps: skipDeadTraps !== 'false',
    });
    res.json(result);
  } catch (err) {
    console.error('Idea seed expand error:', err.message);
    res.status(500).json({ error: err.message || 'Could not expand seed topic' });
  }
});

app.get('/api/ideas/evaluate', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'App idea keyword is required (q param)' });
    const evaluation = await evaluateIdeaNiche(keyword, {
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
    });
    res.json(evaluation);
  } catch (err) {
    console.error('Idea evaluation error:', err.message);
    res.status(500).json({ error: err.message || 'Could not evaluate app idea' });
  }
});

app.get('/api/ideas/blueprint', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'App idea keyword is required (q param)' });
    const blueprint = await generateIdeaBlueprint(keyword, {
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
    });
    res.json(blueprint);
  } catch (err) {
    console.error('Idea blueprint error:', err.message);
    res.status(500).json({ error: err.message || 'Could not generate build blueprint' });
  }
});

app.get('/api/ideas/discover', async (req, res) => {
  try {
    const { pack = 'quick_mix', seed = '', country = 'us', lang = 'en', limit = '10', skipDeadTraps = 'true' } = req.query;
    const result = await discoverIdeas({
      pack: String(pack || 'quick_mix').trim(),
      seed: String(seed || '').trim(),
      country: String(country || 'us').trim().toLowerCase(),
      lang: String(lang || 'en').trim().toLowerCase(),
      limit: parseInt(limit, 10) || 10,
      skipDeadTraps: skipDeadTraps !== 'false',
    });
    res.json(result);
  } catch (err) {
    console.error('Idea discovery error:', err.message);
    res.status(500).json({ error: err.message || 'Idea discovery failed' });
  }
});

// ─── Pro ASO Studio Endpoints (Zero AI API Key) ─────────────────────────────

app.post('/api/aso/rank-check', async (req, res) => {
  try {
    const data = await checkAppKeywordRanks(req.body || {});
    res.json(data);
  } catch (err) {
    console.error('Rank check error:', err.message);
    res.status(500).json({ error: err.message || 'Rank check failed' });
  }
});

app.post('/api/aso/listing-audit', async (req, res) => {
  try {
    const data = await auditStoreListing(req.body || {});
    res.json(data);
  } catch (err) {
    console.error('Listing audit error:', err.message);
    res.status(500).json({ error: err.message || 'Listing audit failed' });
  }
});

app.get('/api/aso/visual-board', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en', num = '20' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Keyword is required (q param)' });
    const data = await fetchVisualComparator(keyword, { country, lang, num });
    res.json(data);
  } catch (err) {
    console.error('Visual board error:', err.message);
    res.status(500).json({ error: err.message || 'Visual board failed' });
  }
});

app.get('/api/aso/localization', async (req, res) => {
  try {
    const { q = '', markets = '' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Keyword is required (q param)' });
    const marketList = markets ? String(markets).split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : null;
    const data = await analyzeLocalizationOpportunities(keyword, { markets: marketList });
    res.json(data);
  } catch (err) {
    console.error('Localization error:', err.message);
    res.status(500).json({ error: err.message || 'Localization scan failed' });
  }
});

app.post('/api/aso/keyword-gap', async (req, res) => {
  try {
    const data = await analyzeKeywordGap(req.body || {});
    res.json(data);
  } catch (err) {
    console.error('Keyword gap error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword gap analysis failed' });
  }
});

app.get('/api/aso/privacy-compare', async (req, res) => {
  try {
    const { q = '', appIds = '', country = 'us', lang = 'en', num = '20' } = req.query;
    const data = await comparePrivacyAndPermissions({ keyword: q, appIds, country, lang, num });
    res.json(data);
  } catch (err) {
    console.error('Privacy compare error:', err.message);
    res.status(500).json({ error: err.message || 'Privacy comparison failed' });
  }
});

app.get('/api/aso/cross-platform', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Keyword is required (q param)' });
    const data = await comparePlayVsIos(keyword, { country, lang });
    res.json(data);
  } catch (err) {
    console.error('Cross-platform compare error:', err.message);
    res.status(500).json({ error: err.message || 'Cross-platform comparison failed' });
  }
});

// ─── Advanced Online ASO Suite (AppTweak / ASOdesk / AppFollow / MobileAction style) ──

app.post('/api/aso/shuffle', async (req, res) => {
  try {
    const data = await shuffleAndValidateKeywords(req.body || {});
    res.json(data);
  } catch (err) {
    console.error('Keyword shuffler error:', err.message);
    res.status(500).json({ error: err.message || 'Keyword shuffler failed' });
  }
});

app.get('/api/aso/serp-sim', async (req, res) => {
  try {
    const { q = '', country = 'us', lang = 'en' } = req.query;
    const keyword = String(q).trim();
    if (!keyword) return res.status(400).json({ error: 'Keyword is required (q param)' });
    const data = await simulateMobileSerp(keyword, { country, lang });
    res.json(data);
  } catch (err) {
    console.error('SERP simulator error:', err.message);
    res.status(500).json({ error: err.message || 'Mobile SERP simulation failed' });
  }
});

app.get('/api/aso/review-sentiment/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { country = 'us', lang = 'en', num = '80' } = req.query;
    const data = await analyzeAppReviewSentiment(appId, { country, lang, num });
    res.json(data);
  } catch (err) {
    console.error('Review sentiment error:', err.message);
    res.status(500).json({ error: err.message || 'Review sentiment analysis failed' });
  }
});

app.get('/api/aso/metadata-snapshot/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { country = 'us', lang = 'en' } = req.query;
    const data = await fetchMetadataSnapshot(appId, { country, lang });
    res.json(data);
  } catch (err) {
    console.error('Metadata snapshot error:', err.message);
    res.status(500).json({ error: err.message || 'Metadata snapshot failed' });
  }
});

app.post('/api/aso/visibility-impact', async (req, res) => {
  try {
    const data = await computeAsoVisibilityAndImpact(req.body || {});
    res.json(data);
  } catch (err) {
    console.error('Visibility impact error:', err.message);
    res.status(500).json({ error: err.message || 'Visibility impact calculation failed' });
  }
});

app.get('/api/aso/similar-cluster/:appId', async (req, res) => {
  try {
    const { appId } = req.params;
    const { country = 'us', lang = 'en' } = req.query;
    const data = await harvestSimilarCluster(appId, { country, lang });
    res.json(data);
  } catch (err) {
    console.error('Similar cluster error:', err.message);
    res.status(500).json({ error: err.message || 'Similar apps cluster harvest failed' });
  }
});

// Serve frontend
app.use((_req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

if (isDirectRun) {
  const server = app.listen(PORT, () => {
    console.log(`Play Store Explorer running at http://localhost:${PORT}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the other server or run with PORT=3001 npm start.`);
      process.exit(1);
    }
    throw err;
  });
}

export default app;
