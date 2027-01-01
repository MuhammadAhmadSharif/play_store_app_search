import gplay from 'google-play-scraper';
import {
  getAppDetailCached,
  getSuggestCached,
  scrapeSearchIdsCached,
  getDataSafetyCached,
  getPermissionsCached,
  searchAppStoreCached,
  mapLimit,
} from './cache.js';
import { classifyTitleMatch, extractMetadataKeywords, COUNTRY_NAMES } from './aso.js';
import { evaluateIdeaNiche } from './ideaEngine.js';

const LOCALIZATION_MARKETS = [
  { country: 'us', lang: 'en', name: 'United States', langName: 'English', flag: '🇺🇸' },
  { country: 'de', lang: 'de', name: 'Germany', langName: 'German', flag: '🇩🇪' },
  { country: 'fr', lang: 'fr', name: 'France', langName: 'French', flag: '🇫🇷' },
  { country: 'es', lang: 'es', name: 'Spain', langName: 'Spanish', flag: '🇪🇸' },
  { country: 'br', lang: 'pt', name: 'Brazil', langName: 'Portuguese', flag: '🇧🇷' },
  { country: 'mx', lang: 'es', name: 'Mexico', langName: 'Spanish', flag: '🇲🇽' },
  { country: 'it', lang: 'it', name: 'Italy', langName: 'Italian', flag: '🇮🇹' },
  { country: 'tr', lang: 'tr', name: 'Turkey', langName: 'Turkish', flag: '🇹🇷' },
  { country: 'id', lang: 'id', name: 'Indonesia', langName: 'Indonesian', flag: '🇮🇩' },
  { country: 'sa', lang: 'ar', name: 'Saudi Arabia', langName: 'Arabic', flag: '🇸🇦' },
  { country: 'jp', lang: 'ja', name: 'Japan', langName: 'Japanese', flag: '🇯🇵' },
  { country: 'gb', lang: 'en', name: 'United Kingdom', langName: 'English', flag: '🇬🇧' },
];

async function getRankedPackageIds(term, { country = 'us', lang = 'en', num = 50 } = {}) {
  const scraperRes = await gplay.search({ term, country, lang, num }).catch(() => []);
  if (Array.isArray(scraperRes) && scraperRes.length) {
    return scraperRes.map(item => ({
      appId: item.appId,
      title: item.title || '',
      developer: item.developer || '',
      icon: item.icon || null,
      score: item.score || 0,
    }));
  }
  const ids = await scrapeSearchIdsCached(term, { country, lang, num });
  return ids.map(appId => ({ appId, title: '', developer: '', icon: null, score: 0 }));
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countKeywordOccurrences(text, keyword) {
  if (!text || !keyword) return 0;
  const cleanKw = String(keyword).trim().toLowerCase();
  if (!cleanKw) return 0;
  const rx = new RegExp(`\\b${escapeRegex(cleanKw)}\\b`, 'gi');
  const matches = String(text).match(rx);
  return matches ? matches.length : 0;
}

/**
 * 1. KEYWORD RANK TRACKER
 * Checks exact 1-based Play Store rank (Top 50) for a target appId across multiple keywords.
 */
export async function checkAppKeywordRanks({ appId, keywords, country = 'us', lang = 'en' } = {}) {
  const cleanAppId = String(appId || '').trim();
  if (!cleanAppId) throw new Error('App package ID (appId) is required');

  const kwList = [...new Set(
    (Array.isArray(keywords) ? keywords : String(keywords || '').split(/[\n,]+/))
      .map(k => String(k || '').trim())
      .filter(k => k.length >= 2)
  )].slice(0, 20);

  if (!kwList.length) throw new Error('At least one keyword is required');

  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  // Fetch target app detail + check ranks concurrently
  const [appDetail, ranks] = await Promise.all([
    getAppDetailCached(cleanAppId, { country: c, lang: l }),
    mapLimit(kwList, 4, async (kw) => {
      const candidates = await getRankedPackageIds(kw, { country: c, lang: l, num: 50 });
      const idx = candidates.findIndex(item => item.appId.toLowerCase() === cleanAppId.toLowerCase());
      const rank = idx >= 0 ? idx + 1 : null;

      // Enrich #1 leader for quick context
      const leaderId = candidates[0]?.appId || null;
      const leaderDetail = leaderId ? await getAppDetailCached(leaderId, { country: c, lang: l }) : null;

      return {
        keyword: kw,
        rank,
        inTop10: rank != null && rank <= 10,
        inTop50: rank != null,
        totalChecked: candidates.length,
        leader: leaderDetail ? {
          appId: leaderDetail.appId,
          title: leaderDetail.title,
          installsText: leaderDetail.installs || (leaderDetail.minInstalls ? `${leaderDetail.minInstalls.toLocaleString()}+` : '—'),
          score: leaderDetail.score != null ? Number(leaderDetail.score).toFixed(1) : '—',
        } : (candidates[0] ? { appId: candidates[0].appId, title: candidates[0].title || candidates[0].appId, installsText: '—', score: '—' } : null),
      };
    }),
  ]);

  const validRanks = ranks.filter(Boolean);
  const rankedCount = validRanks.filter(r => r.rank != null).length;
  const top10Count = validRanks.filter(r => r.inTop10).length;
  const bestRank = validRanks.filter(r => r.rank != null).reduce((min, r) => Math.min(min, r.rank), Infinity);

  return {
    appId: cleanAppId,
    app: appDetail ? {
      appId: appDetail.appId,
      title: appDetail.title,
      developer: appDetail.developer,
      icon: appDetail.icon,
      score: appDetail.score != null ? parseFloat(Number(appDetail.score).toFixed(2)) : null,
      installs: appDetail.installs,
      minInstalls: appDetail.minInstalls || 0,
    } : null,
    country: c,
    lang: l,
    checkedAt: new Date().toISOString(),
    summary: {
      totalKeywords: validRanks.length,
      rankedCount,
      top10Count,
      bestRank: Number.isFinite(bestRank) ? bestRank : null,
    },
    ranks: validRanks,
  };
}

/**
 * 2. PLAY STORE LISTING OPTIMIZER & KEYWORD DENSITY AUDITOR
 */
export async function auditStoreListing({
  title = '',
  shortDesc = '',
  fullDesc = '',
  keywords = [],
  competitorKeyword = '',
  country = 'us',
  lang = 'en',
} = {}) {
  const cleanTitle = String(title || '').trim();
  const cleanShort = String(shortDesc || '').trim();
  const cleanFull = String(fullDesc || '').trim();
  const kwList = [...new Set(
    (Array.isArray(keywords) ? keywords : String(keywords || '').split(/[\n,]+/))
      .map(k => String(k || '').trim())
      .filter(k => k.length >= 2)
  )].slice(0, 20);

  const combinedText = `${cleanTitle}\n${cleanShort}\n${cleanFull}`;
  const fullWords = cleanFull.split(/\s+/).filter(Boolean);
  const totalWords = fullWords.length;

  const titleChars = cleanTitle.length;
  const shortChars = cleanShort.length;
  const fullChars = cleanFull.length;

  // Per-keyword placement & density analysis
  const keywordAudit = kwList.map(kw => {
    const inTitle = countKeywordOccurrences(cleanTitle, kw);
    const inShort = countKeywordOccurrences(cleanShort, kw);
    const inFull = countKeywordOccurrences(cleanFull, kw);
    const totalHits = inTitle + inShort + inFull;
    const kwWordCount = kw.split(/\s+/).filter(Boolean).length;
    const densityPct = totalWords > 0
      ? parseFloat((((inFull * kwWordCount) / totalWords) * 100).toFixed(2))
      : 0;

    let status = 'missing';
    let advice = 'Add this keyword to your Short Description or Full Description.';
    if (totalHits === 0) {
      status = 'missing';
      advice = 'Not found anywhere in your listing.';
    } else if (densityPct > 4.5 || inFull >= 10) {
      status = 'stuffing';
      advice = 'Over-repeated (>4.5% density) — reduce occurrences to avoid Google Play spam filters.';
    } else if (inTitle > 0 || (inShort > 0 && inFull >= 2) || (densityPct >= 1.2 && densityPct <= 4.0)) {
      status = 'optimal';
      advice = 'Strong placement and natural density.';
    } else {
      status = 'low';
      advice = 'Present, but consider repeating 2–4x naturally in the Full Description or adding to Short Desc.';
    }

    return {
      keyword: kw,
      inTitle,
      inShort,
      inFull,
      totalHits,
      densityPct,
      status,
      advice,
    };
  });

  // Structural & Play Store best-practice checks
  const checks = [];
  let score = 40;

  if (titleChars === 0) {
    checks.push({ type: 'danger', label: 'App Title is empty', detail: 'Play Store Title is the #1 highest-weight ASO ranking field (max 30 chars).' });
    score -= 20;
  } else if (titleChars > 30) {
    checks.push({ type: 'danger', label: `Title exceeds 30-char limit (${titleChars}/30)`, detail: 'Google Play strictly rejects titles longer than 30 characters.' });
    score -= 15;
  } else if (titleChars < 18) {
    checks.push({ type: 'warn', label: `Under-utilized Title (${titleChars}/30 chars)`, detail: 'Use 24–30 characters to fit your primary keyword + 1 high-value modifier.' });
    score += 5;
  } else {
    checks.push({ type: 'win', label: `Optimal Title length (${titleChars}/30 chars)`, detail: 'Maximizes prime ASO keyword real estate without exceeding Play limits.' });
    score += 15;
  }

  if (shortChars === 0) {
    checks.push({ type: 'warn', label: 'Short Description is empty', detail: 'Add a benefit-driven 65–80 character hook containing your secondary keywords.' });
  } else if (shortChars > 80) {
    checks.push({ type: 'danger', label: `Short Description exceeds 80-char limit (${shortChars}/80)`, detail: 'Trim to ≤ 80 characters.' });
    score -= 10;
  } else if (shortChars >= 55) {
    checks.push({ type: 'win', label: `Strong Short Description length (${shortChars}/80 chars)`, detail: 'Good coverage of the second-highest weighted text field.' });
    score += 12;
  } else {
    checks.push({ type: 'warn', label: `Short Description can be richer (${shortChars}/80 chars)`, detail: 'You have room for another secondary keyword or clear user benefit.' });
    score += 6;
  }

  if (fullChars > 4000) {
    checks.push({ type: 'danger', label: `Full Description exceeds 4,000-char limit (${fullChars}/4000)`, detail: 'Shorten to stay within Google Play limits.' });
    score -= 10;
  } else if (fullChars < 600) {
    checks.push({ type: 'warn', label: `Full Description is thin (${fullChars} chars)`, detail: 'Aim for 1,500–3,200 chars with bullet points so Google Play indexes long-tail queries.' });
  } else {
    checks.push({ type: 'win', label: `Rich Full Description (${fullChars}/4000 chars · ${totalWords} words)`, detail: 'Healthy depth for Google Play semantic & long-tail indexing.' });
    score += 12;
  }

  // Formatting / readability check
  const hasBullets = /[•\-✓✔★▪▸]|^\s*\d+\./m.test(cleanFull);
  if (cleanFull && hasBullets) {
    checks.push({ type: 'win', label: 'Scannable formatting detected', detail: 'Bullet lists improve store page readability and install conversion rate.' });
    score += 6;
  } else if (cleanFull) {
    checks.push({ type: 'warn', label: 'Add bullet points & short sections', detail: 'Mobile users skim descriptions — break features into clean bullet lists.' });
  }

  // Keyword coverage scoring
  if (kwList.length) {
    const covered = keywordAudit.filter(k => k.totalHits > 0).length;
    const inTitleCount = keywordAudit.filter(k => k.inTitle > 0).length;
    const stuffed = keywordAudit.filter(k => k.status === 'stuffing').length;

    const covRatio = covered / kwList.length;
    score += Math.round(covRatio * 20);
    if (inTitleCount > 0) score += 8;
    if (stuffed > 0) {
      score -= stuffed * 8;
      checks.push({ type: 'danger', label: `Keyword stuffing risk on ${stuffed} term(s)`, detail: 'Keep each keyword under ~4% density so Google Play does not penalize your listing.' });
    }
    if (inTitleCount === 0 && cleanTitle) {
      checks.push({ type: 'warn', label: 'Primary target keyword missing from Title', detail: `None of your target keywords appear verbatim in "${cleanTitle}".` });
    }
  }

  // Check forbidden hype/policy spam words in Title/Short
  const hypeMatch = `${cleanTitle} ${cleanShort}`.match(/\b(#1|best app|top free|100% free|free download|install now)\b/i);
  if (hypeMatch) {
    checks.push({ type: 'danger', label: `Google Play policy warning: "${hypeMatch[0]}"`, detail: 'Google Play metadata policy prohibits promotional claims like "#1", "Best", or "Free download" in Title/Short Description.' });
    score -= 10;
  }

  score = Math.max(5, Math.min(100, score));

  // Optional live competitor benchmark for a target keyword
  let competitorBenchmark = null;
  const cleanCompKw = String(competitorKeyword || '').trim();
  if (cleanCompKw) {
    const c = String(country || 'us').toLowerCase();
    const l = String(lang || 'en').toLowerCase();
    const ids = (await getRankedPackageIds(cleanCompKw, { country: c, lang: l, num: 5 })).slice(0, 3);
    const compApps = (await mapLimit(ids, 3, item => getAppDetailCached(item.appId, { country: c, lang: l }))).filter(Boolean);

    if (compApps.length) {
      // Find top keywords competitors use that are missing from user's draft
      const compTermCounts = new Map();
      for (const app of compApps) {
        for (const k of extractMetadataKeywords(app).slice(0, 12)) {
          const key = k.term.toLowerCase();
          compTermCounts.set(key, (compTermCounts.get(key) || 0) + 1);
        }
      }
      const missingFromDraft = [...compTermCounts.entries()]
        .filter(([term]) => countKeywordOccurrences(combinedText, term) === 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([term, count]) => ({ term, competitorsUsing: count }));

      competitorBenchmark = {
        keyword: cleanCompKw,
        avgTitleLen: Math.round(compApps.reduce((s, a) => s + (a.title || '').length, 0) / compApps.length),
        avgDescLen: Math.round(compApps.reduce((s, a) => s + (a.description || '').length, 0) / compApps.length),
        competitors: compApps.map(a => ({
          appId: a.appId,
          title: a.title,
          titleLen: (a.title || '').length,
          summary: a.summary || '',
          descLen: (a.description || '').length,
          installs: a.installs || '—',
          score: a.score != null ? Number(a.score).toFixed(1) : '—',
        })),
        missingFromDraft,
      };
    }
  }

  return {
    score,
    grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D',
    limits: {
      title: { chars: titleChars, max: 30, ok: titleChars > 0 && titleChars <= 30 },
      shortDesc: { chars: shortChars, max: 80, ok: shortChars > 0 && shortChars <= 80 },
      fullDesc: { chars: fullChars, max: 4000, words: totalWords, ok: fullChars >= 600 && fullChars <= 4000 },
    },
    keywordAudit,
    checks,
    competitorBenchmark,
  };
}

/**
 * 3. VISUAL STOREFRONT & SCREENSHOT COMPARATOR (CTR / Creative Research)
 */
export async function fetchVisualComparator(term, { country = 'us', lang = 'en', num = 20 } = {}) {
  const clean = String(term || '').trim();
  if (!clean) throw new Error('Keyword is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const lim = Math.min(Math.max(parseInt(num, 10) || 20, 4), 25);

  const candidates = (await getRankedPackageIds(clean, { country: c, lang: l, num: lim })).slice(0, lim);
  const details = await mapLimit(candidates, 8, item => getAppDetailCached(item.appId, { country: c, lang: l }));

  const apps = details.filter(Boolean).map((raw, idx) => {
    const screenshots = Array.isArray(raw.screenshots)
      ? raw.screenshots.map(s => (typeof s === 'string' ? s : s?.url || null)).filter(Boolean).slice(0, 5)
      : [];
    return {
      rank: idx + 1,
      appId: raw.appId,
      title: raw.title || 'Unknown',
      titleLen: (raw.title || '').length,
      developer: raw.developer || '—',
      icon: raw.icon || null,
      score: raw.score != null ? Number(raw.score).toFixed(1) : '—',
      installsText: raw.installs || (raw.minInstalls ? `${raw.minInstalls.toLocaleString()}+` : '—'),
      minInstalls: raw.minInstalls || 0,
      summary: raw.summary || '',
      free: raw.free !== false,
      offersIAP: Boolean(raw.offersIAP),
      adSupported: Boolean(raw.adSupported),
      screenshots,
      url: raw.url,
    };
  });

  const avgScreenshots = apps.length
    ? +(apps.reduce((s, a) => s + a.screenshots.length, 0) / apps.length).toFixed(1)
    : 0;
  const avgTitleLen = apps.length
    ? Math.round(apps.reduce((s, a) => s + a.titleLen, 0) / apps.length)
    : 0;

  return {
    keyword: clean,
    country: c,
    lang: l,
    countryInfo: COUNTRY_NAMES[c] || { name: c.toUpperCase(), flag: '🌐' },
    summary: { total: apps.length, avgScreenshots, avgTitleLen },
    apps,
  };
}

/**
 * 4. LOCALIZATION OPPORTUNITY FINDER (12 Native Markets)
 */
export async function analyzeLocalizationOpportunities(term, { markets = null } = {}) {
  const clean = String(term || '').trim();
  if (!clean) throw new Error('Keyword is required');

  const selectedMarkets = Array.isArray(markets) && markets.length
    ? LOCALIZATION_MARKETS.filter(m => markets.includes(m.country))
    : LOCALIZATION_MARKETS;

  const kwLower = clean.toLowerCase();

  const results = await mapLimit(selectedMarkets, 4, async (m) => {
    const [suggests, candidates] = await Promise.all([
      getSuggestCached(clean, { country: m.country, lang: m.lang }),
      getRankedPackageIds(clean, { country: m.country, lang: m.lang, num: 5 }),
    ]);

    const top5 = (await mapLimit(candidates.slice(0, 5), 5, item =>
      getAppDetailCached(item.appId, { country: m.country, lang: m.lang })
    )).filter(Boolean);

    const installs = top5.map(a => a.minInstalls || 0);
    const maxInstalls = installs.length ? Math.max(...installs) : 0;
    const under100k = top5.filter(a => (a.minInstalls || 0) <= 100_000).length;
    const rated = top5.filter(a => (a.score || 0) > 0);
    const avgRating = rated.length ? +(rated.reduce((s, a) => s + a.score, 0) / rated.length).toFixed(2) : 0;

    // For non-English markets, check how many Top 5 apps still use raw English title (unlocalized gap!)
    const isNonEnglish = m.lang !== 'en';
    const unlocalizedCount = isNonEnglish
      ? top5.filter(a => (a.title || '').toLowerCase().includes(kwLower)).length
      : 0;
    const exactMatchCount = top5.filter(a => classifyTitleMatch(a.title, clean) === 'exact').length;

    // Localization Priority Score (0–100)
    let priorityScore = 25;
    if (suggests.length >= 4) priorityScore += 22;
    else if (suggests.length >= 2) priorityScore += 14;
    if (maxInstalls >= 1_000_000) priorityScore += 18;
    else if (maxInstalls >= 100_000) priorityScore += 12;
    else if (maxInstalls < 10_000) priorityScore -= 15;

    priorityScore += under100k * 10;
    if (isNonEnglish && unlocalizedCount >= 2) priorityScore += 14; // Competitors didn't localize!
    if (avgRating > 0 && avgRating < 4.2) priorityScore += 10;
    priorityScore = Math.max(5, Math.min(99, Math.round(priorityScore)));

    const priorityLabel = priorityScore >= 72
      ? 'High Priority'
      : priorityScore >= 52
      ? 'Good Target'
      : 'Lower Priority';

    return {
      country: m.country,
      lang: m.lang,
      countryName: m.name,
      langName: m.langName,
      flag: m.flag,
      priorityScore,
      priorityLabel,
      badgeClass: priorityScore >= 72 ? 'badge-green' : priorityScore >= 52 ? 'badge-blue' : 'badge-gray',
      suggestCount: suggests.length,
      sampleSuggests: suggests.slice(0, 3),
      under100kTop5: under100k,
      maxInstalls,
      avgRating,
      exactMatchCount,
      unlocalizedCount,
      topApp: top5[0] ? {
        appId: top5[0].appId,
        title: top5[0].title,
        installsText: top5[0].installs || '—',
        score: top5[0].score != null ? Number(top5[0].score).toFixed(1) : '—',
      } : null,
      tip: isNonEnglish && unlocalizedCount >= 2
        ? `${unlocalizedCount}/5 top apps still use English titles — localizing into ${m.langName} can win fast.`
        : under100k >= 2
        ? `${under100k}/5 top apps are ≤100K installs — penetrable market.`
        : 'Competitive top slots; localize description & screenshots for conversion lift.',
    };
  });

  const sorted = results.filter(Boolean).sort((a, b) => b.priorityScore - a.priorityScore);
  return {
    keyword: clean,
    totalMarkets: sorted.length,
    topRecommended: sorted.filter(m => m.lang !== 'en').slice(0, 3).map(m => `${m.flag} ${m.langName} (${m.countryName})`),
    markets: sorted,
  };
}

/**
 * 5. COMPETITOR KEYWORD GAP ("STEAL MISSING KEYWORDS")
 */
export async function analyzeKeywordGap({ myAppId, competitorAppIds = [], country = 'us', lang = 'en' } = {}) {
  const cleanMyId = String(myAppId || '').trim();
  const compIds = [...new Set(
    (Array.isArray(competitorAppIds) ? competitorAppIds : String(competitorAppIds || '').split(/[\n,]+/))
      .map(s => String(s || '').trim())
      .filter(s => s && s.toLowerCase() !== cleanMyId.toLowerCase())
  )].slice(0, 3);

  if (!cleanMyId) throw new Error('Your app package ID is required');
  if (!compIds.length) throw new Error('Provide 1–3 competitor package IDs');

  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const [myApp, ...compAppsRaw] = await Promise.all([
    getAppDetailCached(cleanMyId, { country: c, lang: l }),
    ...compIds.map(id => getAppDetailCached(id, { country: c, lang: l })),
  ]);

  if (!myApp) throw new Error(`Could not find your app "${cleanMyId}" on Play Store`);
  const compApps = compAppsRaw.filter(Boolean);
  if (!compApps.length) throw new Error('Could not load any of the specified competitor apps');

  const myTextLower = `${myApp.title || ''} ${myApp.summary || ''} ${myApp.description || ''}`.toLowerCase();
  const myTitleLower = (myApp.title || '').toLowerCase();

  // Harvest weighted keywords & phrases from competitors
  const termPool = new Map();
  for (const comp of compApps) {
    const extracted = extractMetadataKeywords(comp);
    for (const item of extracted) {
      const term = item.term.toLowerCase();
      if (term.length < 4) continue;
      // Prefer 2-word phrases (higher ASO intent) + strong single words
      const boost = item.type === 'phrase' ? 2.2 : 1.0;
      const prev = termPool.get(term) || { term, type: item.type, score: 0, compsUsing: 0 };
      prev.score += item.frequency * boost;
      prev.compsUsing += 1;
      termPool.set(term, prev);
    }
  }

  // Pick top 10 candidate terms competitors use that aren't in myApp's title yet
  const candidates = [...termPool.values()]
    .filter(t => !myTitleLower.includes(t.term))
    .sort((a, b) => (b.compsUsing - a.compsUsing) || (b.score - a.score))
    .slice(0, 10);

  // Check actual live Play Store rank of myApp vs competitors for each candidate keyword
  const gapResults = await mapLimit(candidates, 4, async (cand) => {
    const ranked = await getRankedPackageIds(cand.term, { country: c, lang: l, num: 40 });
    const myIdx = ranked.findIndex(r => r.appId.toLowerCase() === cleanMyId.toLowerCase());
    const myRank = myIdx >= 0 ? myIdx + 1 : null;

    const compRanks = compApps.map(comp => {
      const ci = ranked.findIndex(r => r.appId.toLowerCase() === comp.appId.toLowerCase());
      return {
        appId: comp.appId,
        title: comp.title,
        rank: ci >= 0 ? ci + 1 : null,
      };
    });

    const bestCompRank = compRanks
      .filter(r => r.rank != null)
      .reduce((min, r) => Math.min(min, r.rank), Infinity);

    const inMyDescription = myTextLower.includes(cand.term);
    let gapType = 'watch';
    if (Number.isFinite(bestCompRank) && bestCompRank <= 15 && (myRank == null || myRank > bestCompRank + 8)) {
      gapType = 'high_gap';
    } else if (!inMyDescription && cand.compsUsing >= 2) {
      gapType = 'metadata_gap';
    }

    return {
      keyword: cand.term,
      type: cand.type,
      compsUsing: cand.compsUsing,
      myRank,
      bestCompRank: Number.isFinite(bestCompRank) ? bestCompRank : null,
      compRanks,
      inMyDescription,
      gapType,
    };
  });

  const sortedGaps = gapResults.filter(Boolean).sort((a, b) => {
    const rankScore = (g) => (g.gapType === 'high_gap' ? 100 : g.gapType === 'metadata_gap' ? 60 : 20) + (g.bestCompRank ? (40 - g.bestCompRank) : 0);
    return rankScore(b) - rankScore(a);
  });

  return {
    country: c,
    lang: l,
    myApp: {
      appId: myApp.appId,
      title: myApp.title,
      icon: myApp.icon,
      installs: myApp.installs,
      score: myApp.score,
    },
    competitors: compApps.map(a => ({
      appId: a.appId,
      title: a.title,
      icon: a.icon,
      installs: a.installs,
      score: a.score,
    })),
    highGapCount: sortedGaps.filter(g => g.gapType === 'high_gap').length,
    gaps: sortedGaps,
  };
}

/**
 * 6. PRIVACY, DATA SAFETY & PERMISSIONS COMPARATOR
 */
export async function comparePrivacyAndPermissions({ keyword = '', appIds = [], country = 'us', lang = 'en', num = 20 } = {}) {
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const lim = Math.min(Math.max(parseInt(num, 10) || 20, 1), 25);

  let targetIds = (Array.isArray(appIds) ? appIds : String(appIds || '').split(/[\n,]+/))
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .slice(0, lim);

  const cleanKw = String(keyword || '').trim();
  if (!targetIds.length && cleanKw) {
    const cands = await getRankedPackageIds(cleanKw, { country: c, lang: l, num: Math.max(lim + 4, 24) });
    targetIds = cands.slice(0, lim).map(x => x.appId);
  }

  if (!targetIds.length) {
    throw new Error('Provide either a keyword or comma-separated appIds');
  }

  const rows = await mapLimit(targetIds, 6, async (appId) => {
    const [detail, dataSafety, permissions] = await Promise.all([
      getAppDetailCached(appId, { country: c, lang: l }),
      getDataSafetyCached(appId, { lang: l }),
      getPermissionsCached(appId, { lang: l }),
    ]);
    if (!detail) return null;

    const sharedCount = Array.isArray(dataSafety?.sharedData) ? dataSafety.sharedData.length : 0;
    const collectedCount = Array.isArray(dataSafety?.collectedData) ? dataSafety.collectedData.length : 0;
    const securityPractices = Array.isArray(dataSafety?.securityPractices) ? dataSafety.securityPractices : [];
    const permList = Array.isArray(permissions) ? permissions : [];

    // Privacy friendliness score (higher = cleaner/more private)
    const privacyScore = Math.max(
      10,
      Math.min(100, 100 - sharedCount * 10 - collectedCount * 6 - Math.max(0, permList.length - 8) * 2)
    );

    return {
      appId: detail.appId,
      title: detail.title,
      developer: detail.developer,
      icon: detail.icon,
      installsText: detail.installs || '—',
      score: detail.score != null ? Number(detail.score).toFixed(1) : '—',
      adSupported: Boolean(detail.adSupported),
      sharedCount,
      collectedCount,
      sharedTypes: (dataSafety?.sharedData || []).slice(0, 5).map(d => d.type || d.data).filter(Boolean),
      collectedTypes: (dataSafety?.collectedData || []).slice(0, 5).map(d => d.type || d.data).filter(Boolean),
      securityCount: securityPractices.length,
      permissionsCount: permList.length,
      samplePermissions: permList.slice(0, 8).map(p => p.permission || String(p)),
      privacyScore,
    };
  });

  const valid = rows.filter(Boolean);
  const heavyTrackers = valid.filter(r => r.sharedCount + r.collectedCount >= 4).length;

  return {
    keyword: cleanKw || null,
    country: c,
    apps: valid,
    positioningTip: heavyTrackers >= 2
      ? `${heavyTrackers} of ${valid.length} competitors collect/share substantial user data. Marketing your app as "100% Offline · Zero Data Collected" is a strong Play Store conversion differentiator!`
      : 'Competitors are relatively lightweight on data collection — emphasize speed, UX, and clean monetization.',
  };
}

/**
 * 7. CROSS-PLATFORM: GOOGLE PLAY vs APPLE iOS APP STORE VALIDATOR
 */
export async function comparePlayVsIos(term, { country = 'us', lang = 'en' } = {}) {
  const clean = String(term || '').trim();
  if (!clean) throw new Error('Keyword is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const [playEval, iosApps] = await Promise.all([
    evaluateIdeaNiche(clean, { country: c, lang: l }),
    searchAppStoreCached(clean, { country: c, limit: 20 }),
  ]);

  // Display stats span all returned iOS apps (up to 20)
  const iosRated = iosApps.filter(a => a.score > 0);
  const iosAvgRating = iosRated.length
    ? +(iosRated.reduce((s, a) => s + a.score, 0) / iosRated.length).toFixed(2)
    : 0;
  const iosMaxRatings = iosApps.length ? Math.max(...iosApps.map(a => a.ratings || 0)) : 0;
  const iosUnder500Ratings = iosApps.filter(a => (a.ratings || 0) <= 500).length;
  const iosLowRated = iosApps.filter(a => a.score > 0 && a.score < 4.3).length;
  const iosPaidCount = iosApps.filter(a => !a.free).length;

  // Calibration safeguard: score iOS opportunity (0–100) from core Top 8 apps
  const iosCore = iosApps.slice(0, 8);
  const iosCoreMaxRatings = iosCore.length ? Math.max(...iosCore.map(a => a.ratings || 0)) : 0;
  const iosCoreUnder500 = iosCore.filter(a => (a.ratings || 0) <= 500).length;
  const iosCoreLowRated = iosCore.filter(a => a.score > 0 && a.score < 4.3).length;
  const iosCorePaidCount = iosCore.filter(a => !a.free).length;

  let iosScore = 30;
  if (iosCoreMaxRatings >= 1000) iosScore += 22;
  else if (iosCoreMaxRatings >= 200) iosScore += 14;
  else if (iosCoreMaxRatings < 50) iosScore -= 15;
  iosScore += iosCoreUnder500 * 8;
  iosScore += iosCoreLowRated * 7;
  if (iosCorePaidCount >= 2) iosScore += 6; // Willingness to pay on iOS
  if (iosCore.filter(a => (a.ratings || 0) >= 50000).length >= 4 && iosCoreUnder500 === 0) {
    iosScore = Math.min(iosScore, 22);
  }
  iosScore = Math.max(5, Math.min(98, Math.round(iosScore)));

  let recommendation = 'Build on Android first — stronger indie opening on Google Play.';
  if (playEval.organicScore >= 68 && iosScore >= 68) {
    recommendation = 'Cross-Platform Goldmine! Both Google Play and Apple App Store show strong demand with crackable Top 20 — ideal for a Flutter/cross-platform launch!';
  } else if (iosScore >= playEval.organicScore + 15 && iosScore >= 60) {
    recommendation = 'iOS App Store looks even more open than Google Play — high monetization upside for an iOS/Flutter release.';
  } else if (playEval.organicScore < 35 && iosScore < 35) {
    recommendation = 'Saturated on BOTH Google Play and iOS App Store — avoid or pivot to a narrower sub-niche.';
  }

  return {
    keyword: clean,
    country: c,
    countryInfo: COUNTRY_NAMES[c] || { name: c.toUpperCase(), flag: '🌐' },
    recommendation,
    playStore: {
      organicScore: playEval.organicScore,
      verdict: playEval.verdict,
      estimatedDaily: playEval.estimatedDaily,
      totalAnalyzed: playEval.stats.totalAnalyzed,
      under100kCount: playEval.stats.under100kCount,
      avgRating: playEval.stats.avgRating,
      topApps: (playEval.competitors || []).slice(0, 20),
    },
    appStore: {
      iosScore,
      verdictLabel: iosScore >= 70 ? 'Green Ocean (iOS)' : iosScore >= 50 ? 'Promising (iOS)' : 'Competitive / Hard (iOS)',
      badgeClass: iosScore >= 70 ? 'badge-green' : iosScore >= 50 ? 'badge-blue' : 'badge-red',
      totalFound: iosApps.length,
      avgRating: iosAvgRating,
      maxRatings: iosMaxRatings,
      under500Ratings: iosUnder500Ratings,
      lowRatedCount: iosLowRated,
      paidCount: iosPaidCount,
      topApps: iosApps.slice(0, 20),
    },
  };
}
