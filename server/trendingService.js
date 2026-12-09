import gplay from 'google-play-scraper';
import { getAppDetailCached, scrapeSearchIdsCached, mapLimit } from './cache.js';

const WORLDWIDE_TOP_MARKETS = ['us', 'gb', 'de', 'in', 'br'];

export const TRENDING_PRESETS = {
  utilities: {
    id: 'utilities',
    name: 'Breakout Utilities',
    icon: '🛠️',
    description: 'High-intent converters, file tools, OCR, meters, and micro-utilities',
    categories: ['TOOLS', 'PRODUCTIVITY', 'BOOKS_AND_REFERENCE', 'PHOTOGRAPHY'],
    keywords: [
      'ebook converter', 'heic converter', 'pdf converter', 'audio converter',
      'decibel meter', 'exif editor', 'passport photo', 'image resizer',
      'receipt scanner', 'subtitle editor', 'shift calendar', 'pill reminder',
      'blood pressure log', 'warranty tracker', 'invoice maker', 'djvu reader',
      'webp converter', 'file compressor', 'ocr scanner', 'habit tracker',
      'subscription tracker', 'plant watering', 'fasting timer', 'tabata timer',
      'voice transcriber', 'mp3 tag editor', 'color picker', 'watermark maker',
    ],
  },
  driving_hardware: {
    id: 'driving_hardware',
    name: 'Driving, GPS & Sensors',
    icon: '🚗',
    description: 'Speed cameras, OBD2 diagnostics, HUD speedometers, WiFi/BT, IR remotes',
    categories: ['AUTO_AND_VEHICLES', 'MAPS_AND_NAVIGATION', 'TOOLS'],
    keywords: [
      'speed camera detector', 'radar alert', 'hud speedometer', 'obd2 scanner',
      'dashcam recorder', 'parking timer', 'fuel tracker', 'car maintenance log',
      'wifi analyzer', 'bluetooth battery', 'nfc writer', 'wake on lan',
      'ir universal remote', 'ac remote', 'lux light meter', 'metal detector',
      'altimeter offline', 'gps coordinates', 'ev charging map', 'toll calculator',
      'stud finder', 'spirit level', 'usb otg manager', 'dlna media server',
    ],
  },
  ai_productivity: {
    id: 'ai_productivity',
    name: 'Rising AI & Work',
    icon: '🤖',
    description: 'Newly released AI assistants, study tools, notes, voice & design apps',
    categories: ['PRODUCTIVITY', 'EDUCATION', 'BUSINESS', 'ART_AND_DESIGN'],
    keywords: [
      'ai notes', 'ai summarizer', 'ai math solver', 'ai voice recorder',
      'ai interior design', 'ai resume builder', 'ai flashcard', 'ai translator',
      'ai photo enhancer', 'ai meeting notes', 'ai plant identifier', 'ai calorie scanner',
      'ai study helper', 'ai pdf chat', 'ai caption generator', 'ai logo maker',
      'ai background remover', 'ai essay helper', 'ai speech to text', 'ai language tutor',
      'ai receipt scanner', 'ai music maker', 'ai floor plan', 'ai workout planner',
    ],
  },
  categories: {
    id: 'categories',
    name: 'Top Category Charts',
    icon: '📊',
    description: 'Scans top free charts across 20 major Play Store categories for rising apps',
    categories: [
      'TOOLS', 'PRODUCTIVITY', 'AUTO_AND_VEHICLES', 'MAPS_AND_NAVIGATION',
      'PHOTOGRAPHY', 'MUSIC_AND_AUDIO', 'BOOKS_AND_REFERENCE', 'HEALTH_AND_FITNESS',
      'FINANCE', 'EDUCATION', 'BUSINESS', 'TRAVEL_AND_LOCAL',
      'WEATHER', 'COMMUNICATION', 'LIFESTYLE', 'ART_AND_DESIGN',
      'VIDEO_PLAYERS', 'HOUSE_AND_HOME', 'PARENTING', 'SHOPPING',
    ],
    keywords: ['new utility app', 'new tools app', 'new converter app', 'new tracker app'],
  },
  games: {
    id: 'games',
    name: 'Breakout New Games',
    icon: '🎮',
    description: 'Recently launched indie & casual mobile games gaining fast installs',
    categories: [
      'GAME_PUZZLE', 'GAME_CASUAL', 'GAME_ACTION', 'GAME_STRATEGY',
      'GAME_SIMULATION', 'GAME_ARCADE', 'GAME_RACING', 'GAME_ROLE_PLAYING',
    ],
    keywords: [
      'indie puzzle game', 'offline strategy game', 'new roguelike game', 'cozy simulation game',
      'tower defense offline', 'word puzzle 2026', 'pixel rpg offline', 'idle tycoon new',
      'physics sandbox game', 'drift racing offline', 'card deckbuilder', 'survival craft offline',
    ],
  },
};

const DEPTH_LIMITS = {
  quick: 12,
  balanced: 22,
  deep: 36,
};

function categoryValue(category) {
  return category ? (gplay.category[category] || category) : '';
}

function normalizeTrendingApp(raw, sourceLabel, sourceCountry) {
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
  const estDailyVel = (installsNum >= 100 && ageDays)
    ? Math.round((installsNum * 1.5) / Math.max(ageDays, 3))
    : null;

  // Breakout score prioritizes high install velocity + solid rating
  const ratingBoost = raw.score ? (0.6 + raw.score / 5) : 0.85;
  const breakoutScore = estDailyVel != null
    ? Math.round(estDailyVel * ratingBoost)
    : Math.round((installsNum / 365) * ratingBoost);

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
    installs: raw.installs || null,
    free: raw.free != null ? raw.free : true,
    price: raw.price || null,
    priceText: raw.priceText || null,
    offersIAP: Boolean(raw.offersIAP),
    adSupported: Boolean(raw.adSupported),
    contentRating: raw.contentRating || null,
    genre: raw.genre || null,
    genreId: raw.genreId || null,
    summary: raw.summary || null,
    url: raw.url || `https://play.google.com/store/apps/details?id=${encodeURIComponent(raw.appId)}`,
    released: raw.released || null,
    updated: raw.updated || null,
    ageDays,
    estDailyVel,
    breakoutScore,
    _matchedSource: sourceLabel,
    _sourceCountry: sourceCountry || 'us',
    version: raw.version || null,
    androidVersion: raw.androidVersion || null,
    recentChanges: raw.recentChanges || null,
    editorsChoice: Boolean(raw.editorsChoice),
    screenshots,
  };
}

export function listTrendingPresets() {
  return Object.values(TRENDING_PRESETS).map(p => ({
    id: p.id,
    name: p.name,
    icon: p.icon,
    description: p.description,
    categoriesCount: p.categories.length,
    keywordsCount: p.keywords.length,
  }));
}

/**
 * Builds a bounded, fast scan plan (array of sources) for client-driven live batch streaming.
 */
export function buildTrendingPlan({
  focus = 'utilities',
  depth = 'quick',
  country = 'us',
  customKeywords = '',
} = {}) {
  const cleanCountry = String(country || 'us').trim().toLowerCase();
  const isWorldwide = ['worldwide', 'all', 'global'].includes(cleanCountry);
  const countries = isWorldwide ? WORLDWIDE_TOP_MARKETS : [cleanCountry || 'us'];
  const maxTotalSources = DEPTH_LIMITS[depth] || DEPTH_LIMITS.quick;

  const sources = [];

  if (focus === 'custom' && String(customKeywords || '').trim()) {
    const kws = [...new Set(
      String(customKeywords)
        .split(/[\n,]+/)
        .map(k => k.trim())
        .filter(k => k.length >= 2)
    )].slice(0, 20);

    for (const c of countries) {
      for (const kw of kws) {
        sources.push({ type: 'keyword', source: kw, country: c, label: `Keyword: ${kw}${isWorldwide ? ` (${c.toUpperCase()})` : ''}` });
      }
    }
  } else {
    const preset = TRENDING_PRESETS[focus] || TRENDING_PRESETS.utilities;
    const perCountryBudget = Math.max(4, Math.ceil(maxTotalSources / countries.length));

    for (const c of countries) {
      let added = 0;
      // Add categories first (high signal)
      for (const cat of preset.categories) {
        if (added >= perCountryBudget) break;
        sources.push({
          type: 'category',
          source: cat,
          country: c,
          label: `Chart: ${cat.replace(/_/g, ' ')}${isWorldwide ? ` (${c.toUpperCase()})` : ''}`,
        });
        added++;
      }
      // Fill remaining budget with high-intent keywords
      for (const kw of preset.keywords) {
        if (added >= perCountryBudget) break;
        sources.push({
          type: 'keyword',
          source: kw,
          country: c,
          label: `Keyword: ${kw}${isWorldwide ? ` (${c.toUpperCase()})` : ''}`,
        });
        added++;
      }
    }
  }

  const boundedSources = sources.slice(0, isWorldwide ? Math.min(maxTotalSources + 8, 40) : maxTotalSources);

  return {
    focus,
    depth,
    countryScope: isWorldwide ? 'worldwide' : countries[0],
    countries,
    totalSources: boundedSources.length,
    sources: boundedSources,
  };
}

/**
 * Scans a small chunk of sources (e.g. 3–5 sources), enriches unique unseen apps via shared cache,
 * applies recency/install/rating filters, and returns matching breakout apps + real per-source logs.
 */
export async function scanTrendingBatch({
  sources = [],
  daysBack = 90,
  minRating = 0,
  minInstalls = 0,
  maxResults = 8,
  lang = 'en',
  seenAppIds = [],
} = {}) {
  const safeSources = Array.isArray(sources) ? sources.slice(0, 6) : [];
  const safeDays = Math.min(Math.max(parseInt(daysBack, 10) || 0, 0), 730);
  const safeMinRating = Math.min(Math.max(parseFloat(minRating) || 0, 0), 5);
  const safeMinInstalls = Math.max(parseInt(minInstalls, 10) || 0, 0);
  const safeMaxRes = Math.min(Math.max(parseInt(maxResults, 10) || 8, 2), 20);
  const cleanLang = String(lang || 'en').trim().toLowerCase() || 'en';
  const seen = new Set(Array.isArray(seenAppIds) ? seenAppIds : []);

  const candidateMap = new Map();
  const sourceLogs = [];

  // 1. Fetch source lists concurrently
  await mapLimit(safeSources, 4, async (src) => {
    const c = src.country || 'us';
    let items = [];
    try {
      if (src.type === 'category') {
        items = await gplay.list({
          category: categoryValue(src.source),
          collection: gplay.collection.TOP_FREE,
          num: safeMaxRes,
          lang: cleanLang,
          country: c,
        });
      } else {
        items = await gplay.search({
          term: src.source,
          num: safeMaxRes,
          sort: gplay.sort.NEWEST,
          lang: cleanLang,
          country: c,
        }).catch(() => []);

        if (!items || !items.length) {
          const fallbackIds = await scrapeSearchIdsCached(src.source, { country: c, lang: cleanLang, num: safeMaxRes });
          items = fallbackIds.map(appId => ({ appId }));
        }
      }
    } catch {
      items = [];
    }

    let newCount = 0;
    for (const item of (items || [])) {
      if (!item?.appId || seen.has(item.appId) || candidateMap.has(item.appId)) continue;
      candidateMap.set(item.appId, {
        appId: item.appId,
        sourceLabel: src.label || src.source,
        country: c,
      });
      newCount++;
    }

    sourceLogs.push({
      label: src.label || src.source,
      fetched: (items || []).length,
      newCandidates: newCount,
    });
  });

  // 2. Enrich unique unseen candidates via shared cache (concurrency 8)
  const candidates = [...candidateMap.values()];
  const detailed = await mapLimit(candidates, 8, async (cand) => {
    const full = await getAppDetailCached(cand.appId, { country: cand.country, lang: cleanLang });
    if (!full) return null;
    return normalizeTrendingApp(full, cand.sourceLabel, cand.country);
  });

  // 3. Apply recency, rating, and install filters
  const cutoffMs = safeDays > 0 ? Date.now() - safeDays * 86400 * 1000 : 0;
  const matched = detailed
    .filter(Boolean)
    .filter(app => {
      if (safeDays > 0) {
        const relMs = app.released ? new Date(app.released).getTime() : NaN;
        if (!Number.isFinite(relMs) || relMs < cutoffMs) return false;
      }
      if (safeMinRating > 0 && (app.score || 0) < safeMinRating) return false;
      if (safeMinInstalls > 0 && (app.minInstalls || app.maxInstalls || 0) < safeMinInstalls) return false;
      return true;
    })
    .sort((a, b) => (b.breakoutScore || 0) - (a.breakoutScore || 0));

  return {
    scannedCount: candidates.length,
    seenIdsAdded: candidates.map(c => c.appId),
    matchedCount: matched.length,
    apps: matched,
    sourceLogs,
  };
}

/**
 * Safe, bounded full discovery for legacy GET /api/trending-discovery callers.
 */
export async function runBoundedTrendingDiscovery({
  focus = 'utilities',
  depth = 'quick',
  country = 'us',
  daysBack = 90,
  minRating = 0,
  minInstalls = 0,
  maxResults = 6,
  lang = 'en',
} = {}) {
  const plan = buildTrendingPlan({ focus, depth, country });
  const seen = new Set();
  const allApps = [];

  for (let i = 0; i < plan.sources.length; i += 4) {
    const chunk = plan.sources.slice(i, i + 4);
    const res = await scanTrendingBatch({
      sources: chunk,
      daysBack,
      minRating,
      minInstalls,
      maxResults,
      lang,
      seenAppIds: [...seen],
    });
    for (const id of res.seenIdsAdded) seen.add(id);
    allApps.push(...res.apps);
  }

  allApps.sort((a, b) => (b.breakoutScore || 0) - (a.breakoutScore || 0));

  return {
    total: allApps.length,
    sources: {
      focus: plan.focus,
      depth: plan.depth,
      countries: plan.countries.length,
      countryScope: plan.countryScope,
      scans: plan.totalSources,
    },
    apps: allApps,
  };
}
