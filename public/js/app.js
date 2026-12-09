const API = (window.PLAY_EXPLORER_API_BASE || '').replace(/\/$/, '');

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { cache: 'no-store', ...options });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }

  return data;
}

/* ── Formatters ─────────────────────────────────────── */
function fmtInstalls(n) {
  if (n == null) return '—';
  if (n >= 1e9) return (n/1e9).toFixed(1)+'B+';
  if (n >= 1e6) return (n/1e6).toFixed(1)+'M+';
  if (n >= 1e3) return (n/1e3).toFixed(0)+'K+';
  return n.toLocaleString();
}
function fmtNum(n)    { return n == null ? '—' : n.toLocaleString(); }
function fmtRating(r) { return r ? parseFloat(r).toFixed(1) : '—'; }
function fmtDate(val) {
  if (!val) return '—';
  const d = typeof val === 'number' ? new Date(val) : new Date(val);
  return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
}

/* ── Badges ─────────────────────────────────────────── */
function makeBadges(app) {
  const b = [];
  if (app._isExactPackage || (app._relevance && app._relevance >= 3500)) {
    b.push(`<span class="badge" style="background:rgba(139,92,246,0.2);color:#c084fc;border:1px solid rgba(139,92,246,0.45);font-weight:700;">🎯 Top Match</span>`);
  }
  if (app._isNew)       b.push(`<span class="badge badge-new">NEW</span>`);
  if (app.free != null) b.push(app.free ? `<span class="badge badge-green">Free</span>` : `<span class="badge badge-yellow">Paid ${app.priceText||''}</span>`);
  if (app.editorsChoice) b.push(`<span class="badge badge-blue">Editor's choice</span>`);
  if (app.offersIAP)     b.push(`<span class="badge badge-orange">IAP</span>`);
  if (app.adSupported)   b.push(`<span class="badge badge-gray">Ads</span>`);
  if (app.contentRating) b.push(`<span class="badge badge-gray">${app.contentRating}</span>`);
  if (app.genre)         b.push(`<span class="badge badge-blue">${app.genre}</span>`);
  return b.join('');
}

function iconEl(app) {
  return app.icon
    ? `<img class="app-icon" src="${app.icon}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"/><div class="app-icon-fallback" style="display:none">📱</div>`
    : `<div class="app-icon-fallback">📱</div>`;
}

/* ── App Card ───────────────────────────────────────── */
function appCard(app, rank) {
  const relStr = app.released ? fmtDate(app.released) : (app.updated ? fmtDate(app.updated)+' *' : '—');
  return `
<div class="app-card" onclick="openDetail('${app.appId}')">
  <div class="card-top">
    <div>${iconEl(app)}</div>
    <div class="card-info">
      <div class="card-title">${app.title||'Unknown'}</div>
      <div class="card-dev">${app.developer||'—'}</div>
      <div class="card-badges">${makeBadges(app)}</div>
    </div>
    ${rank != null ? `<div class="rank-badge">#${rank+1}</div>` : ''}
  </div>
  <div class="card-stats">
    <div class="stat-box"><div class="stat-label">Installs</div><div class="stat-value green">${fmtInstalls(app.minInstalls)}</div></div>
    <div class="stat-box"><div class="stat-label">Rating</div><div class="stat-value yellow">${fmtRating(app.score)}</div></div>
    <div class="stat-box"><div class="stat-label">Released</div><div class="stat-value">${relStr}</div></div>
    <div class="stat-box"><div class="stat-label">Updated</div><div class="stat-value">${fmtDate(app.updated)}</div></div>
  </div>
  ${app.summary?`<div class="card-summary">${app.summary}</div>`:''}
</div>`;
}

/* ── Detail Modal ───────────────────────────────────── */
function detailView(app) {
  const icon = app.icon ? `<img class="detail-icon" src="${app.icon}" alt=""/>` : `<div class="detail-icon-fallback">📱</div>`;
  const screenshots = app.screenshots?.length
    ? `<div class="detail-section-title">Screenshots</div><div class="screenshots-row">${app.screenshots.map(s=>`<img class="screenshot" src="${s}"/>`).join('')}</div>` : '';

  const kwHtml = app.extractedKeywords && app.extractedKeywords.length
    ? `<div class="extracted-keywords-section">
         <div class="detail-section-title">Target Keywords &amp; Metadata Density (${app.extractedKeywords.length})</div>
         <div class="extracted-chips">
           ${app.extractedKeywords.slice(0, 16).map(k => `
             <span class="kw-chip" onclick="quickAnalyzeKeyword('${k.term.replace(/'/g, "\\'")}')" title="Frequency: ${k.frequency} · Click to analyze keyword">
               ${k.term} <span class="kw-density">${k.density}</span>
             </span>
           `).join('')}
         </div>
       </div>`
    : '';

  return `
<div class="detail-card">
  <div class="detail-hero">${icon}
    <div>
      <div class="detail-title">${app.title||'Unknown'}</div>
      <div class="detail-dev">${app.developer||'—'} · <span style="color:var(--text3);font-size:11px;font-family:var(--mono)">${app.appId||''}</span></div>
      <div class="detail-badges">${makeBadges(app)}</div>
    </div>
  </div>
  <div class="detail-stats">
    <div class="dstat"><div class="dstat-label">Installs</div><div class="dstat-value green">${fmtInstalls(app.minInstalls)}</div></div>
    <div class="dstat"><div class="dstat-label">Rating</div><div class="dstat-value yellow">${fmtRating(app.score)}</div></div>
    <div class="dstat"><div class="dstat-label">Reviews</div><div class="dstat-value">${fmtNum(app.reviews)}</div></div>
    <div class="dstat"><div class="dstat-label">Price</div><div class="dstat-value">${app.priceText||(app.free?'Free':'—')}</div></div>
  </div>
  <div class="detail-body">
    ${app.summary?`<div class="detail-section-title">Summary</div><div class="detail-summary">${app.summary}</div>`:''}
    ${screenshots}
    ${app.recentChanges?`<div class="detail-section-title">Recent changes</div><div class="detail-summary">${app.recentChanges}</div>`:''}
    <div class="detail-section-title">Details</div>
    <div class="detail-meta-grid">
      <div class="meta-item"><div class="meta-key">Released</div><div class="meta-val">${fmtDate(app.released)}</div></div>
      <div class="meta-item"><div class="meta-key">Last updated</div><div class="meta-val">${fmtDate(app.updated)}</div></div>
      <div class="meta-item"><div class="meta-key">Version</div><div class="meta-val">${app.version||'—'}</div></div>
      <div class="meta-item"><div class="meta-key">Android version</div><div class="meta-val">${app.androidVersion||'—'}</div></div>
      <div class="meta-item"><div class="meta-key">Content rating</div><div class="meta-val">${app.contentRating||'—'}</div></div>
      <div class="meta-item"><div class="meta-key">Genre</div><div class="meta-val">${app.genre||'—'}</div></div>
      <div class="meta-item"><div class="meta-key">Install range</div><div class="meta-val">${app.installs||fmtInstalls(app.minInstalls)}</div></div>
      <div class="meta-item"><div class="meta-key">Ratings count</div><div class="meta-val">${fmtNum(app.ratings)}</div></div>
    </div>
    ${kwHtml}
    <div class="detail-actions">
      <button class="btn-outline" onclick="quickAnalyzeKeyword('${(app.title||'').replace(/'/g, "\\'")}')">Analyze Title Keyword 📊</button>
      <button class="btn-outline" onclick="loadSimilar('${app.appId}')">Similar apps</button>
      <button class="btn-outline" onclick="loadReviews('${app.appId}')">Reviews</button>
      ${app.developerId?`<button class="btn-outline" onclick="loadDev('${app.developerId}')">More by dev</button>`:''}
      <a class="btn-accent" href="${app.url}" target="_blank" rel="noopener">View on Play Store ↗</a>
    </div>
    <div id="detail-extra"></div>
  </div>
</div>`;
}

/* ── Loading states ─────────────────────────────────── */
function renderLoading(el, msg='Fetching from Play Store…') {
  el.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>${msg}</span></div>`;
}
function renderLoadingDate(el) {
  el.innerHTML = `
    <div class="loading-state"><div class="spinner"></div><span>Fetching apps &amp; release dates…</span></div>
    <div class="loading-note">
      <strong>Why is this slow?</strong><br>
      Google Play doesn't include release dates in search results. We must fetch each app's full detail page individually to get the release date. This takes <strong>15–40 seconds</strong> for 50 results.<br><br>
      💡 Tip: Use a <strong>smaller Results limit (10–20)</strong> for faster responses.
    </div>`;
}
function renderError(el, msg) {
  el.innerHTML = `<div class="error-state">⚠ ${msg}</div>`;
}
function renderGrid(el, apps, showRank, meta, prependedHtml = '') {
  if (!apps.length) {
    el.innerHTML = (prependedHtml || '') + `
      <div class="empty-state">
        <div class="empty-icon">◌</div>
        <p>No results matched your filters.</p>
        <p class="empty-sub">Tips: Try a <strong>wider date range</strong> (2 years works well), lower min installs, or remove the date filter to see all results first.</p>
      </div>`;
    return;
  }
  const metaHtml = meta ? `<div class="result-meta">${meta}</div>` : `<div class="result-meta">Found <span>${apps.length}</span> apps</div>`;
  el.innerHTML = (prependedHtml || '') + metaHtml + `<div class="app-grid">${apps.map((a,i)=>appCard(a,showRank?i:null)).join('')}</div>`;
  el.querySelectorAll('.app-card').forEach((c,i) => c.style.animationDelay=`${i*0.025}s`);
}

/* ── Search ─────────────────────────────────────────── */
async function runSearch() {
  const btn = document.getElementById('searchBtn');
  const out = document.getElementById('searchResults');
  btn.disabled = true;

  const q              = document.getElementById('searchQuery').value.trim();
  const country        = document.getElementById('searchCountry')?.value || 'us';
  const releasedAfter  = document.getElementById('searchReleasedAfter').value;
  const releasedBefore = document.getElementById('searchReleasedBefore').value;
  const minInstalls    = document.getElementById('searchMinInstalls').value;
  const wantDate       = !!(releasedAfter || releasedBefore);

  wantDate ? renderLoadingDate(out) : renderLoading(out);

  const params = new URLSearchParams({
    q,
    country,
    category:      document.getElementById('searchCategory').value,
    sort:          document.getElementById('searchSort').value,
    num:           document.getElementById('searchNum').value,
    lang:          document.getElementById('globalLang').value,
    price:         document.getElementById('searchPrice').value,
    minInstalls,
    maxInstalls:   document.getElementById('searchMaxInstalls').value,
    minRating:     document.getElementById('searchMinRating').value,
    minReviews:    document.getElementById('searchMinReviews').value,
    releasedAfter,
    releasedBefore,
    contentRating: document.getElementById('searchContent').value,
    allCategories: document.getElementById('searchAllCategories').checked ? 'true' : '',
  });

  try {
    const data = await fetchJson(`${API}/api/search?${params}`);

    const parts = [];
    if (q)            parts.push(`keyword: <span>"${q}"</span>`);
    if (country)      parts.push(`country: <span>${country.toUpperCase()}</span>`);
    if (data.scope === 'all-categories') parts.push('scope: <span>all categories</span>');
    if (wantDate)     parts.push(`released: <span>${releasedAfter||'…'} → ${releasedBefore||'now'}</span>`);
    if (minInstalls)  parts.push(`min installs: <span>${fmtInstalls(parseInt(minInstalls))}</span>`);
    const note = data.enriched ? ` <span class="meta-note">(* = updated date used as proxy where released date unavailable)</span>` : '';
    const meta = `<span>${data.total}</span> app${data.total!==1?'s':''} found${parts.length?' &nbsp;·&nbsp; '+parts.join(' &nbsp;·&nbsp; '):''}${note}`;

    let bannerHtml = '';
    if (data.asoSummary && data.asoSummary.volumeScore != null) {
      const s = data.asoSummary;
      const sTerm = s.term || q;
      const sCountry = (s.country || country).toUpperCase();
      const volColor = s.volumeScore >= 60 ? '#10b981' : (s.volumeScore >= 35 ? '#f59e0b' : '#9ca3af');
      const diffColor = s.difficultyScore >= 60 ? '#ef4444' : (s.difficultyScore >= 35 ? '#f59e0b' : '#10b981');
      bannerHtml = `
        <div class="search-aso-banner">
          <div class="search-aso-banner-left">
            <span class="aso-banner-icon">📊</span>
            <div>
              <div class="aso-banner-title">ASO Intelligence for "<strong>${sTerm}</strong>" (${sCountry})</div>
              <div class="aso-banner-sub">Search visibility score &amp; competitive index in ${sCountry}</div>
            </div>
          </div>
          <div class="search-aso-banner-stats">
            <div class="aso-banner-stat">
              <span class="stat-lbl">Search Volume</span>
              <span class="stat-val" style="color:${volColor}">${s.volumeScore} <small>/100</small></span>
            </div>
            <div class="aso-banner-sep"></div>
            <div class="aso-banner-stat">
              <span class="stat-lbl">Competition</span>
              <span class="stat-val" style="color:${diffColor}">${s.difficultyScore} <small>/100</small></span>
            </div>
            <div class="aso-banner-sep"></div>
            <div class="aso-banner-stat">
              <span class="stat-lbl">Opportunity</span>
              <span class="stat-val" style="color:var(--accent)">${s.opportunityScore} <small>/100</small></span>
            </div>
            <div class="aso-banner-sep"></div>
            <button class="btn-sm btn-outline" onclick="quickAnalyzeKeyword('${s.term.replace(/'/g, "\\'")}', '${s.country}')" style="margin-left:6px;font-size:12px;padding:6px 12px;">Deep ASO Analysis ↗</button>
          </div>
        </div>
      `;
    }

    renderGrid(out, data.apps, false, meta, bannerHtml);
  } catch(e) {
    renderError(out, e.message);
  }
  btn.disabled = false;
}

window.quickSearchApp = function(term, country) {
  const qInput = document.getElementById('searchQuery');
  if (qInput) qInput.value = term;
  if (country && document.getElementById('searchCountry')) {
    document.getElementById('searchCountry').value = country;
  }
  const minInstallsEl = document.getElementById('searchMinInstalls');
  if (minInstallsEl) minInstallsEl.value = '';
  const relAfterEl = document.getElementById('searchReleasedAfter');
  if (relAfterEl) relAfterEl.value = '';
  const relBeforeEl = document.getElementById('searchReleasedBefore');
  if (relBeforeEl) relBeforeEl.value = '';

  const searchTabBtn = document.querySelector('.nav-tab[data-tab="search"]');
  if (searchTabBtn && !searchTabBtn.classList.contains('active')) {
    searchTabBtn.click();
  }
  runSearch();
};

/* ── Trending discovery ────────────────────────────── */
const trendingState = {
  apps: [],
  previousIds: new Set(),
  autoTimer: null,
  logTimer: null,
  progressTimer: null,
  sourceCounts: { categories: 0, keywords: 0, countries: 0 },
};

function installsForSort(app) {
  return app.minInstalls || app.maxInstalls || 0;
}

function dateForSort(app) {
  const d = app.released ? new Date(app.released) : null;
  return d && !isNaN(d.getTime()) ? d.getTime() : 0;
}

function sortTrendingApps(apps, mode) {
  return [...apps].sort((a, b) => {
    if (mode === 'rating') return (b.score || 0) - (a.score || 0) || dateForSort(b) - dateForSort(a);
    if (mode === 'installs') return installsForSort(b) - installsForSort(a) || dateForSort(b) - dateForSort(a);
    return dateForSort(b) - dateForSort(a) || (b.score || 0) - (a.score || 0);
  });
}

function setTrendingStatus(message, active=false) {
  const status = document.getElementById('trendingStatus');
  status.classList.toggle('active', active);
  status.querySelector('span').textContent = message;
}

function setTrendingProgress(percent) {
  const bar = document.querySelector('#trendingStatus .progress-bar');
  if (!bar) return;
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  bar.style.width = `${value}%`;
  bar.setAttribute('aria-valuenow', String(value));
}

function selectedTrendingScope(counts) {
  const value = document.getElementById('trendingCountry').value;
  const selected = document.getElementById('trendingCountry').selectedOptions[0]?.textContent || 'No country filter';
  const countryCount = value === 'worldwide' ? counts.countries : 1;
  return {
    countryCount,
    label: value === 'worldwide' ? `Worldwide (${counts.countries} countries)` : selected,
    scans: countryCount * (counts.categories + counts.keywords),
  };
}

function appendTrendingLog(message) {
  const log = document.getElementById('trendingLog');
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  log.insertAdjacentHTML('beforeend', `<div class="log-line"><span>${time}</span>${message}</div>`);
  log.scrollTop = log.scrollHeight;
}

function clearTrendingLog() {
  document.getElementById('trendingLog').innerHTML = '';
}

function stopTrendingLogTicker() {
  if (trendingState.logTimer) {
    clearInterval(trendingState.logTimer);
    trendingState.logTimer = null;
  }
  if (trendingState.progressTimer) {
    clearInterval(trendingState.progressTimer);
    trendingState.progressTimer = null;
  }
}

function startTrendingLogTicker(counts) {
  stopTrendingLogTicker();
  clearTrendingLog();
  setTrendingProgress(0);

  const scope = selectedTrendingScope(counts);
  const perSource = document.getElementById('trendingMaxResults').value || '5';
  const days = document.getElementById('trendingDaysBack').value || '30';
  const minRating = document.getElementById('trendingMinRating').value || '0';
  const minInstalls = document.getElementById('trendingMinInstalls').value || '0';
  const phases = [
    { pct: 5, msg: `Preparing ${scope.label} discovery run.` },
    { pct: 12, msg: `Sources selected: ${counts.categories} categories + ${counts.keywords} keywords.` },
    { pct: 20, msg: `Queue size: ${scope.scans.toLocaleString()} searches, up to ${perSource} results from each source.` },
    { pct: 34, msg: 'Searching category charts for currently visible apps.' },
    { pct: 48, msg: 'Searching keyword results sorted by newest apps.' },
    { pct: 60, msg: 'Ignoring failed sources and keeping successful batches.' },
    { pct: 70, msg: 'Removing duplicate package IDs found from multiple sources.' },
    { pct: 82, msg: 'Fetching full app pages to read release dates and install ranges.' },
    { pct: 90, msg: `Applying filters: released within ${days} days, rating ${minRating}+, installs ${minInstalls}+. ` },
    { pct: 94, msg: 'Sorting by trend score and newest release date, then updating cache.' },
  ];
  let index = 0;
  let elapsed = 0;

  const nextPhase = () => {
    const phase = phases[Math.min(index, phases.length - 1)];
    setTrendingProgress(phase.pct);
    appendTrendingLog(phase.msg);
    index++;
  };

  nextPhase();
  trendingState.logTimer = setInterval(() => {
    if (index < phases.length) nextPhase();
  }, 1800);
  trendingState.progressTimer = setInterval(() => {
    elapsed += 5;
    if (index >= phases.length) {
      appendTrendingLog(`Still working... Google Play detail pages can be slow. Elapsed: ${elapsed}s.`);
    }
  }, 5000);
}

async function loadTrendingSources() {
  if (trendingState.sourceCounts.categories && trendingState.sourceCounts.keywords && trendingState.sourceCounts.countries) {
    return trendingState.sourceCounts;
  }

  const data = await fetchJson(`${API}/api/trending-categories`);
  trendingState.sourceCounts = {
    categories: Array.isArray(data.categories) ? data.categories.length : 0,
    keywords: Array.isArray(data.keywords) ? data.keywords.length : 0,
    countries: Array.isArray(data.countries) ? data.countries.length : 0,
  };
  return trendingState.sourceCounts;
}

function renderTrendingGrid() {
  const out = document.getElementById('trendingResults');
  const sortMode = document.getElementById('trendingSort').value;
  const apps = sortTrendingApps(trendingState.apps, sortMode);
  const days = document.getElementById('trendingDaysBack').value || '30';

  if (!apps.length) {
    out.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">↯</div>
        <p>No trending apps matched these filters.</p>
        <p class="empty-sub">Try a wider release window, lower min rating, or lower min installs.</p>
      </div>`;
    return;
  }

  const meta = `Found <span>${apps.length}</span> unique apps released in the last <span>${days}</span> days`;
  renderGrid(out, apps, false, meta);
}

function trendingParams() {
  return new URLSearchParams({
    daysBack: document.getElementById('trendingDaysBack').value || '30',
    minRating: document.getElementById('trendingMinRating').value || '0',
    minInstalls: document.getElementById('trendingMinInstalls').value || '0',
    maxResults: document.getElementById('trendingMaxResults').value || '5',
    country: document.getElementById('trendingCountry').value,
    lang: document.getElementById('globalLang').value || 'en',
  });
}

async function refreshTrendingCacheStatus() {
  try {
    const data = await fetchJson(`${API}/api/trending-cache-status?${trendingParams()}`);
    if (!data.cachedAt) {
      const counts = await loadTrendingSources();
      const scope = selectedTrendingScope(counts);
      setTrendingStatus(`Ready to scan ${scope.label}: ${counts.categories} categories + ${counts.keywords} keywords.`);
      setTrendingProgress(0);
      return;
    }

    const minutesAgo = Math.max(0, Math.round((Date.now() - new Date(data.cachedAt).getTime()) / 60000));
    setTrendingStatus(`Last scanned ${minutesAgo} minute${minutesAgo===1?'':'s'} ago · ${data.totalApps} apps cached`);
    setTrendingProgress(100);
  } catch(_) {}
}

async function runTrendingDiscovery({ auto = false } = {}) {
  const btn = document.getElementById('trendingBtn');
  const out = document.getElementById('trendingResults');
  btn.disabled = true;

  try {
    const counts = await loadTrendingSources();
    const scope = selectedTrendingScope(counts);
    const scanMsg = `Scanning Play Store ${scope.label}: ${counts.categories} categories and ${counts.keywords} keywords...`;
    setTrendingStatus(scanMsg, true);
    startTrendingLogTicker(counts);
    renderLoading(out, scanMsg);

    const data = await fetchJson(`${API}/api/trending-discovery?${trendingParams()}`);
    stopTrendingLogTicker();
    setTrendingProgress(100);
    const priorIds = new Set(trendingState.apps.map(app => app.appId));
    trendingState.previousIds = priorIds;
    trendingState.apps = (data.apps || []).map(app => ({
      ...app,
      _isNew: auto && priorIds.size > 0 && !priorIds.has(app.appId),
    }));

    const days = document.getElementById('trendingDaysBack').value || '30';
    setTrendingStatus(`Found ${data.total || 0} unique apps released in the last ${days} days`);
    appendTrendingLog(`Complete: found ${(data.total || 0).toLocaleString()} matching apps from ${(data.sources?.scans || scope.scans).toLocaleString()} source searches.`);
    renderTrendingGrid();
  } catch(e) {
    stopTrendingLogTicker();
    setTrendingProgress(0);
    setTrendingStatus('Discovery failed. Adjust filters and try again.');
    appendTrendingLog(`Error: ${e.message}`);
    renderError(out, e.message);
  }

  btn.disabled = false;
}

function updateTrendingAutoRefresh() {
  if (trendingState.autoTimer) {
    clearInterval(trendingState.autoTimer);
    trendingState.autoTimer = null;
  }

  const enabled = document.getElementById('trendingAutoRefresh').checked;
  if (!enabled) return;

  const minutes = Math.max(parseInt(document.getElementById('trendingRefreshMinutes').value, 10) || 60, 5);
  trendingState.autoTimer = setInterval(() => runTrendingDiscovery({ auto: true }), minutes * 60 * 1000);
}

/* ── Quick discover ─────────────────────────────────── */
function quickDiscover(days, category) {
  const now=new Date(), past=new Date();
  past.setDate(now.getDate()-days);
  document.getElementById('searchReleasedAfter').value  = past.toISOString().split('T')[0];
  document.getElementById('searchReleasedBefore').value = now.toISOString().split('T')[0];
  document.getElementById('searchQuery').value          = '';
  document.getElementById('searchCategory').value       = category;
  document.getElementById('searchMinInstalls').value    = '1000';
  document.getElementById('searchNum').value            = '20';
  runSearch();
}

/* ── Top Charts ─────────────────────────────────────── */
async function runTop() {
  const btn=document.getElementById('topBtn'), out=document.getElementById('topResults');
  btn.disabled=true; renderLoading(out);
  const params=new URLSearchParams({ collection:document.getElementById('topCollection').value, category:document.getElementById('topCategory').value, num:document.getElementById('topNum').value, lang:document.getElementById('globalLang').value });
  try {
    const data=await fetchJson(`${API}/api/top?${params}`);
    renderGrid(out,data.apps,true);
  } catch(e) { renderError(out,e.message); }
  btn.disabled=false;
}

/* ── Lookup ─────────────────────────────────────────── */
async function runLookup(appId) {
  const id=appId||document.getElementById('lookupId').value.trim();
  if(!id) return;
  const btn=document.getElementById('lookupBtn'), out=document.getElementById('lookupResults');
  btn.disabled=true; renderLoading(out);
  try {
    const data=await fetchJson(`${API}/api/app/${encodeURIComponent(id)}?lang=${document.getElementById('globalLang').value}`);
    out.innerHTML=detailView(data);
  } catch(e) { renderError(out,e.message); }
  btn.disabled=false;
}
function quickLookup(id){ document.getElementById('lookupId').value=id; runLookup(id); }

/* ── Developer ──────────────────────────────────────── */
async function runDev(devId) {
  const id=devId||document.getElementById('devId').value.trim();
  if(!id) return;
  const btn=document.getElementById('devBtn'), out=document.getElementById('devResults');
  btn.disabled=true; renderLoading(out);
  const params=new URLSearchParams({ num:document.getElementById('devNum').value, lang:document.getElementById('globalLang').value });
  try {
    const data=await fetchJson(`${API}/api/developer/${encodeURIComponent(id)}?${params}`);
    renderGrid(out,data.apps,false);
  } catch(e) { renderError(out,e.message); }
  btn.disabled=false;
}
function quickDev(id){ document.getElementById('devId').value=id; runDev(id); }

/* ── Modal ──────────────────────────────────────────── */
async function openDetail(appId) {
  const overlay=document.getElementById('modalOverlay'), body=document.getElementById('modalBody');
  overlay.classList.add('open');
  body.innerHTML=`<div class="loading-state"><div class="spinner"></div><span>Loading…</span></div>`;
  try {
    const data=await fetchJson(`${API}/api/app/${encodeURIComponent(appId)}?lang=${document.getElementById('globalLang').value}`);
    body.innerHTML=detailView(data);
  } catch(e) { body.innerHTML=`<div class="error-state">⚠ ${e.message}</div>`; }
}
function closeModal(){
  document.getElementById('modalOverlay').classList.remove('open');
  document.querySelector('#modalOverlay .modal')?.classList.remove('modal-wide');
}

async function loadSimilar(appId) {
  const extra=document.getElementById('detail-extra');
  extra.innerHTML=`<div class="loading-state"><div class="spinner"></div></div>`;
  try {
    const data=await fetchJson(`${API}/api/similar/${encodeURIComponent(appId)}?lang=${document.getElementById('globalLang').value}`);
    extra.innerHTML=`<div class="detail-section-title" style="margin-top:1.5rem">Similar apps</div><div class="app-grid" style="margin-top:.75rem">${data.apps.map(a=>appCard(a)).join('')}</div>`;
  } catch(e){ extra.innerHTML=`<div class="error-state">⚠ ${e.message}</div>`; }
}
async function loadReviews(appId) {
  const extra=document.getElementById('detail-extra');
  extra.innerHTML=`<div class="loading-state"><div class="spinner"></div></div>`;
  try {
    const data=await fetchJson(`${API}/api/reviews/${encodeURIComponent(appId)}?lang=${document.getElementById('globalLang').value}&num=10`);
    const html=data.reviews.map(r=>`<div class="review-card"><div class="review-header"><span class="review-user">${r.userName||'Anonymous'}</span><span class="review-rating">${'★'.repeat(r.score||0)}${'☆'.repeat(5-(r.score||0))}</span></div><div class="review-text">${r.text||'—'}</div><div class="review-date">${fmtDate(r.date)}</div></div>`).join('');
    extra.innerHTML=`<div class="detail-section-title" style="margin-top:1.5rem">Reviews (${data.reviews.length})</div><div style="margin-top:.75rem">${html}</div>`;
  } catch(e){ extra.innerHTML=`<div class="error-state">⚠ ${e.message}</div>`; }
}
async function loadDev(devId) {
  const extra=document.getElementById('detail-extra');
  extra.innerHTML=`<div class="loading-state"><div class="spinner"></div></div>`;
  try {
    const data=await fetchJson(`${API}/api/developer/${encodeURIComponent(devId)}?lang=${document.getElementById('globalLang').value}&num=20`);
    extra.innerHTML=`<div class="detail-section-title" style="margin-top:1.5rem">More by this developer</div><div class="app-grid" style="margin-top:.75rem">${data.apps.map(a=>appCard(a)).join('')}</div>`;
  } catch(e){ extra.innerHTML=`<div class="error-state">⚠ ${e.message}</div>`; }
}

/* ── Date presets ───────────────────────────────────── */
function setDatePreset(days) {
  const now=new Date(), past=new Date(); past.setDate(now.getDate()-days);
  document.getElementById('searchReleasedAfter').value  = past.toISOString().split('T')[0];
  document.getElementById('searchReleasedBefore').value = now.toISOString().split('T')[0];
}
function clearDates() {
  document.getElementById('searchReleasedAfter').value='';
  document.getElementById('searchReleasedBefore').value='';
}

/* ── Tabs ───────────────────────────────────────────── */
const tabTitles={
  ideas: 'Organic App Idea Finder',
  search: 'Search Apps',
  keywords: 'Keyword ASO & Volume Intelligence',
  trending: 'Trending Discovery',
  top: 'Top Charts',
  lookup: 'App Lookup',
  developer: 'Developer Apps'
};
function switchTab(name) {
  document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.tab===name));
  document.querySelectorAll('.tab-panel').forEach(el=>el.classList.toggle('active',el.id==='tab-'+name));
  document.getElementById('topbarTitle').textContent=tabTitles[name]||'';
  document.getElementById('sidebar').classList.remove('open');
}

/* ── Categories ─────────────────────────────────────── */
async function loadCategories() {
  try {
    const cats=await fetchJson(`${API}/api/categories`);
    ['searchCategory','topCategory'].forEach(id=>{
      const sel=document.getElementById(id);
      cats.forEach(c=>{
        const opt=document.createElement('option');
        opt.value=c.id;
        opt.textContent=c.name.charAt(0)+c.name.slice(1).toLowerCase().replace(/_/g,' ');
        sel.appendChild(opt);
      });
    });
  } catch(_){}
}


/* ── Autocomplete suggest (v10 gplay.suggest) ───────── */
let suggestTimer = null;
let suggestActive = -1;

async function fetchSuggestions(q) {
  if (!q || q.length < 2) { closeSuggest(); return; }
  try {
    const data = await fetchJson(`${API}/api/suggest?q=${encodeURIComponent(q)}&lang=${document.getElementById('globalLang').value}`);
    showSuggest(Array.isArray(data) ? data : []);
  } catch(_) {}
}

function showSuggest(items) {
  const list = document.getElementById('suggestList');
  if (!items.length) { closeSuggest(); return; }
  list.innerHTML = items.map((s,i) => `<li data-i="${i}" onclick="pickSuggest('${s.replace(/'/g,'&#39;')}')">${s}</li>`).join('');
  list.classList.add('open');
  suggestActive = -1;
}

function closeSuggest() {
  document.getElementById('suggestList').classList.remove('open');
  suggestActive = -1;
}

function pickSuggest(val) {
  document.getElementById('searchQuery').value = val;
  closeSuggest();
  runSearch();
}

/* ── Keyword ASO & Volume Intelligence ─────────────── */
let keywordSuggestTimer = null;
let keywordSuggestActive = -1;

function quickAnalyzeKeyword(kw, country) {
  switchTab('keywords');
  if (kw) document.getElementById('keywordInput').value = kw;
  if (country) document.getElementById('keywordCountry').value = country;
  runKeywordAnalysis();
}

async function fetchKeywordSuggestions(q) {
  if (!q || q.length < 2) { closeKeywordSuggest(); return; }
  try {
    const country = document.getElementById('keywordCountry').value || 'us';
    const lang = document.getElementById('globalLang').value || 'en';
    const data = await fetchJson(`${API}/api/suggest?q=${encodeURIComponent(q)}&lang=${lang}&country=${country}`);
    showKeywordSuggest(Array.isArray(data) ? data : []);
  } catch(_) {}
}

function showKeywordSuggest(items) {
  const list = document.getElementById('keywordSuggestList');
  if (!items.length) { closeKeywordSuggest(); return; }
  list.innerHTML = items.map((s,i) => `<li data-i="${i}" onclick="pickKeywordSuggest('${s.replace(/'/g,'&#39;')}')">${s}</li>`).join('');
  list.classList.add('open');
  keywordSuggestActive = -1;
}

function closeKeywordSuggest() {
  const list = document.getElementById('keywordSuggestList');
  if (list) list.classList.remove('open');
  keywordSuggestActive = -1;
}

function pickKeywordSuggest(val) {
  document.getElementById('keywordInput').value = val;
  closeKeywordSuggest();
  runKeywordAnalysis();
}

async function runKeywordAnalysis(customKw, customCountry) {
  const btn = document.getElementById('keywordAnalyzeBtn');
  const out = document.getElementById('keywordResults');
  const kw = (customKw || document.getElementById('keywordInput').value).trim();
  const country = customCountry || document.getElementById('keywordCountry').value || 'us';
  const lang = document.getElementById('globalLang').value || 'en';

  if (!kw) {
    renderError(out, 'Please enter a search keyword to analyze.');
    return;
  }

  btn.disabled = true;
  out.innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <span>Analyzing "${kw}" in ${country.toUpperCase()} market (Search volume, ASO difficulty, competitor rankings)...</span>
    </div>
  `;

  try {
    const data = await fetchJson(`${API}/api/keyword-analysis?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}`);
    renderKeywordReport(out, data);
  } catch (err) {
    renderError(out, err.message || 'Failed to analyze keyword');
  }
  btn.disabled = false;
}

function renderKeywordReport(el, data) {
  const { keyword, country, countryInfo, volume, difficulty, opportunity, downloadEstimates, stats, rankedApps, suggestions } = data;

  const flag = countryInfo?.flag || '🌐';
  const cName = countryInfo?.name || country.toUpperCase();

  const volColor = volume?.color || 'green';
  const diffColor = difficulty?.color || 'yellow';
  const oppBadge = `<span class="badge ${opportunity.badgeClass}" style="font-size:12px;padding:4px 10px">${opportunity.label}</span>`;

  const suggestionsHtml = suggestions?.length
    ? suggestions.map(s => `
        <div class="suggestion-item" onclick="quickAnalyzeKeyword('${s.term.replace(/'/g, "\\'")}', '${country}')" title="Click to analyze '${s.term}'">
          <span class="suggestion-term">⌕ ${s.term}</span>
          <div class="suggestion-score-wrap">
            <span class="suggestion-score">${s.trafficScore}</span>
            <span class="badge badge-gray">${s.trafficTier}</span>
          </div>
        </div>
      `).join('')
    : '<div style="color:var(--text3);font-size:12px">No direct long-tail suggestions found.</div>';

  const competitorRows = rankedApps?.length
    ? rankedApps.map(app => {
        let matchClass = 'match-none';
        let matchText = 'None';
        if (app.matchType === 'exact') { matchClass = 'match-exact'; matchText = 'Exact Match'; }
        else if (app.matchType === 'broad') { matchClass = 'match-broad'; matchText = 'Broad Match'; }
        else if (app.matchType === 'partial') { matchClass = 'match-partial'; matchText = 'Partial Match'; }

        const icon = app.icon
          ? `<img class="comp-icon" src="${app.icon}" alt="" onerror="this.src=''"/>`
          : `<div class="comp-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px">📱</div>`;

        return `
          <tr onclick="openDetail('${app.appId}')" title="Click to view app details">
            <td class="comp-rank">#${app.rank}</td>
            <td>
              <div class="comp-app-cell">
                ${icon}
                <div class="comp-app-info">
                  <div class="comp-title">${app.title || 'Unknown'}</div>
                  <div class="comp-dev">${app.developer || '—'}</div>
                </div>
              </div>
            </td>
            <td><span class="match-badge ${matchClass}">${matchText}</span></td>
            <td style="font-family:var(--mono);color:var(--accent);font-weight:600">${app.installsText || '—'}</td>
            <td style="font-family:var(--mono);color:var(--yellow);font-weight:600">${app.score !== '—' ? app.score + ' ★' : '—'}</td>
            <td style="font-family:var(--mono);color:var(--text3);font-size:11px">${app.updated || '—'}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:2rem">No ranked apps found for this keyword in ${cName}</td></tr>`;

  el.innerHTML = `
    <div class="keyword-report">
      <!-- HERO -->
      <div class="keyword-hero">
        <div class="keyword-hero-left">
          <div class="keyword-title-row">
            <span class="keyword-title">"${keyword}"</span>
            <span class="keyword-country-pill">${flag} ${cName}</span>
            ${oppBadge}
          </div>
          <div class="keyword-hero-meta">
            <div>Competitor Title Matches: <span>${stats.exactMatches} Exact, ${stats.broadMatches} Broad</span> in Top 10</div>
            <div>Avg Rating: <span>${stats.avgRating} ★</span></div>
            <div>Avg Installs: <span>${fmtInstalls(stats.avgInstalls)}</span></div>
          </div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn-outline" onclick="loadCountryComparison('${keyword.replace(/'/g, "\\'")}')" id="compareCountriesBtn">
            Compare Global Storefronts 🌐
          </button>
        </div>
      </div>

      <!-- 4 METRICS CARDS -->
      <div class="keyword-metrics-grid">
        <!-- 1. Volume -->
        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Search Volume</span>
            <span class="metric-badge badge-${volColor}">${volume.tier}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num ${volColor}">${volume.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track">
            <div class="metric-bar-fill ${volColor}" style="width: ${volume.score}%"></div>
          </div>
          <div class="metric-sub-detail">
            Est. Monthly Searches: <strong>${volume.searchesPerMonth}</strong>
          </div>
        </div>

        <!-- 2. Difficulty -->
        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">ASO Difficulty</span>
            <span class="metric-badge badge-${diffColor}">${difficulty.label}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num ${diffColor}">${difficulty.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track">
            <div class="metric-bar-fill ${diffColor}" style="width: ${difficulty.score}%"></div>
          </div>
          <div class="metric-sub-detail">
            Title Density: <strong>${difficulty.titleDensity}%</strong> · Install Barrier: <strong>${difficulty.installsBarrier}%</strong>
          </div>
        </div>

        <!-- 3. Strategic Opportunity -->
        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Opportunity Score</span>
            <span class="metric-badge ${opportunity.badgeClass}">${opportunity.label}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num green">${opportunity.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track">
            <div class="metric-bar-fill green" style="width: ${opportunity.score}%"></div>
          </div>
          <div class="metric-sub-detail" style="font-size:11.5px">
            ${opportunity.advice}
          </div>
        </div>

        <!-- 4. Estimated Daily Downloads -->
        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Est. Daily Downloads</span>
            <span class="metric-badge badge-blue">Rank Impact</span>
          </div>
          <div class="download-tier-list">
            <div class="tier-row"><span class="tier-name">Rank #1</span><span class="tier-val">${downloadEstimates.rank1.range} /d</span></div>
            <div class="tier-row"><span class="tier-name">Rank #2–#3</span><span class="tier-val">${downloadEstimates.rank2_3.range} /d</span></div>
            <div class="tier-row"><span class="tier-name">Rank #4–#5</span><span class="tier-val">${downloadEstimates.rank4_5.range} /d</span></div>
            <div class="tier-row"><span class="tier-name">Rank #6–#10</span><span class="tier-val">${downloadEstimates.rank6_10.range} /d</span></div>
          </div>
        </div>
      </div>

      <!-- 2-COLUMNS: Competitors vs Suggestions/Global -->
      <div class="aso-columns">
        <!-- LEFT: Competitors -->
        <div class="aso-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">🏆 Top Ranking Competitors in ${cName}</div>
            <span class="aso-panel-sub">${rankedApps.length} apps analyzed</span>
          </div>
          <div class="competitor-table-wrap">
            <table class="competitor-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>App</th>
                  <th>Title Match</th>
                  <th>Installs</th>
                  <th>Rating</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                ${competitorRows}
              </tbody>
            </table>
          </div>
        </div>

        <!-- RIGHT: Suggestions & Global -->
        <div style="display:flex;flex-direction:column;gap:1.25rem">
          <!-- Suggestions -->
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">💡 Related Long-Tail Keywords</div>
              <span class="aso-panel-sub">Click to analyze</span>
            </div>
            <div class="suggestions-grid">
              ${suggestionsHtml}
            </div>
          </div>

          <!-- Multi-Country Card -->
          <div class="aso-panel" id="countryComparisonPanel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🌐 Global Storefront Ranking</div>
              <span class="aso-panel-sub">Top App by Market</span>
            </div>
            <div id="countryComparisonBody" class="country-comp-grid">
              <button class="btn-outline" style="width:100%" onclick="loadCountryComparison('${keyword.replace(/'/g, "\\'")}')">
                Load Global Comparison (8 Countries)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function loadCountryComparison(keyword) {
  const container = document.getElementById('countryComparisonBody');
  if (!container) return;
  container.innerHTML = `<div class="loading-state" style="padding:1rem"><div class="spinner"></div><span>Querying global storefronts...</span></div>`;

  try {
    const data = await fetchJson(`${API}/api/keyword-countries?q=${encodeURIComponent(keyword)}`);
    const list = data.countries || [];

    if (!list.length) {
      container.innerHTML = `<div style="color:var(--text3);font-size:12px">No country data available</div>`;
      return;
    }

    container.innerHTML = list.map(c => {
      const topApp = c.topApp;
      const appTitle = topApp ? topApp.title : 'No app found';
      const appId = topApp?.appId || '';
      const installs = topApp?.installsText ? `(${topApp.installsText})` : '';
      const matchBadge = topApp?.titleMatch === 'exact'
        ? `<span class="badge badge-green" style="font-size:9px">Exact</span>`
        : topApp?.titleMatch === 'broad'
        ? `<span class="badge badge-blue" style="font-size:9px">Broad</span>`
        : '';

      return `
        <div class="country-comp-card">
          <div class="country-comp-left">
            <span class="country-flag">${c.flag}</span>
            <span class="country-label">${c.countryName}</span>
          </div>
          <div class="country-comp-right" ${appId ? `onclick="openDetail('${appId}')" style="cursor:pointer"` : ''}>
            <span class="country-top-app-title" title="${appTitle}">#1: ${appTitle}</span>
            <span style="font-size:10px;color:var(--accent);font-family:var(--mono)">${installs}</span>
            ${matchBadge}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="error-state" style="padding:0.5rem">Failed to load country comparisons</div>`;
  }
}

/* ── Organic App Idea Finder (Zero AI API Key) ──────── */
const ideaState = {
  packs: [],
  selectedPack: 'quick_mix',
  ideas: [],
  skippedTraps: [],
  filter: 'all',
  scanning: false,
  scanToken: 0,
  sourceLabel: '',
};

function escHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escJs(str) {
  return String(str == null ? '' : str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '&quot;');
}

function scoreColorClass(score) {
  if (score >= 70) return 'green';
  if (score >= 52) return 'blue';
  if (score >= 35) return 'yellow';
  return 'red';
}

async function loadIdeaPacks() {
  const grid = document.getElementById('ideaPackGrid');
  if (!grid) return;
  try {
    const data = await fetchJson(`${API}/api/ideas/packs`);
    ideaState.packs = data.packs || [];
    renderIdeaPacks();
  } catch (_) {
    grid.innerHTML = `<div style="font-size:12px;color:var(--text3)">Could not load niche packs.</div>`;
  }
}

function renderIdeaPacks() {
  const grid = document.getElementById('ideaPackGrid');
  if (!grid) return;
  grid.innerHTML = ideaState.packs.map(p => `
    <button type="button" class="pack-card ${p.id === ideaState.selectedPack ? 'selected' : ''}"
      onclick="selectIdeaPack('${escJs(p.id)}')" title="${escHtml(p.description)}">
      <div class="pack-card-top">
        <span>${p.icon || '💡'} ${escHtml(p.name)}</span>
        <span class="pack-card-count">${p.count}</span>
      </div>
      <div class="pack-card-desc">${escHtml(p.description)}</div>
    </button>
  `).join('');
}

window.selectIdeaPack = function(packId) {
  ideaState.selectedPack = packId;
  renderIdeaPacks();
};

window.setIdeaVerdictFilter = function(filter) {
  ideaState.filter = filter;
  document.querySelectorAll('#ideaFilterPills .chip').forEach(btn => {
    btn.classList.toggle('active-filter', btn.dataset.filter === filter);
  });
  renderIdeaResults();
};

function setIdeaProgress(pct, text, scanning = false) {
  const barWrap = document.getElementById('ideaStatusBar');
  const bar = document.getElementById('ideaProgressBar');
  const txt = document.getElementById('ideaStatusText');
  const stopBtn = document.getElementById('ideaStopBtn');
  const scoutBtn = document.getElementById('ideaScoutPackBtn');
  const expandBtn = document.getElementById('ideaExpandBtn');
  const valBtn = document.getElementById('ideaValidateBtn');

  if (barWrap) barWrap.style.display = 'flex';
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
  if (txt) txt.textContent = text;
  if (stopBtn) stopBtn.style.display = scanning ? 'inline-block' : 'none';
  if (scoutBtn) scoutBtn.disabled = scanning;
  if (expandBtn) expandBtn.disabled = scanning;
  if (valBtn) valBtn.disabled = scanning;
}

function stopIdeaScan() {
  ideaState.scanToken++;
  ideaState.scanning = false;
  setIdeaProgress(100, `Scan stopped. Showing ${ideaState.ideas.length} evaluated ideas.`, false);
}

function renderIdeaCard(idea) {
  const scColor = scoreColorClass(idea.organicScore);
  const demColor = scoreColorClass(idea.demandScore);
  const crkColor = scoreColorClass(idea.crackabilityScore);
  const wkColor = scoreColorClass(idea.weaknessScore);
  const verdictCode = idea.verdict?.code || 'RISKY';
  const wins = idea.signals?.wins || [];
  const risks = idea.signals?.risks || [];
  const top5 = (idea.competitors || []).slice(0, 4);

  const compHtml = top5.map(c => `
    <div class="idea-comp-mini" onclick="openDetail('${escJs(c.appId)}')" title="Click to inspect ${escHtml(c.title)}">
      <div class="idea-comp-mini-left">
        <span style="font-family:var(--mono);color:var(--text3);font-size:10px">#${c.rank}</span>
        ${c.icon ? `<img src="${escHtml(c.icon)}" alt="" onerror="this.style.display='none'"/>` : ''}
        <span class="idea-comp-mini-name">${escHtml(c.title)}</span>
      </div>
      <div class="idea-comp-mini-meta">
        <span style="color:${(c.minInstalls || 0) <= 100000 ? 'var(--accent)' : ((c.minInstalls || 0) >= 10000000 ? 'var(--red)' : 'var(--text2)')}">${escHtml(c.installsText || fmtInstalls(c.minInstalls))}</span>
        <span style="color:${c.score > 0 && c.score < 4.2 ? 'var(--orange)' : 'var(--yellow)'}">${c.score ? c.score.toFixed(1) + '★' : '—'}</span>
      </div>
    </div>
  `).join('');

  return `
    <div class="idea-card verdict-${verdictCode}">
      <div class="idea-card-header">
        <div>
          <div class="idea-card-title">${escHtml(idea.ideaTitle)}</div>
          <div class="idea-card-kw">Query: "${escHtml(idea.keyword)}" · ${idea.countryInfo?.flag || '🌐'} ${(idea.country || 'us').toUpperCase()}</div>
        </div>
        <div class="idea-score-pill" title="Organic Win Score (0-100)">
          <div class="idea-score-num ${scColor}">${idea.organicScore}</div>
          <div class="idea-score-sub">Win Score</div>
        </div>
      </div>

      <div class="idea-verdict-row">
        <span class="badge ${idea.verdict?.badgeClass || 'badge-gray'}" style="font-size:11px;padding:3px 9px">${escHtml(idea.verdict?.label || 'Evaluated')}</span>
        <span class="idea-est-daily" title="${escHtml(idea.estimatedDaily?.note || '')}">Est. Indie: <strong>${escHtml(idea.estimatedDaily?.label || '—')}</strong></span>
      </div>

      <div class="idea-bars">
        <div class="idea-bar-item">
          <div class="idea-bar-top"><span>Demand</span><strong>${idea.demandScore}</strong></div>
          <div class="idea-mini-track"><div class="idea-mini-fill ${demColor}" style="width:${idea.demandScore}%"></div></div>
        </div>
        <div class="idea-bar-item">
          <div class="idea-bar-top"><span>Crackable</span><strong>${idea.crackabilityScore}</strong></div>
          <div class="idea-mini-track"><div class="idea-mini-fill ${crkColor}" style="width:${idea.crackabilityScore}%"></div></div>
        </div>
        <div class="idea-bar-item">
          <div class="idea-bar-top"><span>Weak Comp</span><strong>${idea.weaknessScore}</strong></div>
          <div class="idea-mini-track"><div class="idea-mini-fill ${wkColor}" style="width:${idea.weaknessScore}%"></div></div>
        </div>
      </div>

      <div class="idea-stats-row">
        <div class="stat-box">
          <div class="stat-label">≤100K Top8</div>
          <div class="stat-value ${idea.stats.under100kCount >= 2 ? 'green' : ''}">${idea.stats.under100kCount}/${idea.stats.totalAnalyzed}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Avg Rating</div>
          <div class="stat-value yellow">${idea.stats.avgRating || '—'}★</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Stale 6m+</div>
          <div class="stat-value">${idea.stats.stale180Count}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Median Inst</div>
          <div class="stat-value">${fmtInstalls(idea.stats.medianInstalls)}</div>
        </div>
      </div>

      <div class="idea-signals">
        ${wins.slice(0, 2).map(w => `<div class="signal-win">${escHtml(w)}</div>`).join('')}
        ${risks.slice(0, 2).map(r => `<div class="signal-risk">${escHtml(r)}</div>`).join('')}
      </div>

      ${compHtml ? `
        <div class="idea-comp-strip">
          <div class="idea-comp-strip-title">Top 4 Play Store Competitors (Installs · Rating)</div>
          ${compHtml}
        </div>
      ` : ''}

      <div class="idea-card-actions">
        <button class="btn-accent" onclick="openIdeaBlueprint('${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}')">
          🛠 Build Blueprint &amp; Pain Points
        </button>
        <button class="btn-outline" style="flex:0 0 auto" onclick="quickAnalyzeKeyword('${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}')">
          📊 ASO
        </button>
      </div>
    </div>
  `;
}

function renderIdeaResults() {
  const out = document.getElementById('ideaResults');
  if (!out) return;

  const all = [...ideaState.ideas].sort((a, b) => b.organicScore - a.organicScore);
  const filtered = all.filter(item => {
    if (ideaState.filter === 'all') return true;
    if (ideaState.filter === 'AVOID') return ['AVOID', 'LOW_DEMAND'].includes(item.verdict?.code);
    return item.verdict?.code === ideaState.filter;
  });

  const buildCount = all.filter(i => i.verdict?.code === 'BUILD').length;
  const promCount = all.filter(i => i.verdict?.code === 'PROMISING').length;
  const avoidCount = all.filter(i => ['AVOID', 'LOW_DEMAND'].includes(i.verdict?.code)).length;
  const best = all[0];

  const skippedHtml = ideaState.skippedTraps.length
    ? `<div class="hint-bar" style="margin-bottom:14px;background:rgba(255,90,90,0.06);border-color:rgba(255,90,90,0.22)">
         <span class="hint-icon">🛡️</span>
         <span>Auto-skipped <strong>${ideaState.skippedTraps.length} dead/saturated trap${ideaState.skippedTraps.length > 1 ? 's' : ''}</strong>: ${ideaState.skippedTraps.map(t => `<code>${escHtml(t.keyword)}</code>`).join(', ')}</span>
       </div>`
    : '';

  const summaryHtml = all.length ? `
    <div class="idea-summary-strip">
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Niches Analyzed</div>
        <div class="idea-sum-val">${all.length}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">🟢 Green Ocean (Build)</div>
        <div class="idea-sum-val green">${buildCount}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">🔵 Promising Niches</div>
        <div class="idea-sum-val blue">${promCount}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">🔴 Avoid / Red Ocean</div>
        <div class="idea-sum-val red">${avoidCount}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Top Opportunity</div>
        <div class="idea-sum-val green" style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${escHtml(best?.ideaTitle || '')}">${best ? `${escHtml(best.ideaTitle)} (${best.organicScore})` : '—'}</div>
      </div>
    </div>
  ` : '';

  if (!filtered.length) {
    out.innerHTML = summaryHtml + skippedHtml + `
      <div class="empty-state" style="height:220px">
        <div class="empty-icon">💡</div>
        <p>${all.length ? 'No ideas match this verdict filter.' : 'Scanning Play Store niches...'}</p>
      </div>`;
    return;
  }

  out.innerHTML = summaryHtml + skippedHtml + `<div class="idea-grid">${filtered.map(renderIdeaCard).join('')}</div>`;
}

async function runBatchEvaluation(keywords, sourceLabel, skippedTraps = []) {
  const token = ++ideaState.scanToken;
  ideaState.scanning = true;
  ideaState.ideas = [];
  ideaState.skippedTraps = skippedTraps;
  ideaState.sourceLabel = sourceLabel;
  ideaState.filter = 'all';
  document.querySelectorAll('#ideaFilterPills .chip').forEach(btn => {
    btn.classList.toggle('active-filter', btn.dataset.filter === 'all');
  });

  const country = document.getElementById('ideaCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const total = keywords.length;
  let completed = 0;

  setIdeaProgress(5, `Scouting ${total} niches in ${country.toUpperCase()} (${sourceLabel})...`, true);
  renderLoading(document.getElementById('ideaResults'), `Analyzing live Play Store SERPs for ${sourceLabel}...`);

  // Process in parallel batches of 2 so cards appear live and never time out
  const batchSize = 2;
  for (let i = 0; i < keywords.length; i += batchSize) {
    if (ideaState.scanToken !== token) return;
    const batch = keywords.slice(i, i + batchSize);
    const settled = await Promise.all(
      batch.map(kw =>
        fetchJson(`${API}/api/ideas/evaluate?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}`).catch(() => null)
      )
    );
    if (ideaState.scanToken !== token) return;

    for (const item of settled) {
      completed++;
      if (item && item.keyword) {
        ideaState.ideas.push(item);
      }
    }

    const pct = Math.round((completed / Math.max(total, 1)) * 100);
    setIdeaProgress(pct, `Analyzed ${completed}/${total} niches (${sourceLabel}) — live sorted by Organic Win Score...`, completed < total);
    renderIdeaResults();
  }

  ideaState.scanning = false;
  const winners = ideaState.ideas.filter(i => i.verdict?.code === 'BUILD').length;
  setIdeaProgress(100, `Done! Analyzed ${ideaState.ideas.length} niches in ${country.toUpperCase()} — found ${winners} Green Ocean idea${winners === 1 ? '' : 's'}.`, false);
}

async function scoutSelectedPack() {
  const pack = ideaState.packs.find(p => p.id === ideaState.selectedPack);
  const limit = parseInt(document.getElementById('ideaScanLimit')?.value || '10', 10);
  if (!pack || !pack.keywords?.length) {
    await loadIdeaPacks();
  }
  const activePack = ideaState.packs.find(p => p.id === ideaState.selectedPack) || ideaState.packs[0];
  if (!activePack) return;
  const keywords = activePack.keywords.slice(0, limit);
  await runBatchEvaluation(keywords, activePack.name);
}

async function expandAndScoreSeed(customSeed) {
  const input = document.getElementById('ideaSeedInput');
  const seed = (customSeed != null ? customSeed : input?.value || '').trim();
  if (!seed) {
    renderError(document.getElementById('ideaResults'), 'Enter a topic word first (e.g. converter, detector, meter, tracker, remote, pdf).');
    return;
  }
  if (input && customSeed != null) input.value = customSeed;

  const country = document.getElementById('ideaCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const limit = parseInt(document.getElementById('ideaScanLimit')?.value || '10', 10);
  const skipDead = document.getElementById('ideaSkipDead')?.checked !== false;

  setIdeaProgress(8, `Querying Google Play Autocomplete to expand "${seed}"...`, true);
  renderLoading(document.getElementById('ideaResults'), `Harvesting real Google Play user searches for "${seed}"...`);

  try {
    const expanded = await fetchJson(
      `${API}/api/ideas/expand?seed=${encodeURIComponent(seed)}&country=${country}&lang=${lang}&limit=${limit}&skipDeadTraps=${skipDead}`
    );
    const candidates = expanded.candidates || [];
    if (!candidates.length) {
      setIdeaProgress(0, 'No candidate ideas found for that seed.', false);
      renderError(document.getElementById('ideaResults'), `No safe autocomplete ideas found for "${seed}". Try another utility keyword or uncheck "Skip Dead Traps".`);
      return;
    }
    await runBatchEvaluation(candidates, `Topic: "${seed}"`, expanded.skippedTraps || []);
  } catch (err) {
    setIdeaProgress(0, 'Expansion failed.', false);
    renderError(document.getElementById('ideaResults'), err.message || 'Could not expand seed topic.');
  }
}

window.quickExpandIdea = function(seed) {
  switchTab('ideas');
  expandAndScoreSeed(seed);
};

window.runIdeaBenchmark = function() {
  switchTab('ideas');
  runBatchEvaluation(
    ['ebook converter', 'speed camera detector', 'qr scanner', 'video downloader'],
    'Winners vs Dead Benchmark'
  );
};

async function validateSingleIdea(customIdea) {
  const input = document.getElementById('ideaSeedInput');
  const q = (customIdea != null ? customIdea : input?.value || '').trim();
  if (!q) {
    renderError(document.getElementById('ideaResults'), 'Type an app idea to validate (e.g. "heic to jpg converter" or "speed camera detector").');
    return;
  }
  if (input && customIdea != null) input.value = q;

  const country = document.getElementById('ideaCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';

  setIdeaProgress(25, `Validating "${q}" & mining competitor 1–3★ reviews...`, true);
  renderLoading(document.getElementById('ideaResults'), `Evaluating "${q}" in ${country.toUpperCase()} + mining competitor review pain points...`);

  try {
    const data = await fetchJson(`${API}/api/ideas/blueprint?q=${encodeURIComponent(q)}&country=${country}&lang=${lang}`);
    ideaState.ideas = [data, ...ideaState.ideas.filter(i => i.keyword.toLowerCase() !== data.keyword.toLowerCase())];
    ideaState.skippedTraps = [];
    setIdeaProgress(100, `Validated "${data.ideaTitle}" — Score: ${data.organicScore}/100 (${data.verdict?.label})`, false);
    renderIdeaResults();
    renderBlueprintModal(data);
  } catch (err) {
    setIdeaProgress(0, 'Validation failed.', false);
    renderError(document.getElementById('ideaResults'), err.message || 'Could not validate app idea.');
  }
}

window.openIdeaBlueprint = async function(keyword, country) {
  const overlay = document.getElementById('modalOverlay');
  const modalEl = overlay?.querySelector('.modal');
  const body = document.getElementById('modalBody');
  if (!overlay || !body) return;

  modalEl?.classList.add('modal-wide');
  overlay.classList.add('open');
  body.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Mining competitor 1★–3★ reviews &amp; building Launch Blueprint for "${escHtml(keyword)}"…</span></div>`;

  const ctry = country || document.getElementById('ideaCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  try {
    const data = await fetchJson(`${API}/api/ideas/blueprint?q=${encodeURIComponent(keyword)}&country=${ctry}&lang=${lang}`);
    renderBlueprintModal(data);
  } catch (err) {
    body.innerHTML = `<div class="error-state">⚠ ${escHtml(err.message || 'Failed to build blueprint')}</div>`;
  }
};

function renderBlueprintModal(data) {
  const overlay = document.getElementById('modalOverlay');
  const modalEl = overlay?.querySelector('.modal');
  const body = document.getElementById('modalBody');
  if (!overlay || !body) return;

  modalEl?.classList.add('modal-wide');
  overlay.classList.add('open');

  const bp = data.blueprint || {};
  const scColor = scoreColorClass(data.organicScore);
  const painPoints = bp.painPoints || [];
  const mvpFeatures = bp.mvpFeatures || [];
  const kit = bp.asoKit || {};

  const painHtml = painPoints.length
    ? painPoints.map(p => `
        <div class="pain-card">
          <div class="pain-header">
            <span>${p.icon || '⚠️'} ${escHtml(p.label)}</span>
            <span class="badge badge-red">${p.count} complaint${p.count > 1 ? 's' : ''} (${p.sharePct}%)</span>
          </div>
          <div class="pain-fix">💡 How to win: ${escHtml(p.mvpFix)}</div>
          ${(p.quotes || []).map(q => `
            <div class="pain-quote">
              "${escHtml(q.text)}"
              <div class="pain-quote-meta">${'★'.repeat(q.score || 1)}${'☆'.repeat(5 - (q.score || 1))} · ${escHtml(q.appTitle)} ${q.date ? '· ' + q.date : ''}</div>
            </div>
          `).join('')}
        </div>
      `).join('')
    : `<div style="font-size:12.5px;color:var(--text3)">No concentrated 1★–3★ complaint cluster detected in the newest competitor reviews. Focus on speed, clean UX, and exact-match ASO.</div>`;

  const mvpHtml = mvpFeatures.map(f => `
    <div class="mvp-item">
      <div class="mvp-item-title">
        <span>✦ ${escHtml(f.title)}</span>
        <span class="badge badge-gray">${escHtml(f.source || '')}</span>
      </div>
      <div class="mvp-item-detail">${escHtml(f.detail)}</div>
    </div>
  `).join('');

  const compRows = (data.competitors || []).map(c => `
    <tr onclick="openDetail('${escJs(c.appId)}')" title="Click to inspect app details">
      <td class="comp-rank">#${c.rank}</td>
      <td>
        <div class="comp-app-cell">
          ${c.icon ? `<img class="comp-icon" src="${escHtml(c.icon)}" alt=""/>` : '<div class="comp-icon">📱</div>'}
          <div class="comp-app-info">
            <div class="comp-title">${escHtml(c.title)}</div>
            <div class="comp-dev">${escHtml(c.developer)}</div>
          </div>
        </div>
      </td>
      <td style="font-family:var(--mono);color:${(c.minInstalls || 0) <= 100000 ? 'var(--accent)' : 'var(--text)'};font-weight:600">${escHtml(c.installsText || fmtInstalls(c.minInstalls))}</td>
      <td style="font-family:var(--mono);color:${c.score > 0 && c.score < 4.2 ? 'var(--orange)' : 'var(--yellow)'};font-weight:600">${c.score ? c.score.toFixed(1) + '★' : '—'}</td>
      <td style="font-family:var(--mono);font-size:11px;color:var(--text2)">${c.estDailyVel != null ? '~' + c.estDailyVel + '/d' : '—'}</td>
      <td style="font-family:var(--mono);font-size:11px;color:${(c.daysSinceUpdate || 0) >= 180 ? 'var(--accent)' : 'var(--text3)'}">${c.updated || '—'}</td>
    </tr>
  `).join('');

  body.innerHTML = `
    <div class="blueprint-wrap">
      <!-- HERO -->
      <div class="keyword-hero" style="padding:1rem 1.25rem">
        <div class="keyword-hero-left">
          <div class="keyword-title-row">
            <span class="keyword-title">${escHtml(data.ideaTitle)}</span>
            <span class="keyword-country-pill">${data.countryInfo?.flag || '🌐'} ${escHtml(data.countryInfo?.name || data.country)}</span>
            <span class="badge ${data.verdict?.badgeClass || 'badge-gray'}" style="font-size:11.5px;padding:4px 10px">${escHtml(data.verdict?.label || '')}</span>
          </div>
          <div style="font-size:12.5px;color:var(--text2)">${escHtml(data.verdict?.summary || '')}</div>
          <div class="keyword-hero-meta" style="margin-top:4px">
            <div>Est. Indie Organic: <span>${escHtml(data.estimatedDaily?.label || '—')}</span></div>
            <div>Demand: <span>${data.demandScore}/100</span></div>
            <div>Crackability: <span>${data.crackabilityScore}/100</span></div>
            <div>Competitor Weakness: <span>${data.weaknessScore}/100</span></div>
          </div>
        </div>
        <div class="idea-score-pill" style="padding:10px 16px">
          <div class="idea-score-num ${scColor}" style="font-size:30px">${data.organicScore}</div>
          <div class="idea-score-sub">Win Score</div>
        </div>
      </div>

      <!-- SIGNALS -->
      <div class="bp-section">
        <div class="bp-section-title">
          <span>📊 Market Research Verdict Signals</span>
          <span>Top ${data.stats?.totalAnalyzed || 0} Play Store SERP</span>
        </div>
        <div class="idea-signals">
          ${(data.signals?.wins || []).map(w => `<div class="signal-win">${escHtml(w)}</div>`).join('')}
          ${(data.signals?.risks || []).map(r => `<div class="signal-risk">${escHtml(r)}</div>`).join('')}
        </div>
      </div>

      <!-- PAIN POINT MINING -->
      <div class="bp-section">
        <div class="bp-section-title">
          <span>🔥 Competitor 1★–3★ Review Pain Points (Live Mined · No AI Key)</span>
          <span>${bp.negativeReviewsAnalyzed || 0} negative / ${bp.reviewsAnalyzed || 0} recent reviews</span>
        </div>
        ${painHtml}
      </div>

      <!-- MVP DIFFERENTIATORS + MONETIZATION -->
      <div class="bp-section">
        <div class="bp-section-title"><span>🛠 Recommended MVP Differentiators &amp; Monetization</span></div>
        <div class="mvp-list">${mvpHtml}</div>
        <div class="hint-bar" style="margin-top:10px">
          <span class="hint-icon">💰</span>
          <span><strong>Monetization Strategy:</strong> ${escHtml(bp.monetization || '')}</span>
        </div>
      </div>

      <!-- ASO LAUNCH KIT -->
      <div class="bp-section">
        <div class="bp-section-title"><span>🚀 Play Store ASO Launch Kit</span></div>
        <div class="aso-kit-box">
          <div class="aso-kit-field">
            <div class="aso-kit-lbl"><span>Suggested Play Store Title</span><span>${kit.titleChars || 0} / 30 chars</span></div>
            <div class="aso-kit-val">${escHtml(kit.recommendedTitle || '')}</div>
          </div>
          <div class="aso-kit-field">
            <div class="aso-kit-lbl"><span>Suggested Short Description</span><span>${kit.shortDescChars || 0} / 80 chars</span></div>
            <div class="aso-kit-val">${escHtml(kit.recommendedShortDesc || '')}</div>
          </div>
          <div class="aso-kit-field">
            <div class="aso-kit-lbl"><span>Target Long-Tail Keywords (Click to Run Deep ASO)</span></div>
            <div class="extracted-chips">
              ${(kit.secondaryKeywords || []).map(kw => `
                <span class="kw-chip" onclick="closeModal();quickAnalyzeKeyword('${escJs(kw)}', '${escJs(data.country || 'us')}')">
                  ${escHtml(kw)}
                </span>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- FULL TOP 8 TABLE -->
      <div class="bp-section">
        <div class="bp-section-title"><span>🏆 Top 8 Ranking Competitors Breakdown</span><span>Click any app for full details</span></div>
        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead>
              <tr><th>#</th><th>App</th><th>Installs</th><th>Rating</th><th>Velocity</th><th>Updated</th></tr>
            </thead>
            <tbody>${compRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

/* ── Init ───────────────────────────────────────────── */
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') closeModal();
  if(e.key==='Enter'&&e.target.id==='ideaSeedInput') validateSingleIdea();
  if(e.key==='Enter'&&e.target.id==='searchQuery') runSearch();
  if(e.key==='Enter'&&e.target.id==='keywordInput') runKeywordAnalysis();
  if(e.key==='Enter'&&e.target.id==='lookupId') runLookup();
  if(e.key==='Enter'&&e.target.id==='devId') runDev();
});
document.addEventListener('DOMContentLoaded',()=>{
  loadIdeaPacks();
  loadCategories();
  loadTrendingSources()
    .then(counts => {
      const scope = selectedTrendingScope(counts);
      setTrendingStatus(`Ready to scan ${scope.label}: ${counts.categories} categories + ${counts.keywords} keywords.`);
    })
    .then(refreshTrendingCacheStatus)
    .catch(() => {});
  document.querySelectorAll('.nav-item').forEach(el=>el.addEventListener('click',()=>switchTab(el.dataset.tab)));
  document.getElementById('searchBtn').addEventListener('click',runSearch);
  document.getElementById('searchQuery').addEventListener('input', e => {
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(() => fetchSuggestions(e.target.value.trim()), 280);
  });
  document.getElementById('searchQuery').addEventListener('keydown', e => {
    const list = document.getElementById('suggestList');
    const items = list.querySelectorAll('li');
    if (!items.length) return;
    if (e.key === 'ArrowDown') { suggestActive = Math.min(suggestActive+1, items.length-1); items.forEach((el,i)=>el.classList.toggle('active',i===suggestActive)); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { suggestActive = Math.max(suggestActive-1, 0); items.forEach((el,i)=>el.classList.toggle('active',i===suggestActive)); e.preventDefault(); }
    else if (e.key === 'Enter' && suggestActive >= 0) { pickSuggest(items[suggestActive].textContent); e.stopPropagation(); }
    else if (e.key === 'Escape') { closeSuggest(); }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.autocomplete-wrap')) {
      closeSuggest();
      closeKeywordSuggest();
    }
  });

  // Keyword ASO listeners
  const kwBtn = document.getElementById('keywordAnalyzeBtn');
  if (kwBtn) kwBtn.addEventListener('click', () => runKeywordAnalysis());

  const kwInput = document.getElementById('keywordInput');
  if (kwInput) {
    kwInput.addEventListener('input', e => {
      clearTimeout(keywordSuggestTimer);
      keywordSuggestTimer = setTimeout(() => fetchKeywordSuggestions(e.target.value.trim()), 280);
    });
    kwInput.addEventListener('keydown', e => {
      const list = document.getElementById('keywordSuggestList');
      if (!list) return;
      const items = list.querySelectorAll('li');
      if (!items.length) return;
      if (e.key === 'ArrowDown') { keywordSuggestActive = Math.min(keywordSuggestActive+1, items.length-1); items.forEach((el,i)=>el.classList.toggle('active',i===keywordSuggestActive)); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { keywordSuggestActive = Math.max(keywordSuggestActive-1, 0); items.forEach((el,i)=>el.classList.toggle('active',i===keywordSuggestActive)); e.preventDefault(); }
      else if (e.key === 'Enter' && keywordSuggestActive >= 0) { pickKeywordSuggest(items[keywordSuggestActive].textContent); e.stopPropagation(); }
      else if (e.key === 'Escape') { closeKeywordSuggest(); }
    });
  }

  const kwCountry = document.getElementById('keywordCountry');
  if (kwCountry) {
    kwCountry.addEventListener('change', () => {
      const val = document.getElementById('keywordInput')?.value?.trim();
      if (val) runKeywordAnalysis();
    });
  }

  document.getElementById('ideaScoutPackBtn')?.addEventListener('click', scoutSelectedPack);
  document.getElementById('ideaExpandBtn')?.addEventListener('click', () => expandAndScoreSeed());
  document.getElementById('ideaValidateBtn')?.addEventListener('click', () => validateSingleIdea());
  document.getElementById('ideaStopBtn')?.addEventListener('click', stopIdeaScan);

  document.getElementById('topBtn').addEventListener('click',runTop);
  document.getElementById('trendingBtn').addEventListener('click',()=>runTrendingDiscovery());
  document.getElementById('trendingSort').addEventListener('change',renderTrendingGrid);
  document.getElementById('trendingAutoRefresh').addEventListener('change',updateTrendingAutoRefresh);
  document.getElementById('trendingRefreshMinutes').addEventListener('change',updateTrendingAutoRefresh);
  ['trendingDaysBack','trendingMinRating','trendingMinInstalls','trendingMaxResults','trendingCountry','globalLang'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', refreshTrendingCacheStatus);
  });
  document.getElementById('lookupBtn').addEventListener('click',()=>runLookup());
  document.getElementById('devBtn').addEventListener('click',()=>runDev());
  document.getElementById('menuToggle').addEventListener('click',()=>document.getElementById('sidebar').classList.toggle('open'));
});
