import gplay from 'google-play-scraper';
import { getAppDetailCached, getSuggestCached, scrapeSearchIdsCached, mapLimit } from './cache.js';

const asoCache = new Map();
const countryCompareCache = new Map();
const ASO_CACHE_TTL_MS = 18 * 60 * 1000; // 18 mins

export const COUNTRY_NAMES = {
  us: { name: 'United States', flag: '🇺🇸' },
  gb: { name: 'United Kingdom', flag: '🇬🇧' },
  in: { name: 'India', flag: '🇮🇳' },
  pk: { name: 'Pakistan', flag: '🇵🇰' },
  ca: { name: 'Canada', flag: '🇨🇦' },
  au: { name: 'Australia', flag: '🇦🇺' },
  de: { name: 'Germany', flag: '🇩🇪' },
  fr: { name: 'France', flag: '🇫🇷' },
  br: { name: 'Brazil', flag: '🇧🇷' },
  jp: { name: 'Japan', flag: '🇯🇵' },
  kr: { name: 'South Korea', flag: '🇰🇷' },
  sa: { name: 'Saudi Arabia', flag: '🇸🇦' },
  ae: { name: 'United Arab Emirates', flag: '🇦🇪' },
  tr: { name: 'Turkey', flag: '🇹🇷' },
  es: { name: 'Spain', flag: '🇪🇸' },
  it: { name: 'Italy', flag: '🇮🇹' },
  id: { name: 'Indonesia', flag: '🇮🇩' },
  mx: { name: 'Mexico', flag: '🇲🇽' },
};

const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'aren\'t', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'can\'t', 'cannot',
  'could', 'couldn\'t', 'did', 'didn\'t', 'do', 'does', 'doesn\'t', 'doing', 'don\'t', 'down', 'during', 'each',
  'few', 'for', 'from', 'further', 'had', 'hadn\'t', 'has', 'hasn\'t', 'have', 'haven\'t', 'having', 'he', 'he\'d',
  'he\'ll', 'he\'s', 'her', 'here', 'here\'s', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'how\'s', 'i',
  'i\'d', 'i\'ll', 'i\'m', 'i\'ve', 'if', 'in', 'into', 'is', 'isn\'t', 'it', 'it\'s', 'its', 'itself', 'let\'s',
  'me', 'more', 'most', 'mustn\'t', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or',
  'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'shan\'t', 'she', 'she\'d', 'she\'ll',
  'she\'s', 'should', 'shouldn\'t', 'so', 'some', 'such', 'than', 'that', 'that\'s', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'there\'s', 'these', 'they', 'they\'d', 'they\'ll', 'they\'re', 'they\'ve',
  'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'wasn\'t', 'we', 'we\'d', 'we\'ll',
  'we\'re', 'we\'ve', 'were', 'weren\'t', 'what', 'what\'s', 'when', 'when\'s', 'where', 'where\'s', 'which', 'while',
  'who', 'who\'s', 'whom', 'why', 'why\'s', 'with', 'won\'t', 'would', 'wouldn\'t', 'you', 'you\'d', 'you\'ll',
  'you\'re', 'you\'ve', 'your', 'yours', 'yourself', 'yourselves',
  // Common Play Store noise words
  'app', 'apps', 'application', 'android', 'google', 'play', 'download', 'free', 'best', 'new', 'latest',
  'update', 'version', 'phone', 'mobile', 'device', 'devices', 'features', 'support', 'supports', 'easy',
  'simple', 'fast', 'pro', 'click', 'tab', 'screen', 'use', 'user', 'users', 'online', 'offline', 'also',
  'make', 'just', 'like', 'one', 'get', 'using', 'allows', 'help', 'helps', 'need', 'want', 'time', 'way',
]);

function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function daysSince(val, nowMs) {
  if (!val) return null;
  const t = typeof val === 'number' ? val : new Date(val).getTime();
  if (!Number.isFinite(t) || isNaN(t)) return null;
  return Math.max(0, Math.round((nowMs - t) / (1000 * 60 * 60 * 24)));
}

/**
 * Classifies how well an app title matches a search keyword
 * Returns 'exact' | 'broad' | 'partial' | 'none'
 */
export function classifyTitleMatch(title, keyword) {
  if (!title || !keyword) return 'none';
  const cleanTitle = title.toLowerCase();
  const cleanKw = keyword.toLowerCase().trim();

  if (cleanTitle.includes(cleanKw)) return 'exact';

  const kwWords = tokenize(cleanKw);
  if (!kwWords.length) return 'none';

  const titleWords = new Set(tokenize(cleanTitle));
  const matchedCount = kwWords.filter(w => titleWords.has(w)).length;

  if (matchedCount === kwWords.length) return 'broad';
  if (matchedCount >= Math.ceil(kwWords.length / 2)) return 'partial';
  return 'none';
}

async function getSearchCandidates(term, { lang = 'en', country = 'us', num = 25 } = {}) {
  const scraperResults = await gplay.search({ term, lang, country, num }).catch(() => []);
  if (Array.isArray(scraperResults) && scraperResults.length) {
    return scraperResults.map(item => ({
      appId: item.appId,
      title: item.title,
      icon: item.icon,
      developer: item.developer,
      score: item.score,
      free: item.free,
      priceText: item.priceText,
      url: item.url,
    }));
  }

  const ids = await scrapeSearchIdsCached(term, { lang, country, num });
  return ids.map(appId => ({
    appId,
    url: `https://play.google.com/store/apps/details?id=${encodeURIComponent(appId)}`,
  }));
}

function computeVolumeMetadata(score) {
  if (score >= 82) {
    return { tier: 'Very High', searchesPerMonth: '250K – 1M+', color: 'green', dailySearchesAvg: 18000 };
  }
  if (score >= 65) {
    return { tier: 'High', searchesPerMonth: '75K – 250K', color: 'green', dailySearchesAvg: 5200 };
  }
  if (score >= 45) {
    return { tier: 'Moderate', searchesPerMonth: '20K – 75K', color: 'yellow', dailySearchesAvg: 1500 };
  }
  if (score >= 28) {
    return { tier: 'Low', searchesPerMonth: '5K – 20K', color: 'orange', dailySearchesAvg: 420 };
  }
  return { tier: 'Very Low', searchesPerMonth: '< 5K', color: 'gray', dailySearchesAvg: 100 };
}

function classifyOpportunity(volumeScore, difficultyScore, crackabilityScore = 50) {
  const oppScore = Math.round(
    Math.max(5, Math.min(99, volumeScore * 0.45 + (100 - difficultyScore) * 0.30 + crackabilityScore * 0.25))
  );

  let label = 'Moderate';
  let badgeClass = 'badge-yellow';
  let advice = 'Balanced keyword with moderate search demand and reachable competition.';

  if (crackabilityScore <= 18 && difficultyScore >= 65) {
    label = 'Red Ocean Wall';
    badgeClass = 'badge-red';
    advice = 'Dominated by 10M–100M+ incumbents with almost zero indie foothold. Target a narrower long-tail sub-niche instead.';
  } else if (volumeScore >= 52 && (difficultyScore <= 48 || crackabilityScore >= 65)) {
    label = 'Sweet Spot';
    badgeClass = 'badge-green';
    advice = 'Strong search volume with crackable Top 10 rankings. High-value primary title keyword!';
  } else if (volumeScore >= 40 && difficultyScore <= 62) {
    label = 'High Potential';
    badgeClass = 'badge-blue';
    advice = 'Healthy demand with beatable competitors. Differentiate on rating, speed, and exact-match title.';
  } else if (volumeScore >= 65 && difficultyScore >= 70) {
    label = 'High Competition';
    badgeClass = 'badge-orange';
    advice = 'Big search volume, but Top 5 is heavily defended. Pair with specific long-tail modifiers.';
  } else if (volumeScore < 45 && difficultyScore <= 38) {
    label = 'Low-Hanging Fruit';
    badgeClass = 'badge-green';
    advice = 'Easy to rank Top 5 quickly. Great for early organic traction or secondary title/short-description keyword.';
  } else if (volumeScore < 30 && difficultyScore <= 52) {
    label = 'Niche / Long-Tail';
    badgeClass = 'badge-gray';
    advice = 'Focused long-tail term. Ideal for short description and store listing body.';
  } else if (difficultyScore >= 60 && volumeScore < 35) {
    label = 'Low Opportunity';
    badgeClass = 'badge-red';
    advice = 'High competitive resistance with insufficient search volume. Not recommended.';
  }

  return { score: oppScore, label, badgeClass, advice };
}

function computeDownloadEstimates(dailySearchesAvg, crackabilityScore = 50) {
  // Scale down unrealistic CTR assumptions when mega-apps dominate above the fold
  const factor = crackabilityScore <= 20 ? 0.35 : crackabilityScore <= 45 ? 0.65 : 1.0;
  const eff = Math.max(40, Math.round(dailySearchesAvg * factor));
  return {
    rank1: {
      range: `${Math.max(5, Math.round(eff * 0.16)).toLocaleString()} – ${Math.max(12, Math.round(eff * 0.25)).toLocaleString()}`,
      share: '16–25%',
    },
    rank2_3: {
      range: `${Math.max(3, Math.round(eff * 0.07)).toLocaleString()} – ${Math.max(8, Math.round(eff * 0.13)).toLocaleString()}`,
      share: '7–13%',
    },
    rank4_5: {
      range: `${Math.max(2, Math.round(eff * 0.035)).toLocaleString()} – ${Math.max(5, Math.round(eff * 0.065)).toLocaleString()}`,
      share: '3.5–6.5%',
    },
    rank6_10: {
      range: `${Math.max(1, Math.round(eff * 0.012)).toLocaleString()} – ${Math.max(3, Math.round(eff * 0.03)).toLocaleString()}`,
      share: '1.2–3%',
    },
  };
}

function buildAsoRecommendations({ cleanKeyword, stats, difficulty, crackabilityScore, volumeScore }) {
  const tips = [];

  if (stats.exactMatches <= 3 && stats.totalRanked >= 5) {
    tips.push({
      type: 'win',
      title: 'Exact-Match Title Advantage',
      detail: `Only ${stats.exactMatches} of Top ${stats.totalRanked} apps use "${cleanKeyword}" verbatim in their title. Leading your 30-char title with the exact phrase gives an immediate ranking edge.`,
    });
  } else if (stats.exactMatches >= 7) {
    tips.push({
      type: 'warn',
      title: 'Crowded Exact-Match Titles',
      detail: `${stats.exactMatches} of Top ${stats.totalRanked} apps already target "${cleanKeyword}" in their title. Combine it with a differentiating modifier (e.g. "Offline", "No Ads", or specific format).`,
    });
  }

  if (stats.under100kCount >= 2) {
    tips.push({
      type: 'win',
      title: 'Proven Indie Foothold in Top 20',
      detail: `${stats.under100kCount} of Top ${stats.totalRanked} ranking apps have ≤100K installs — Google Play actively ranks smaller/newer apps here.`,
    });
  } else if (stats.over10mCount >= 4 && stats.under100kCount === 0) {
    tips.push({
      type: 'danger',
      title: 'Mega-App Wall Warning',
      detail: `${stats.over10mCount} of Top ${stats.totalRanked} apps have 10M+ installs and zero apps under 100K rank. Use a longer-tail sub-keyword from the suggestions list instead.`,
    });
  }

  if (stats.lowRatedCount >= 2) {
    tips.push({
      type: 'win',
      title: 'Rating / Quality Gap',
      detail: `${stats.lowRatedCount} Top ${stats.totalRanked} competitors are rated below 4.2★ (avg ${stats.avgRating}★). Shipping a fast 4.5★+ app can out-convert incumbents.`,
    });
  }

  if (stats.stale180Count >= 2) {
    tips.push({
      type: 'win',
      title: 'Stale Incumbents Detected',
      detail: `${stats.stale180Count} ranking apps haven't been updated in 6+ months. Freshness and Android 14/15 polish will help you overtake them.`,
    });
  }

  if (volumeScore < 35) {
    tips.push({
      type: 'warn',
      title: 'Supporting Metadata Keyword',
      detail: 'Search volume is modest — use this keyword in your Short Description (80 chars) or Long Description rather than spending your entire App Title on it.',
    });
  }

  if (!tips.length && crackabilityScore >= 50) {
    tips.push({
      type: 'win',
      title: 'Balanced Entry Point',
      detail: `Difficulty is ${difficulty.score}/100 with solid search visibility. Pair this primary keyword with 2–3 live long-tail suggestions in your Short Description.`,
    });
  }

  return tips.slice(0, 4);
}

/**
 * Analyzes a keyword for a specific country and language (uses shared cache + live long-tail probes)
 */
export async function analyzeKeyword(term, { country = 'us', lang = 'en', preloadedApps = null } = {}) {
  const cleanKeyword = String(term || '').trim();
  if (!cleanKeyword) {
    throw new Error('Keyword is required');
  }

  const c = String(country || 'us').trim().toLowerCase();
  const l = String(lang || 'en').trim().toLowerCase();
  const cacheKey = `kw:${cleanKeyword.toLowerCase()}:${c}:${l}`;
  const cached = asoCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < ASO_CACHE_TTL_MS) {
    return cached.data;
  }

  // 1. Live autocomplete probes + search candidates concurrently
  const prefix3 = cleanKeyword.slice(0, 3);
  const prefix5 = cleanKeyword.slice(0, 5);

  const [exactSuggestions, spacedSuggestions, prefix3Suggestions, prefix5Suggestions, modFreeSuggestions, searchCandidates] = await Promise.all([
    getSuggestCached(cleanKeyword, { lang: l, country: c }),
    getSuggestCached(`${cleanKeyword} `, { lang: l, country: c }),
    prefix3.length >= 2 ? getSuggestCached(prefix3, { lang: l, country: c }) : [],
    prefix5.length >= 4 ? getSuggestCached(prefix5, { lang: l, country: c }) : [],
    getSuggestCached(`${cleanKeyword} free`, { lang: l, country: c }),
    Array.isArray(preloadedApps) && preloadedApps.length >= 20
      ? Promise.resolve(preloadedApps)
      : getSearchCandidates(cleanKeyword, { lang: l, country: c, num: 25 }),
  ]);

  if (!searchCandidates || !searchCandidates.length) {
    return {
      keyword: cleanKeyword,
      country: c,
      lang: l,
      countryInfo: COUNTRY_NAMES[c] || { name: c.toUpperCase(), flag: '🌐' },
      volume: { score: 10, ...computeVolumeMetadata(10) },
      difficulty: { score: 10, label: 'Very Easy', color: 'green', titleDensity: 0, installsBarrier: 0, ratingBarrier: 0 },
      crackability: { score: 50, label: 'Unknown', color: 'gray' },
      opportunity: classifyOpportunity(10, 10, 50),
      downloadEstimates: computeDownloadEstimates(50, 50),
      rankedApps: [],
      suggestions: [],
      competitorKeywords: [],
      recommendations: [],
      stats: {
        totalRanked: 0, avgInstalls: 0, medianInstalls: 0, avgRating: 0,
        exactMatches: 0, broadMatches: 0, partialMatches: 0, noneMatches: 0,
        under100kCount: 0, under500kCount: 0, over10mCount: 0, stale180Count: 0, lowRatedCount: 0, newcomerWinners: 0,
      },
    };
  }

  // 2. Fetch full details for Top 20 using shared deduplicated cache (concurrency 8)
  const top20 = searchCandidates.slice(0, 20);
  const detailedApps = await mapLimit(top20, 8, async (candidate) => {
    // Reuse if preloaded already contains full detail fields
    if (candidate.minInstalls != null && candidate.updated != null && candidate.title) {
      return candidate;
    }
    const full = await getAppDetailCached(candidate.appId, { lang: l, country: c });
    if (full) {
      return {
        appId: candidate.appId,
        title: full.title || candidate.title || 'Unknown',
        developer: full.developer || candidate.developer || '—',
        icon: full.icon || candidate.icon || null,
        score: full.score != null ? parseFloat(Number(full.score).toFixed(2)) : (candidate.score || null),
        reviews: full.reviews || 0,
        minInstalls: full.minInstalls || 0,
        maxInstalls: full.maxInstalls || 0,
        installs: full.installs || null,
        free: full.free != null ? full.free : true,
        priceText: full.priceText || (full.free ? 'Free' : null),
        offersIAP: Boolean(full.offersIAP),
        adSupported: Boolean(full.adSupported),
        updated: full.updated || null,
        released: full.released || null,
        genre: full.genre || null,
        summary: full.summary || '',
        description: full.description || '',
        url: candidate.url || `https://play.google.com/store/apps/details?id=${encodeURIComponent(candidate.appId)}`,
      };
    }
    return {
      appId: candidate.appId,
      title: candidate.title || 'Unknown',
      developer: candidate.developer || '—',
      icon: candidate.icon || null,
      score: candidate.score || null,
      reviews: 0,
      minInstalls: 0,
      maxInstalls: 0,
      installs: null,
      free: true,
      priceText: 'Free',
      offersIAP: false,
      adSupported: false,
      updated: null,
      released: null,
      genre: null,
      summary: '',
      description: '',
      url: candidate.url || `https://play.google.com/store/apps/details?id=${encodeURIComponent(candidate.appId)}`,
    };
  });

  const validApps = detailedApps.filter(Boolean);
  const now = Date.now();

  // 3. Title Match breakdown + per-app velocity/staleness
  let exactMatchCount = 0;
  let broadMatchCount = 0;
  let partialMatchCount = 0;
  let noneMatchCount = 0;

  const rankedApps = validApps.map((app, index) => {
    const matchType = classifyTitleMatch(app.title, cleanKeyword);
    if (matchType === 'exact') exactMatchCount++;
    else if (matchType === 'broad') broadMatchCount++;
    else if (matchType === 'partial') partialMatchCount++;
    else noneMatchCount++;

    const daysSinceUpdate = daysSince(app.updated, now);
    const ageDays = daysSince(app.released, now);
    const installsNum = app.minInstalls || app.maxInstalls || 0;
    const estDailyVel = (installsNum >= 500 && ageDays && ageDays >= 14)
      ? Math.round((installsNum * 1.5) / ageDays)
      : null;

    return {
      rank: index + 1,
      appId: app.appId,
      title: app.title || 'Unknown',
      developer: app.developer || '—',
      icon: app.icon || null,
      score: app.score != null ? Number(app.score).toFixed(1) : '—',
      scoreNum: app.score != null ? Number(app.score) : 0,
      reviews: app.reviews || 0,
      installs: installsNum,
      installsText: app.installs || (app.minInstalls ? `${app.minInstalls.toLocaleString()}+` : '—'),
      free: app.free,
      priceText: app.priceText || (app.free ? 'Free' : null),
      offersIAP: app.offersIAP,
      adSupported: app.adSupported,
      updated: app.updated ? new Date(app.updated).toISOString().slice(0, 10) : null,
      released: app.released ? new Date(app.released).toISOString().slice(0, 10) : null,
      daysSinceUpdate,
      estDailyVel,
      matchType,
      summary: app.summary || '',
      description: app.description || '',
      url: app.url,
    };
  });

  // 4. Calculate Traffic Volume Score (0 - 100)
  const kwLower = cleanKeyword.toLowerCase();
  let suggestBonus = 25;
  if (prefix3Suggestions.some(s => s.toLowerCase() === kwLower || s.toLowerCase().startsWith(kwLower))) {
    suggestBonus = 95;
  } else if (prefix5Suggestions.some(s => s.toLowerCase() === kwLower || s.toLowerCase().startsWith(kwLower))) {
    suggestBonus = 84;
  } else if (exactSuggestions.length >= 4) {
    suggestBonus = 74;
  } else if (exactSuggestions.length > 0 || spacedSuggestions.length > 0) {
    suggestBonus = 60;
  }

  const sortedInstalls = rankedApps.map(a => a.installs || 0).sort((a, b) => a - b);
  const medianInstalls = sortedInstalls.length ? sortedInstalls[Math.floor(sortedInstalls.length / 2)] : 0;
  const maxInstalls = sortedInstalls.length ? sortedInstalls[sortedInstalls.length - 1] : 0;
  const avgInstalls = rankedApps.length
    ? rankedApps.reduce((acc, a) => acc + (a.installs || 0), 0) / rankedApps.length
    : 0;

  let installVolumeScore = 18;
  if (maxInstalls >= 50_000_000 || avgInstalls >= 20_000_000) installVolumeScore = 96;
  else if (maxInstalls >= 10_000_000 || avgInstalls >= 5_000_000) installVolumeScore = 86;
  else if (maxInstalls >= 1_000_000 || avgInstalls >= 500_000) installVolumeScore = 74;
  else if (maxInstalls >= 500_000) installVolumeScore = 64;
  else if (maxInstalls >= 100_000) installVolumeScore = 52;
  else if (maxInstalls >= 10_000) installVolumeScore = 36;

  const wordCount = cleanKeyword.split(/\s+/).length;
  const structureScore = wordCount === 1 ? 85 : wordCount === 2 ? 75 : wordCount === 3 ? 58 : 42;

  const volumeScore = Math.max(8, Math.min(99, Math.round(
    suggestBonus * 0.45 + installVolumeScore * 0.40 + structureScore * 0.15
  )));
  const volumeMeta = computeVolumeMetadata(volumeScore);

  // 5. Indie Foothold / SERP Crackability Stats
  // Display stats span all 20 returned apps; crackability scoring stays anchored on Top 5 + core Top 10
  // so small apps ranked #15–#20 don't falsely mark a red-ocean wall as crackable.
  const top5 = rankedApps.slice(0, 5);
  const coreTop10 = rankedApps.slice(0, 10);
  const under100kCount = rankedApps.filter(a => a.installs <= 100_000).length;
  const under500kCount = rankedApps.filter(a => a.installs <= 500_000).length;
  const over10mCount = rankedApps.filter(a => a.installs >= 10_000_000).length;
  const top5Under100k = top5.filter(a => a.installs <= 100_000).length;
  const top5Over10m = top5.filter(a => a.installs >= 10_000_000).length;
  const stale180Count = rankedApps.filter(a => a.daysSinceUpdate != null && a.daysSinceUpdate >= 180).length;
  const lowRatedCount = rankedApps.filter(a => a.scoreNum > 0 && a.scoreNum < 4.2).length;
  const newcomerWinners = rankedApps.filter(a => {
    const age = daysSince(a.released, now);
    return age != null && age <= 730 && a.installs >= 1000;
  }).length;

  const coreUnder100k = coreTop10.filter(a => a.installs <= 100_000).length;
  const coreUnder500k = coreTop10.filter(a => a.installs <= 500_000).length;
  const coreNewcomers = coreTop10.filter(a => {
    const age = daysSince(a.released, now);
    return age != null && age <= 730 && a.installs >= 1000;
  }).length;
  const coreInstallsSorted = coreTop10.map(a => a.installs || 0).sort((a, b) => a - b);
  const coreMedianInstalls = coreInstallsSorted.length ? coreInstallsSorted[Math.floor(coreInstallsSorted.length / 2)] : 0;

  let crackabilityScore = 25 + top5Under100k * 15 + coreUnder100k * 8 + coreUnder500k * 4 + coreNewcomers * 10 - top5Over10m * 14;
  if (coreMedianInstalls >= 10_000_000) crackabilityScore -= 22;
  else if (coreMedianInstalls >= 10_000 && coreMedianInstalls <= 1_000_000) crackabilityScore += 10;
  if (top5Over10m >= 4 && coreUnder100k === 0) crackabilityScore = Math.min(crackabilityScore, 10);
  crackabilityScore = Math.max(5, Math.min(99, Math.round(crackabilityScore)));

  const crackability = {
    score: crackabilityScore,
    label: crackabilityScore >= 65 ? 'Crackable (Indie Friendly)' : crackabilityScore >= 38 ? 'Moderate Entry' : 'Mega-App Wall',
    color: crackabilityScore >= 65 ? 'green' : crackabilityScore >= 38 ? 'yellow' : 'red',
  };

  // 6. Calculate Difficulty Score (0 - 100)
  const titleDensityScore = Math.round(
    ((exactMatchCount * 10 + broadMatchCount * 7 + partialMatchCount * 4) /
      Math.max(rankedApps.length * 10, 1)) * 100
  );

  let installsBarrierScore = 24;
  if (medianInstalls >= 10_000_000) installsBarrierScore = 95;
  else if (medianInstalls >= 1_000_000) installsBarrierScore = 80;
  else if (medianInstalls >= 500_000) installsBarrierScore = 66;
  else if (medianInstalls >= 100_000) installsBarrierScore = 50;
  else if (medianInstalls >= 10_000) installsBarrierScore = 34;

  const scoredApps = rankedApps.filter(a => a.scoreNum > 0);
  const avgRating = scoredApps.length
    ? scoredApps.reduce((acc, a) => acc + a.scoreNum, 0) / scoredApps.length
    : 4.0;
  const ratingBarrierScore = Math.round(Math.max(15, Math.min(100, (avgRating - 3.0) * 52)));

  const daysSinceUpdateList = rankedApps
    .map(a => (a.daysSinceUpdate != null ? a.daysSinceUpdate : 90));
  const avgDaysSinceUpdate = daysSinceUpdateList.length
    ? daysSinceUpdateList.reduce((acc, d) => acc + d, 0) / daysSinceUpdateList.length
    : 60;
  const updateBarrierScore = avgDaysSinceUpdate < 30 ? 85 : avgDaysSinceUpdate < 90 ? 62 : 35;

  const difficultyScore = Math.max(10, Math.min(99, Math.round(
    titleDensityScore * 0.35 +
    installsBarrierScore * 0.40 +
    ratingBarrierScore * 0.15 +
    updateBarrierScore * 0.10
  )));

  let difficultyLabel = 'Easy';
  let difficultyColor = 'green';
  if (difficultyScore >= 75) { difficultyLabel = 'Very Hard'; difficultyColor = 'red'; }
  else if (difficultyScore >= 55) { difficultyLabel = 'Competitive'; difficultyColor = 'orange'; }
  else if (difficultyScore >= 35) { difficultyLabel = 'Moderate'; difficultyColor = 'yellow'; }

  // 7. Opportunity & Realistic Download Estimates
  const opportunity = classifyOpportunity(volumeScore, difficultyScore, crackabilityScore);
  const downloadEstimates = computeDownloadEstimates(volumeMeta.dailySearchesAvg, crackabilityScore);

  // 8. Live Play Store Autocomplete Long-Tail Suggestions (prioritize authentic live hits)
  const liveSet = new Set(
    [...exactSuggestions, ...spacedSuggestions, ...prefix5Suggestions, ...modFreeSuggestions]
      .map(s => s.toLowerCase())
  );

  const liveSuggestions = [...new Set([
    ...exactSuggestions,
    ...spacedSuggestions,
    ...modFreeSuggestions,
    ...prefix5Suggestions,
  ])]
    .filter(s => s && s.toLowerCase() !== kwLower && s.length < 42)
    .slice(0, 12)
    .map(kw => {
      const lower = kw.toLowerCase();
      const inEarlyPrefix = prefix3Suggestions.some(p => p.toLowerCase() === lower) ||
        prefix5Suggestions.some(p => p.toLowerCase() === lower);
      const inExact = exactSuggestions.some(p => p.toLowerCase() === lower);
      const approxScore = Math.round(
        Math.max(18, Math.min(96, volumeScore * (inEarlyPrefix ? 0.94 : inExact ? 0.85 : 0.72)))
      );
      return {
        term: kw,
        trafficScore: approxScore,
        trafficTier: computeVolumeMetadata(approxScore).tier,
        isLive: liveSet.has(lower),
      };
    });

  // 9. Competitor Title & Summary Keyword Cloud (aggregated across Top 20)
  const compKwMap = new Map();
  for (const app of validApps) {
    const kws = extractMetadataKeywords({ title: app.title, summary: app.summary, description: '' });
    for (const k of kws.slice(0, 10)) {
      const key = k.term.toLowerCase();
      if (key === kwLower) continue;
      const prev = compKwMap.get(key) || { term: k.term, type: k.type, appsUsing: 0, weight: 0 };
      prev.appsUsing += 1;
      prev.weight += k.frequency;
      compKwMap.set(key, prev);
    }
  }
  const competitorKeywords = [...compKwMap.values()]
    .filter(k => k.appsUsing >= 2 || k.weight >= 4)
    .sort((a, b) => b.appsUsing - a.appsUsing || b.weight - a.weight)
    .slice(0, 16);

  const stats = {
    totalRanked: rankedApps.length,
    avgInstalls: Math.round(avgInstalls),
    medianInstalls,
    avgRating: parseFloat(avgRating.toFixed(2)),
    exactMatches: exactMatchCount,
    broadMatches: broadMatchCount,
    partialMatches: partialMatchCount,
    noneMatches: noneMatchCount,
    under100kCount,
    under500kCount,
    over10mCount,
    stale180Count,
    lowRatedCount,
    newcomerWinners,
  };

  const recommendations = buildAsoRecommendations({
    cleanKeyword,
    stats,
    difficulty: { score: difficultyScore, label: difficultyLabel },
    crackabilityScore,
    volumeScore,
  });

  const result = {
    keyword: cleanKeyword,
    country: c,
    lang: l,
    countryInfo: COUNTRY_NAMES[c] || { name: c.toUpperCase(), flag: '🌐' },
    volume: { score: volumeScore, ...volumeMeta },
    difficulty: {
      score: difficultyScore,
      label: difficultyLabel,
      color: difficultyColor,
      titleDensity: titleDensityScore,
      installsBarrier: installsBarrierScore,
      ratingBarrier: ratingBarrierScore,
    },
    crackability,
    opportunity,
    downloadEstimates,
    stats,
    rankedApps,
    suggestions: liveSuggestions,
    competitorKeywords,
    recommendations,
  };

  asoCache.set(cacheKey, { cachedAt: Date.now(), data: result });
  return result;
}

/**
 * Compares 2–50 keywords side-by-side in one storefront for fast bulk ASO keyword selection
 */
export async function compareKeywordsBatch(keywords, { country = 'us', lang = 'en' } = {}) {
  const cleanList = [...new Set(
    (Array.isArray(keywords) ? keywords : String(keywords || '').split(/[\n,;]+/))
      .map(k => String(k || '').trim())
      .filter(k => k.length >= 2)
  )].slice(0, 50);

  if (!cleanList.length) {
    throw new Error('Provide at least one keyword to compare');
  }

  const results = await mapLimit(cleanList, 4, async (kw) => {
    const data = await analyzeKeyword(kw, { country, lang });
    return {
      keyword: data.keyword,
      volumeScore: data.volume.score,
      volumeTier: data.volume.tier,
      searchesPerMonth: data.volume.searchesPerMonth,
      difficultyScore: data.difficulty.score,
      difficultyLabel: data.difficulty.label,
      crackabilityScore: data.crackability.score,
      crackabilityLabel: data.crackability.label,
      opportunityScore: data.opportunity.score,
      opportunityLabel: data.opportunity.label,
      badgeClass: data.opportunity.badgeClass,
      under100kCount: data.stats.under100kCount,
      totalRanked: data.stats.totalRanked,
      avgRating: data.stats.avgRating,
      stale180Count: data.stats.stale180Count,
      exactMatches: data.stats.exactMatches,
      topApp: data.rankedApps[0] || null,
    };
  });

  return {
    country,
    lang,
    countryInfo: COUNTRY_NAMES[country] || { name: country.toUpperCase(), flag: '🌐' },
    items: results.filter(Boolean).sort((a, b) => b.opportunityScore - a.opportunityScore),
  };
}

/**
 * Compares a keyword across top global storefronts (cached + enriched with Top-3 entry difficulty)
 */
export async function compareKeywordAcrossCountries(term, countryCodes = ['us', 'gb', 'de', 'in', 'pk', 'fr', 'br', 'jp']) {
  const cleanKeyword = String(term || '').trim();
  if (!cleanKeyword) throw new Error('Keyword is required');

  const cacheKey = `cc:${cleanKeyword.toLowerCase()}:${countryCodes.join(',')}`;
  const cached = countryCompareCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < ASO_CACHE_TTL_MS) {
    return cached.data;
  }

  const tasks = countryCodes.map(code => ({
    code,
    info: COUNTRY_NAMES[code] || { name: code.toUpperCase(), flag: '🌐' },
  }));

  const results = await mapLimit(tasks, 6, async ({ code, info }) => {
    try {
      const candidates = await getSearchCandidates(cleanKeyword, { country: code, lang: 'en', num: 3 });
      const top3Details = await mapLimit(candidates.slice(0, 3), 3, async (c) => {
        const detail = await getAppDetailCached(c.appId, { country: code, lang: 'en' });
        return detail || c;
      });
      const valid = top3Details.filter(Boolean);
      const first = valid[0] || null;
      const top3Under100k = valid.filter(a => (a.minInstalls || 0) <= 100_000).length;

      const topApp = first ? {
        appId: first.appId,
        title: first.title || 'App',
        developer: first.developer || '—',
        icon: first.icon || null,
        score: first.score != null ? Number(first.score).toFixed(1) : '—',
        minInstalls: first.minInstalls || 0,
        installsText: first.installs || (first.minInstalls ? `${first.minInstalls.toLocaleString()}+` : '—'),
        titleMatch: classifyTitleMatch(first.title, cleanKeyword),
      } : null;

      return {
        country: code,
        countryName: info.name,
        flag: info.flag,
        topApp,
        top3Under100k,
        entrySignal: top3Under100k >= 2 ? 'Easy' : top3Under100k === 1 ? 'Open' : 'Hard',
      };
    } catch {
      return {
        country: code,
        countryName: info.name,
        flag: info.flag,
        topApp: null,
        top3Under100k: 0,
        entrySignal: '—',
      };
    }
  });

  const clean = results.filter(Boolean);
  countryCompareCache.set(cacheKey, { cachedAt: Date.now(), data: clean });
  return clean;
}

/**
 * Extracts target keywords and n-grams from app title, summary, and description
 */
export function extractMetadataKeywords(app) {
  if (!app) return [];

  const textSources = [
    { text: app.title || '', weight: 4 },
    { text: app.summary || '', weight: 2 },
    { text: app.description || '', weight: 1 },
  ];

  const wordCounts = new Map();
  const bigramCounts = new Map();
  let totalWords = 0;

  for (const { text, weight } of textSources) {
    const rawTokens = tokenize(text);
    const validTokens = rawTokens.filter(t => t.length >= 3 && !STOP_WORDS.has(t));
    totalWords += validTokens.length;

    for (let i = 0; i < validTokens.length; i++) {
      const w = validTokens[i];
      wordCounts.set(w, (wordCounts.get(w) || 0) + weight);

      if (i < validTokens.length - 1) {
        const next = validTokens[i + 1];
        if (!STOP_WORDS.has(next)) {
          const bigram = `${w} ${next}`;
          bigramCounts.set(bigram, (bigramCounts.get(bigram) || 0) + weight);
        }
      }
    }
  }

  const results = [];
  for (const [word, count] of wordCounts.entries()) {
    if (count >= 2) {
      results.push({
        term: word,
        type: 'single',
        frequency: count,
        density: totalWords > 0 ? ((count / totalWords) * 100).toFixed(1) + '%' : '0%',
      });
    }
  }

  for (const [phrase, count] of bigramCounts.entries()) {
    if (count >= 2) {
      results.push({
        term: phrase,
        type: 'phrase',
        frequency: count,
        density: totalWords > 0 ? ((count / totalWords) * 100).toFixed(1) + '%' : '0%',
      });
    }
  }

  return results
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 25);
}
