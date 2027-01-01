import gplay from 'google-play-scraper';
import {
  getAppDetailCached,
  getSuggestCached,
  scrapeSearchIdsCached,
  mapLimit,
} from './cache.js';
import { analyzeKeyword, extractMetadataKeywords, COUNTRY_NAMES } from './aso.js';

const POSITIVE_WORDS = new Set([
  'great', 'awesome', 'excellent', 'amazing', 'love', 'loved', 'perfect', 'best', 'fast', 'clean',
  'simple', 'easy', 'useful', 'helpful', 'smooth', 'reliable', 'accurate', 'works', 'fantastic',
  'super', 'nice', 'good', 'wonderful', 'brilliant', 'recommended', 'recommend', 'offline', 'lightweight',
]);

const NEGATIVE_WORDS = new Set([
  'bad', 'worst', 'terrible', 'horrible', 'useless', 'broken', 'crash', 'crashes', 'crashing', 'bug',
  'bugs', 'buggy', 'slow', 'freeze', 'freezes', 'lag', 'laggy', 'spam', 'scam', 'ads', 'annoying',
  'expensive', 'paywall', 'subscription', 'fail', 'failed', 'error', 'garbage', 'trash', 'hate',
  'unusable', 'disappointed', 'waste', 'stuck', 'wrong', 'inaccurate', 'outdated', 'greedy',
]);

const FEATURE_REQUEST_REGEX = /\b(please add|wish it had|would be great|would love|should have|need an option|add support|please support|missing feature|could you add|it would be nice|hope you add|needs a|allow us to|option to)\b/i;

const PRAISE_THEMES = [
  { id: 'fast', label: 'Fast & Lightweight', icon: '⚡', regex: /\b(fast|quick|instant|speed|lightweight|smooth|responsive)\b/i },
  { id: 'easy', label: 'Simple & Easy UI', icon: '✨', regex: /\b(easy|simple|intuitive|clean|user friendly|straightforward|minimal)\b/i },
  { id: 'offline', label: 'Works Offline', icon: '✈️', regex: /\b(offline|without internet|no internet|local)\b/i },
  { id: 'accurate', label: 'Accurate & Reliable', icon: '🎯', regex: /\b(accurate|reliable|works great|works perfectly|spot on|never fails|saved me)\b/i },
  { id: 'free_fair', label: 'Fair Free Tier / Low Ads', icon: '💚', regex: /\b(no ads|few ads|free|worth|affordable|not greedy|no subscription)\b/i },
];

const COMPLAINT_THEMES = [
  { id: 'ads', label: 'Too Many Ads', icon: '📢', regex: /\b(too many ads|full of ads|ad after ad|annoying ads|pop.?up|constant ads|unusable.*ads)\b/i },
  { id: 'paywall', label: 'Paywall / Subscriptions', icon: '💸', regex: /\b(paywall|subscription|expensive|monthly|weekly|money grab|not free|pay to|trial|scam)\b/i },
  { id: 'crashes', label: 'Crashes / Freezes / Bugs', icon: '💥', regex: /\b(crash|freeze|bug|broken|error|won'?t open|force close|stuck|stopped working)\b/i },
  { id: 'accuracy', label: 'Inaccurate / Missing Alerts', icon: '🎯', regex: /\b(inaccurate|wrong|outdated|missed|doesn'?t detect|no alert|no sound|false alarm)\b/i },
  { id: 'formats', label: 'Format / Export / Save Issues', icon: '📄', regex: /\b(format|convert|failed|corrupt|can'?t save|where.*saved|export|unsupported)\b/i },
  { id: 'battery', label: 'Battery / Background Kill', icon: '🔋', regex: /\b(battery|drain|background|killed|overheat)\b/i },
];

async function getRankedSearchList(term, { country = 'us', lang = 'en', num = 40 } = {}) {
  const res = await gplay.search({ term, country, lang, num }).catch(() => []);
  if (Array.isArray(res) && res.length) {
    return res.map(item => ({ appId: item.appId, title: item.title || '', icon: item.icon || null }));
  }
  const ids = await scrapeSearchIdsCached(term, { country, lang, num });
  return ids.map(appId => ({ appId, title: '', icon: null }));
}

function estimateCtrByRank(rank) {
  if (!rank || rank > 50) return 0;
  if (rank === 1) return 0.24;
  if (rank === 2) return 0.14;
  if (rank === 3) return 0.10;
  if (rank <= 5) return 0.065;
  if (rank <= 10) return 0.03;
  if (rank <= 20) return 0.01;
  return 0.003;
}

/**
 * 1. KEYWORD SHUFFLER & PHRASE MIXER + LIVE PLAY STORE AUTOCOMPLETE VALIDATOR
 * (Inspired by ASOdesk Keyword Shuffler & AppTweak Keyword Shuffle Tool)
 */
export async function shuffleAndValidateKeywords({
  roots = [],
  actions = [],
  modifiers = [],
  validateLive = true,
  country = 'us',
  lang = 'en',
  maxValidate = 18,
} = {}) {
  const parseList = (v) => [...new Set(
    (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/))
      .map(s => String(s || '').trim().toLowerCase())
      .filter(Boolean)
  )].slice(0, 12);

  const rootList = parseList(roots);
  const actionList = parseList(actions);
  const modList = parseList(modifiers);

  if (!rootList.length) {
    throw new Error('Provide at least one root keyword in Column 1');
  }

  const combos = [];
  const seen = new Set();
  const pushCombo = (phrase, pattern) => {
    const clean = phrase.replace(/\s+/g, ' ').trim();
    const words = clean.split(' ');
    // Avoid duplicate repeated words inside a phrase (e.g. "pdf pdf")
    if (new Set(words).size !== words.length) return;
    if (!clean || clean.length < 4 || clean.length > 42 || seen.has(clean)) return;
    seen.add(clean);
    combos.push({ keyword: clean, pattern, wordCount: words.length });
  };

  // Generate 2-word and 3-word permutations
  if (actionList.length) {
    for (const r of rootList) {
      for (const a of actionList) {
        pushCombo(`${r} ${a}`, 'root + action');
        for (const m of modList) {
          pushCombo(`${r} ${a} ${m}`, 'root + action + mod');
          pushCombo(`${m} ${r} ${a}`, 'mod + root + action');
        }
      }
    }
  } else if (modList.length) {
    for (const r of rootList) {
      for (const m of modList) {
        pushCombo(`${r} ${m}`, 'root + mod');
        pushCombo(`${m} ${r}`, 'mod + root');
      }
    }
  } else {
    // Pairwise cross-shuffle within roots
    for (let i = 0; i < rootList.length; i++) {
      for (let j = 0; j < rootList.length; j++) {
        if (i !== j) pushCombo(`${rootList[i]} ${rootList[j]}`, 'root × root');
      }
    }
  }

  // Deduplicated iOS 100-char keyword field string (zero wasted chars!)
  const allUniqueWords = [...new Set(
    [...rootList, ...actionList, ...modList]
      .flatMap(t => t.split(/\s+/))
      .filter(w => w.length >= 2)
  )];
  let iosKeywordField = '';
  for (const w of allUniqueWords) {
    const next = iosKeywordField ? `${iosKeywordField},${w}` : w;
    if (next.length <= 100) iosKeywordField = next;
  }

  // Optional live Google Play Autocomplete validation on top N generated combos
  let validated = combos.slice(0, 60).map(c => ({ ...c, liveValidated: false, suggestHits: 0, liveSuggestions: [] }));
  if (validateLive && validated.length) {
    const c = String(country || 'us').toLowerCase();
    const l = String(lang || 'en').toLowerCase();
    const probeLimit = Math.min(validated.length, Math.max(6, parseInt(maxValidate, 10) || 18));
    const probed = await mapLimit(validated.slice(0, probeLimit), 6, async (item) => {
      const suggests = await getSuggestCached(item.keyword, { country: c, lang: l });
      const kwLower = item.keyword.toLowerCase();
      const exactHit = suggests.some(s => s.toLowerCase().includes(kwLower));
      return {
        ...item,
        liveValidated: true,
        exactHit,
        suggestHits: suggests.length,
        liveSuggestions: suggests.slice(0, 3),
      };
    });
    validated = [
      ...probed.filter(Boolean).sort((a, b) => (b.exactHit - a.exactHit) || (b.suggestHits - a.suggestHits)),
      ...validated.slice(probeLimit),
    ];
  }

  return {
    totalGenerated: combos.length,
    validatedCount: validated.filter(v => v.liveValidated).length,
    liveMatchesCount: validated.filter(v => v.suggestHits > 0).length,
    iosKeywordField,
    iosKeywordFieldChars: iosKeywordField.length,
    items: validated,
  };
}

/**
 * 2. LIVE MOBILE SERP SIMULATOR (AppFollow Keyword Live Ranking / Mobile Preview)
 * Returns real live Top 20 Play Store results so the UI can visually inject the user's draft app!
 */
export async function simulateMobileSerp(term, { country = 'us', lang = 'en' } = {}) {
  const clean = String(term || '').trim();
  if (!clean) throw new Error('Keyword is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const [suggestions, candidates] = await Promise.all([
    getSuggestCached(clean, { country: c, lang: l }),
    getRankedSearchList(clean, { country: c, lang: l, num: 24 }),
  ]);

  const details = await mapLimit(candidates.slice(0, 20), 8, item => getAppDetailCached(item.appId, { country: c, lang: l }));
  const apps = details.filter(Boolean).map((raw, idx) => {
    const screenshots = Array.isArray(raw.screenshots)
      ? raw.screenshots.map(s => (typeof s === 'string' ? s : s?.url || null)).filter(Boolean).slice(0, 3)
      : [];
    return {
      rank: idx + 1,
      appId: raw.appId,
      title: raw.title || 'Unknown',
      developer: raw.developer || '—',
      icon: raw.icon || null,
      score: raw.score != null ? Number(raw.score).toFixed(1) : '—',
      installsText: raw.installs || (raw.minInstalls ? `${raw.minInstalls.toLocaleString()}+` : '—'),
      size: raw.size || null,
      free: raw.free !== false,
      priceText: raw.priceText || (raw.free ? 'Free' : null),
      offersIAP: Boolean(raw.offersIAP),
      adSupported: Boolean(raw.adSupported),
      summary: raw.summary || '',
      screenshots,
    };
  });

  return {
    keyword: clean,
    country: c,
    lang: l,
    countryInfo: COUNTRY_NAMES[c] || { name: c.toUpperCase(), flag: '🌐' },
    autocompletePreview: suggestions.slice(0, 5),
    apps,
  };
}

/**
 * 3. REVIEW SENTIMENT, PRAISE/PAIN CLUSTERS & FEATURE REQUEST MINER
 * (Inspired by AppTweak Review Sentiment & AppFollow / ASOdesk Review Intelligence)
 */
export async function analyzeAppReviewSentiment(appId, { country = 'us', lang = 'en', num = 80 } = {}) {
  const cleanId = String(appId || '').trim();
  if (!cleanId) throw new Error('App package ID is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();
  const lim = Math.min(Math.max(parseInt(num, 10) || 80, 20), 120);

  const [appDetail, revRes] = await Promise.all([
    getAppDetailCached(cleanId, { country: c, lang: l }),
    gplay.reviews({ appId: cleanId, country: c, lang: l, sort: gplay.sort.NEWEST, num: lim }).catch(() => ({ data: [] })),
  ]);

  const rawList = revRes && Array.isArray(revRes.data) ? revRes.data : (Array.isArray(revRes) ? revRes : []);
  const reviews = rawList.map(r => {
    const text = String(r.text || '').trim();
    const score = Number(r.score || 0);
    const tokens = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    let posHits = 0;
    let negHits = 0;
    for (const t of tokens) {
      if (POSITIVE_WORDS.has(t)) posHits++;
      if (NEGATIVE_WORDS.has(t)) negHits++;
    }
    let sentiment = 'neutral';
    if (score >= 4 && negHits <= posHits + 1) sentiment = 'positive';
    else if (score <= 2 || (score === 3 && negHits > posHits)) sentiment = 'negative';

    const isFeatureRequest = FEATURE_REQUEST_REGEX.test(text) && text.length >= 20;
    return {
      userName: r.userName || 'Anonymous',
      score,
      text,
      version: r.version || null,
      date: r.date ? new Date(r.date).toISOString().slice(0, 10) : null,
      thumbsUp: r.thumbsUp || 0,
      sentiment,
      isFeatureRequest,
    };
  });

  const total = reviews.length;
  const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let posCount = 0;
  let neuCount = 0;
  let negCount = 0;

  const praiseBuckets = PRAISE_THEMES.map(t => ({ ...t, count: 0, quotes: [] }));
  const complaintBuckets = COMPLAINT_THEMES.map(t => ({ ...t, count: 0, quotes: [] }));
  const featureRequests = [];

  for (const rev of reviews) {
    if (starCounts[rev.score] != null) starCounts[rev.score]++;
    if (rev.sentiment === 'positive') posCount++;
    else if (rev.sentiment === 'negative') negCount++;
    else neuCount++;

    if (rev.isFeatureRequest && featureRequests.length < 15) {
      featureRequests.push(rev);
    }

    if (rev.score >= 4 && rev.text.length >= 12) {
      for (let i = 0; i < PRAISE_THEMES.length; i++) {
        if (PRAISE_THEMES[i].regex.test(rev.text)) {
          praiseBuckets[i].count++;
          if (praiseBuckets[i].quotes.length < 2) praiseBuckets[i].quotes.push(rev.text.slice(0, 160));
        }
      }
    }
    if (rev.score <= 3 && rev.text.length >= 12) {
      for (let i = 0; i < COMPLAINT_THEMES.length; i++) {
        if (COMPLAINT_THEMES[i].regex.test(rev.text)) {
          complaintBuckets[i].count++;
          if (complaintBuckets[i].quotes.length < 2) complaintBuckets[i].quotes.push(rev.text.slice(0, 160));
        }
      }
    }
  }

  // Extract recurring keywords from reviews
  const syntheticDoc = {
    title: '',
    summary: '',
    description: reviews.map(r => r.text).join(' '),
  };
  const topReviewTerms = extractMetadataKeywords(syntheticDoc).slice(0, 16);

  const sentimentScore = total ? Math.round(((posCount + neuCount * 0.5) / total) * 100) : 0;

  return {
    appId: cleanId,
    app: appDetail ? {
      appId: appDetail.appId,
      title: appDetail.title,
      developer: appDetail.developer,
      icon: appDetail.icon,
      score: appDetail.score != null ? parseFloat(Number(appDetail.score).toFixed(2)) : null,
      installs: appDetail.installs,
      version: appDetail.version,
    } : null,
    country: c,
    totalAnalyzed: total,
    sentimentScore,
    breakdown: {
      positive: posCount,
      neutral: neuCount,
      negative: negCount,
      positivePct: total ? Math.round((posCount / total) * 100) : 0,
      neutralPct: total ? Math.round((neuCount / total) * 100) : 0,
      negativePct: total ? Math.round((negCount / total) * 100) : 0,
    },
    starCounts,
    praiseThemes: praiseBuckets.filter(b => b.count > 0).sort((a, b) => b.count - a.count),
    complaintThemes: complaintBuckets.filter(b => b.count > 0).sort((a, b) => b.count - a.count),
    featureRequests,
    topReviewTerms,
    reviews: reviews.slice(0, 40),
  };
}

/**
 * 4. METADATA SNAPSHOT FOR ASO UPDATE TIMELINE TRACKER
 * (Inspired by AppTweak ASO Timeline & App Radar Competitor Change Alerts)
 */
export async function fetchMetadataSnapshot(appId, { country = 'us', lang = 'en' } = {}) {
  const cleanId = String(appId || '').trim();
  if (!cleanId) throw new Error('App package ID is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const full = await getAppDetailCached(cleanId, { country: c, lang: l });
  if (!full) throw new Error(`App "${cleanId}" not found on Google Play`);

  const screenshots = Array.isArray(full.screenshots)
    ? full.screenshots.map(s => (typeof s === 'string' ? s : s?.url || null)).filter(Boolean)
    : [];

  return {
    capturedAt: new Date().toISOString(),
    appId: full.appId,
    country: c,
    title: full.title || '',
    developer: full.developer || '—',
    icon: full.icon || null,
    summary: full.summary || '',
    descriptionLen: (full.description || '').length,
    version: full.version || '—',
    score: full.score != null ? parseFloat(Number(full.score).toFixed(2)) : 0,
    ratings: full.ratings || 0,
    reviews: full.reviews || 0,
    installs: full.installs || '—',
    minInstalls: full.minInstalls || 0,
    free: full.free !== false,
    priceText: full.priceText || (full.free ? 'Free' : '—'),
    offersIAP: Boolean(full.offersIAP),
    adSupported: Boolean(full.adSupported),
    screenshotsCount: screenshots.length,
    updated: full.updated ? new Date(full.updated).toISOString().slice(0, 10) : null,
    released: full.released ? new Date(full.released).toISOString().slice(0, 10) : null,
    recentChanges: full.recentChanges || '',
    topKeywords: extractMetadataKeywords(full).slice(0, 10).map(k => k.term),
  };
}

/**
 * 5. ASO VISIBILITY SCORE & ORGANIC KEYWORD IMPACT ESTIMATOR
 * (Inspired by AppTweak Visibility Score & Keyword Impact / What-If ROI)
 */
export async function computeAsoVisibilityAndImpact({ appId, keywords, country = 'us', lang = 'en' } = {}) {
  const cleanId = String(appId || '').trim();
  if (!cleanId) throw new Error('App package ID is required');
  const kwList = [...new Set(
    (Array.isArray(keywords) ? keywords : String(keywords || '').split(/[\n,]+/))
      .map(k => String(k || '').trim())
      .filter(k => k.length >= 2)
  )].slice(0, 12);

  if (!kwList.length) throw new Error('Provide 1–12 target keywords');

  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const [appDetail, perKeyword] = await Promise.all([
    getAppDetailCached(cleanId, { country: c, lang: l }),
    mapLimit(kwList, 3, async (kw) => {
      const [aso, rankedList] = await Promise.all([
        analyzeKeyword(kw, { country: c, lang: l }).catch(() => null),
        getRankedSearchList(kw, { country: c, lang: l, num: 50 }),
      ]);
      const idx = rankedList.findIndex(r => r.appId.toLowerCase() === cleanId.toLowerCase());
      const rank = idx >= 0 ? idx + 1 : null;
      const dailySearches = aso?.volume?.dailySearchesAvg || 400;
      const volumeScore = aso?.volume?.score || 30;
      const difficultyScore = aso?.difficulty?.score || 50;

      const currentMonthly = Math.round(dailySearches * 30 * estimateCtrByRank(rank));
      const potentialTop3Monthly = Math.round(dailySearches * 30 * estimateCtrByRank(3));
      const upsideMonthly = Math.max(0, potentialTop3Monthly - currentMonthly);

      // Weighted visibility contribution (0–100)
      const rankWeight = rank == null ? 0 : Math.max(0, (51 - rank) / 50);
      const visContribution = Math.round(rankWeight * volumeScore);

      return {
        keyword: kw,
        rank,
        volumeScore,
        difficultyScore,
        searchesPerMonth: aso?.volume?.searchesPerMonth || '—',
        currentMonthlyInstalls: currentMonthly,
        potentialTop3Installs: potentialTop3Monthly,
        upsideMonthlyInstalls: upsideMonthly,
        visContribution,
      };
    }),
  ]);

  const rows = perKeyword.filter(Boolean);
  const totalCurrentMonthly = rows.reduce((s, r) => s + r.currentMonthlyInstalls, 0);
  const totalPotentialMonthly = rows.reduce((s, r) => s + r.potentialTop3Installs, 0);
  const totalUpsideMonthly = rows.reduce((s, r) => s + r.upsideMonthlyInstalls, 0);

  const maxPossibleVis = rows.reduce((s, r) => s + r.volumeScore, 0) || 1;
  const actualVis = rows.reduce((s, r) => s + r.visContribution, 0);
  const visibilityScore = Math.max(0, Math.min(100, Math.round((actualVis / maxPossibleVis) * 100)));

  // Sort by biggest untapped upside first
  rows.sort((a, b) => b.upsideMonthlyInstalls - a.upsideMonthlyInstalls);

  return {
    appId: cleanId,
    app: appDetail ? {
      appId: appDetail.appId,
      title: appDetail.title,
      developer: appDetail.developer,
      icon: appDetail.icon,
      installs: appDetail.installs,
      score: appDetail.score != null ? Number(appDetail.score).toFixed(1) : '—',
    } : null,
    country: c,
    visibilityScore,
    grade: visibilityScore >= 75 ? 'Dominant' : visibilityScore >= 50 ? 'Strong' : visibilityScore >= 25 ? 'Growing' : 'Low Visibility',
    summary: {
      keywordsChecked: rows.length,
      rankedTop10: rows.filter(r => r.rank != null && r.rank <= 10).length,
      estCurrentMonthly: totalCurrentMonthly,
      estPotentialTop3Monthly: totalPotentialMonthly,
      estUpsideMonthly: totalUpsideMonthly,
      topOpportunityKeyword: rows[0]?.keyword || null,
    },
    keywords: rows,
  };
}

/**
 * 6. SIMILAR APPS SEMANTIC CLUSTER HARVESTER
 * (Inspired by AppTweak Similar Apps & Google Play Related Graph Mining)
 */
export async function harvestSimilarCluster(appId, { country = 'us', lang = 'en' } = {}) {
  const cleanId = String(appId || '').trim();
  if (!cleanId) throw new Error('App package ID is required');
  const c = String(country || 'us').toLowerCase();
  const l = String(lang || 'en').toLowerCase();

  const [seedApp, similarList] = await Promise.all([
    getAppDetailCached(cleanId, { country: c, lang: l }),
    gplay.similar({ appId: cleanId, country: c, lang: l }).catch(() => []),
  ]);

  const enriched = (await mapLimit((similarList || []).slice(0, 20), 8, item =>
    getAppDetailCached(item.appId, { country: c, lang: l })
  )).filter(Boolean);

  // Extract shared semantic keywords across the Similar Apps cluster
  const termMap = new Map();
  for (const app of enriched) {
    for (const k of extractMetadataKeywords(app).slice(0, 10)) {
      const key = k.term.toLowerCase();
      const prev = termMap.get(key) || { term: k.term, type: k.type, appsUsing: 0, weight: 0 };
      prev.appsUsing += 1;
      prev.weight += k.frequency;
      termMap.set(key, prev);
    }
  }

  const sharedKeywords = [...termMap.values()]
    .filter(t => t.appsUsing >= 2)
    .sort((a, b) => (b.appsUsing - a.appsUsing) || (b.weight - a.weight))
    .slice(0, 20);

  const indieGems = enriched
    .filter(a => (a.minInstalls || 0) <= 100_000)
    .map(a => ({
      appId: a.appId,
      title: a.title,
      developer: a.developer,
      icon: a.icon,
      installsText: a.installs || '—',
      minInstalls: a.minInstalls || 0,
      score: a.score != null ? Number(a.score).toFixed(1) : '—',
      released: a.released ? new Date(a.released).toISOString().slice(0, 10) : null,
      updated: a.updated ? new Date(a.updated).toISOString().slice(0, 10) : null,
    }));

  return {
    seedApp: seedApp ? {
      appId: seedApp.appId,
      title: seedApp.title,
      developer: seedApp.developer,
      icon: seedApp.icon,
      installs: seedApp.installs,
      score: seedApp.score != null ? Number(seedApp.score).toFixed(1) : '—',
    } : { appId: cleanId, title: cleanId },
    country: c,
    totalSimilar: enriched.length,
    indieGemsCount: indieGems.length,
    sharedKeywords,
    apps: enriched.map(a => ({
      appId: a.appId,
      title: a.title,
      developer: a.developer,
      icon: a.icon,
      installsText: a.installs || '—',
      minInstalls: a.minInstalls || 0,
      score: a.score != null ? Number(a.score).toFixed(1) : '—',
      genre: a.genre || '—',
      released: a.released ? new Date(a.released).toISOString().slice(0, 10) : null,
      updated: a.updated ? new Date(a.updated).toISOString().slice(0, 10) : null,
    })),
  };
}
