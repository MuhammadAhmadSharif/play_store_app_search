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

/* ── Shared History & CSV Export Helpers ────────────── */
function getHistory(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function saveHistory(storageKey, val) {
  const clean = String(val || '').trim();
  if (!clean) return;
  try {
    const next = [clean, ...getHistory(storageKey).filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {}
}
function downloadCsv(filename, headers, rows) {
  const escCell = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escCell).join(','), ...rows.map(r => r.map(escCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
function deriveNichePhrase(app) {
  const raw = String(app?.title || '').split(/[-:|–—·(]/)[0].trim();
  const words = raw.split(/\s+/).filter(Boolean).slice(0, 3).join(' ');
  return words || app?.title || '';
}

/* ── Shared Clipboard Copy Helper (with fallback) ───── */
window._copyBuffer = {};
window.copyTextWithFeedback = async function(text, btnEl) {
  const val = String(text == null ? '' : text);
  if (!val) return;
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(val);
      ok = true;
    }
  } catch {}
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      ok = true;
    } catch {}
  }
  if (btnEl && ok) {
    const orig = btnEl.dataset.origLabel || btnEl.textContent;
    btnEl.dataset.origLabel = orig;
    btnEl.textContent = '✓ Copied!';
    btnEl.classList.add('copied-ok');
    clearTimeout(btnEl._copyTimer);
    btnEl._copyTimer = setTimeout(() => {
      btnEl.textContent = orig;
      btnEl.classList.remove('copied-ok');
    }, 1600);
  }
};
window.copyFromBuffer = function(key, btnEl) {
  const val = window._copyBuffer[key];
  if (val != null) window.copyTextWithFeedback(val, btnEl);
};
window.copyElementValue = function(elId, btnEl) {
  const el = document.getElementById(elId);
  if (el && el.value.trim()) window.copyTextWithFeedback(el.value, btnEl);
};
window.copyListingAll = function(btnEl) {
  const t = document.getElementById('listTitle')?.value.trim() || '';
  const s = document.getElementById('listShort')?.value.trim() || '';
  const f = document.getElementById('listFull')?.value.trim() || '';
  const parts = [];
  if (t) parts.push(`Title:\n${t}`);
  if (s) parts.push(`Short Description:\n${s}`);
  if (f) parts.push(`Full Description:\n${f}`);
  if (parts.length) window.copyTextWithFeedback(parts.join('\n\n'), btnEl);
};
window.formatCompetitorsCopyText = function(heading, apps) {
  if (!Array.isArray(apps) || !apps.length) return '';
  const header = `=== ${heading} (${apps.length} apps) ===`;
  const blocks = apps.map((a, idx) => {
    const rank = a.rank || (idx + 1);
    const installs = a.installsText || a.installs || (a.minInstalls ? fmtInstalls(a.minInstalls) : '—');
    const rating = a.score != null && a.score !== '—' ? `${a.score}★` : '—';
    const lines = [
      `#${rank} | ${a.title || 'Unknown'} (${a.appId || ''}) | ${installs} | ${rating}`,
      `Title: ${a.title || ''}`,
    ];
    if (a.summary) lines.push(`Short Description: ${a.summary}`);
    if (a.description) lines.push(`Full Description:\n${a.description}`);
    return lines.join('\n');
  });
  return `${header}\n\n${blocks.join('\n\n----------------------------------------\n\n')}`;
};
window.copySearchCompetitors = function(btnEl) {
  const apps = getFilteredSearchApps();
  if (!apps.length) return;
  const label = searchState.lastQuery
    ? `TOP SEARCH APPS FOR "${searchState.lastQuery}" (${(searchState.lastCountry || 'us').toUpperCase()})`
    : `PLAY STORE APPS (${(searchState.lastCountry || 'us').toUpperCase()})`;
  window.copyTextWithFeedback(window.formatCompetitorsCopyText(label, apps), btnEl);
};
window.sendAppToListingOptimizer = function(keyPrefix) {
  const title = window._copyBuffer[`${keyPrefix}:title`] || '';
  const summary = window._copyBuffer[`${keyPrefix}:summary`] || '';
  const desc = window._copyBuffer[`${keyPrefix}:desc`] || '';
  closeModal();
  switchTab('studio');
  switchStudioTool('listing');
  if (document.getElementById('listTitle')) document.getElementById('listTitle').value = title;
  if (document.getElementById('listShort')) document.getElementById('listShort').value = summary;
  if (document.getElementById('listFull')) document.getElementById('listFull').value = desc;
  if (typeof updateListingCounters === 'function') updateListingCounters();
};

/* ── Badges ─────────────────────────────────────────── */
function makeBadges(app) {
  const b = [];
  if (app._isExactPackage || (app._relevance && app._relevance >= 3500)) {
    b.push(`<span class="badge" style="background:rgba(139,92,246,0.2);color:#c084fc;border:1px solid rgba(139,92,246,0.45);font-weight:700;">🎯 Top Match</span>`);
  }
  if (app.estDailyVel && app.estDailyVel >= 5) {
    b.push(`<span class="badge badge-vel" title="Estimated daily organic install velocity">🔥 ${fmtNum(app.estDailyVel)}/d</span>`);
  }
  if (app.ageDays != null && app.ageDays <= 90) {
    b.push(`<span class="badge badge-new">${app.ageDays}d old</span>`);
  } else if (app._isNew) {
    b.push(`<span class="badge badge-new">NEW</span>`);
  }
  if (app._matchedSource) {
    b.push(`<span class="badge badge-source" title="Discovered via ${escHtml(app._matchedSource)}">${escHtml(app._matchedSource)}</span>`);
  }
  if (app.free != null) b.push(app.free ? `<span class="badge badge-green">Free</span>` : `<span class="badge badge-yellow">Paid ${app.priceText||''}</span>`);
  if (app.editorsChoice) b.push(`<span class="badge badge-blue">Editor's choice</span>`);
  if (app.offersIAP)     b.push(`<span class="badge badge-orange">IAP</span>`);
  if (app.adSupported)   b.push(`<span class="badge badge-gray">Ads</span>`);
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
  const nichePhrase = deriveNichePhrase(app);
  const ctry = app._sourceCountry || document.getElementById('searchCountry')?.value || 'us';
  return `
<div class="app-card" onclick="openDetail('${escJs(app.appId)}')">
  <div class="card-top">
    <div>${iconEl(app)}</div>
    <div class="card-info">
      <div class="card-title">${escHtml(app.title||'Unknown')}</div>
      <div class="card-dev">${escHtml(app.developer||'—')}</div>
      <div class="card-badges">${makeBadges(app)}</div>
    </div>
    ${rank != null ? `<div class="rank-badge">#${rank+1}</div>` : ''}
  </div>
  <div class="card-stats">
    <div class="stat-box"><div class="stat-label">Installs</div><div class="stat-value ${(app.minInstalls||0) <= 100000 ? 'green' : ''}">${fmtInstalls(app.minInstalls)}</div></div>
    <div class="stat-box"><div class="stat-label">Rating</div><div class="stat-value yellow">${fmtRating(app.score)}</div></div>
    <div class="stat-box"><div class="stat-label">Released</div><div class="stat-value">${relStr}</div></div>
    <div class="stat-box"><div class="stat-label">Updated</div><div class="stat-value">${fmtDate(app.updated)}</div></div>
  </div>
  ${app.summary?`<div class="card-summary">${escHtml(app.summary)}</div>`:''}
  <div class="card-footer-actions" onclick="event.stopPropagation()">
    <button type="button" class="card-mini-btn" onclick="openIdeaBlueprint('${escJs(nichePhrase)}', '${escJs(ctry)}')" title="Validate this app's niche & mine competitor pain points">💡 Niche Blueprint</button>
    <button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(nichePhrase)}', '${escJs(ctry)}')" title="Run Keyword ASO analysis">⌗ ASO</button>
  </div>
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

  const copyKey = `app_${(app.appId || 'detail').replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const fullDescText = app.description || app.summary || '';
  const titleAndDescText = [
    app.title ? `Title:\n${app.title}` : '',
    app.summary ? `Short Description:\n${app.summary}` : '',
    app.description ? `Description:\n${app.description}` : '',
  ].filter(Boolean).join('\n\n');

  window._copyBuffer[`${copyKey}:title`] = app.title || '';
  window._copyBuffer[`${copyKey}:summary`] = app.summary || '';
  window._copyBuffer[`${copyKey}:desc`] = fullDescText;
  window._copyBuffer[`${copyKey}:all`] = titleAndDescText;

  const watched = typeof window.isAppWatched === 'function' && window.isAppWatched(app.appId);
  const fullDescHtml = app.description
    ? `<div class="detail-section-header">
         <div class="detail-section-title" style="margin:0">Full Store Description (${app.description.length.toLocaleString()} chars)</div>
         <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('${copyKey}:desc', this)">📋 Copy Description</button>
       </div>
       <div class="detail-full-desc">${escHtml(app.description)}</div>`
    : '';
  let privacyHtml = '';
  if (app.dataSafety || (Array.isArray(app.permissions) && app.permissions.length)) {
    const sharedCnt = app.dataSafety?.sharedData?.length || 0;
    const collCnt = app.dataSafety?.collectedData?.length || 0;
    const permCnt = Array.isArray(app.permissions) ? app.permissions.length : 0;
    privacyHtml = `
      <div class="detail-section-title">Data Safety &amp; Permissions</div>
      <div class="privacy-summary-pills">
        <span class="badge ${sharedCnt === 0 ? 'badge-green' : 'badge-orange'}">Shared Data: ${sharedCnt}</span>
        <span class="badge ${collCnt === 0 ? 'badge-green' : 'badge-yellow'}">Collected Data: ${collCnt}</span>
        <span class="badge badge-gray">Permissions: ${permCnt}</span>
      </div>
      ${permCnt ? `<div style="font-size:11px;color:var(--text3);font-family:var(--mono);margin-top:6px">${escHtml(app.permissions.slice(0, 8).map(p => p.permission || String(p)).join(' · '))}</div>` : ''}
    `;
  }

  return `
<div class="detail-card">
  <div class="detail-hero">${icon}
    <div style="flex:1;min-width:0">
      <div class="detail-title-row">
        <div class="detail-title">${escHtml(app.title||'Unknown')}</div>
        <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('${copyKey}:title', this)" title="Copy application title">📋 Copy Title</button>
      </div>
      <div class="detail-dev">${escHtml(app.developer||'—')} · <span style="color:var(--text3);font-size:11px;font-family:var(--mono)">${escHtml(app.appId||'')}</span></div>
      <div class="detail-badges">${makeBadges(app)}</div>
    </div>
  </div>
  <div class="detail-stats">
    <div class="dstat"><div class="dstat-label">Installs</div><div class="dstat-value green">${fmtInstalls(app.minInstalls)}</div></div>
    <div class="dstat"><div class="dstat-label">Rating</div><div class="dstat-value yellow">${fmtRating(app.score)}</div></div>
    <div class="dstat"><div class="dstat-label">Reviews</div><div class="dstat-value">${fmtNum(app.reviews)}</div></div>
    <div class="dstat"><div class="dstat-label">Est. Velocity</div><div class="dstat-value">${app.estDailyVel ? fmtNum(app.estDailyVel) + '/d' : (app.priceText||(app.free?'Free':'—'))}</div></div>
  </div>
  <div class="detail-body">
    ${app.summary?`<div class="detail-section-header"><div class="detail-section-title" style="margin:0">Summary</div><button type="button" class="copy-inline-btn" onclick="copyFromBuffer('${copyKey}:summary', this)">📋 Copy Summary</button></div><div class="detail-summary">${escHtml(app.summary)}</div>`:''}
    ${screenshots}
    ${fullDescHtml}
    ${privacyHtml}
    ${app.recentChanges?`<div class="detail-section-title">Recent changes</div><div class="detail-summary">${escHtml(app.recentChanges)}</div>`:''}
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
    <div class="detail-actions" style="flex-wrap:wrap">
      <button type="button" class="btn-outline" onclick="copyFromBuffer('${copyKey}:all', this)">📋 Copy Title + Desc</button>
      <button type="button" class="btn-outline" onclick="sendAppToListingOptimizer('${copyKey}')">✍️ Open in Optimizer</button>
      <button class="btn-outline" onclick="this.textContent=toggleWatchApp('${escJs(app.appId)}','${escJs(app.title||'')}','${escJs(app.developer||'')}','${escJs(app.installs||fmtInstalls(app.minInstalls))}','${escJs(fmtRating(app.score))}','${escJs(app.icon||'')}')?'★ Watched':'☆ Watch'">${watched ? '★ Watched' : '☆ Watch'}</button>
      <button class="btn-outline" onclick="trackAppInStudio('${escJs(app.appId)}', '${escJs(deriveNichePhrase(app))}')">📈 Track Ranks</button>
      <button class="btn-outline" onclick="quickReviewSentiment('${escJs(app.appId)}')">💬 Review Sentiment</button>
      <button class="btn-outline" onclick="quickSimilarCluster('${escJs(app.appId)}')">🔗 Similar Cluster</button>
      <button class="btn-outline" onclick="quickTimelineCapture('${escJs(app.appId)}')">⏱️ Snapshot</button>
      <button class="btn-outline" onclick="quickAnalyzeKeyword('${escJs(app.title||'')}')">Analyze Title ⌗</button>
      <button class="btn-outline" onclick="loadSimilar('${escJs(app.appId)}')">Similar apps</button>
      <button class="btn-outline" onclick="loadReviews('${escJs(app.appId)}')">Reviews</button>
      ${app.developerId?`<button class="btn-outline" onclick="loadDev('${escJs(app.developerId)}')">More by dev</button>`:''}
      <a class="btn-accent" href="${app.url}" target="_blank" rel="noopener">Play Store ↗</a>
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
const searchState = {
  apps: [],
  bannerHtml: '',
  meta: '',
  filterText: '',
  quickFilter: 'all',
  clientSort: 'default',
  lastQuery: '',
  lastCountry: 'us',
};

function renderSearchRecent() {
  const row = document.getElementById('searchRecentRow');
  if (!row) return;
  const recent = getHistory('pe_recent_searches');
  if (!recent.length) {
    row.style.display = 'none';
    return;
  }
  row.style.display = 'flex';
  row.innerHTML = `<span class="preset-label">Recent:</span>` + recent.map(q =>
    `<button type="button" class="chip" onclick="quickSearchApp('${escJs(q)}')">↺ ${escHtml(q)}</button>`
  ).join('');
}

function updateSearchFilterBadge() {
  const ids = [
    'searchCategory', 'searchPrice', 'searchMinInstalls', 'searchMaxInstalls',
    'searchMinRating', 'searchMinReviews', 'searchContent', 'searchReleasedAfter', 'searchReleasedBefore',
  ];
  let count = ids.filter(id => Boolean(document.getElementById(id)?.value)).length;
  if (document.getElementById('searchAllCategories')?.checked) count++;
  const badge = document.getElementById('searchActiveFilterCount');
  if (badge) {
    badge.textContent = String(count);
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  }
}

function resetSearchFilters() {
  ['searchCategory', 'searchPrice', 'searchMinInstalls', 'searchMaxInstalls',
   'searchMinRating', 'searchMinReviews', 'searchContent', 'searchReleasedAfter', 'searchReleasedBefore'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const allCat = document.getElementById('searchAllCategories');
  if (allCat) allCat.checked = false;
  const sortEl = document.getElementById('searchSort');
  if (sortEl) sortEl.value = '1';
  updateSearchFilterBadge();
}

function getFilteredSearchApps() {
  let list = [...searchState.apps];
  const txt = searchState.filterText.trim().toLowerCase();
  if (txt) {
    list = list.filter(a =>
      (a.title || '').toLowerCase().includes(txt) ||
      (a.developer || '').toLowerCase().includes(txt) ||
      (a.appId || '').toLowerCase().includes(txt) ||
      (a.genre || '').toLowerCase().includes(txt)
    );
  }
  if (searchState.quickFilter === 'indie') {
    list = list.filter(a => (a.minInstalls || 0) <= 100000);
  } else if (searchState.quickFilter === 'lowrated') {
    list = list.filter(a => (a.score || 0) > 0 && a.score < 4.2);
  } else if (searchState.quickFilter === 'free') {
    list = list.filter(a => a.free === true);
  }

  if (searchState.clientSort === 'velocity') {
    list.sort((a, b) => (b.estDailyVel || 0) - (a.estDailyVel || 0));
  } else if (searchState.clientSort === 'installs') {
    list.sort((a, b) => (b.minInstalls || 0) - (a.minInstalls || 0));
  } else if (searchState.clientSort === 'rating') {
    list.sort((a, b) => (b.score || 0) - (a.score || 0));
  } else if (searchState.clientSort === 'newest') {
    list.sort((a, b) => dateForSort(b) - dateForSort(a));
  }
  return list;
}

window.setSearchQuickFilter = function(mode) {
  searchState.quickFilter = mode;
  renderSearchResults();
};

window.onSearchClientSort = function(val) {
  searchState.clientSort = val;
  renderSearchResults();
};

window.onSearchClientText = function(val) {
  searchState.filterText = val;
  renderSearchResults();
};

window.exportSearchCsv = function() {
  const apps = getFilteredSearchApps();
  if (!apps.length) return;
  downloadCsv(
    `play-search-${(searchState.lastQuery || 'browse').replace(/[^a-z0-9]+/gi, '-')}.csv`,
    ['Title', 'App ID', 'Developer', 'Genre', 'Installs', 'Rating', 'Est Velocity/Day', 'Released', 'Updated', 'Free', 'URL'],
    apps.map(a => [a.title, a.appId, a.developer, a.genre, a.installs || a.minInstalls, a.score, a.estDailyVel || '', a.released || '', a.updated ? fmtDate(a.updated) : '', a.free, a.url])
  );
};

function renderSearchResults() {
  const out = document.getElementById('searchResults');
  if (!out) return;
  const filtered = getFilteredSearchApps();
  const indieCount = searchState.apps.filter(a => (a.minInstalls || 0) <= 100000).length;
  const lowRatedCount = searchState.apps.filter(a => (a.score || 0) > 0 && a.score < 4.2).length;

  const toolbarHtml = searchState.apps.length ? `
    <div class="results-toolbar">
      <div class="results-toolbar-left">
        <input type="text" class="toolbar-filter-input" placeholder="Filter loaded apps..."
          value="${escHtml(searchState.filterText)}" oninput="onSearchClientText(this.value)" />
        <button type="button" class="chip ${searchState.quickFilter === 'all' ? 'active-filter' : ''}" onclick="setSearchQuickFilter('all')">All (${searchState.apps.length})</button>
        <button type="button" class="chip ${searchState.quickFilter === 'indie' ? 'active-filter' : ''}" onclick="setSearchQuickFilter('indie')">≤100K Indie (${indieCount})</button>
        <button type="button" class="chip ${searchState.quickFilter === 'lowrated' ? 'active-filter' : ''}" onclick="setSearchQuickFilter('lowrated')">&lt;4.2★ Weak (${lowRatedCount})</button>
        <button type="button" class="chip ${searchState.quickFilter === 'free' ? 'active-filter' : ''}" onclick="setSearchQuickFilter('free')">Free</button>
      </div>
      <div class="results-toolbar-right">
        <select class="toolbar-select" onchange="onSearchClientSort(this.value)">
          <option value="default" ${searchState.clientSort === 'default' ? 'selected' : ''}>Sort: Server Order</option>
          <option value="velocity" ${searchState.clientSort === 'velocity' ? 'selected' : ''}>Sort: 🔥 Velocity/Day</option>
          <option value="installs" ${searchState.clientSort === 'installs' ? 'selected' : ''}>Sort: Most Installed</option>
          <option value="rating" ${searchState.clientSort === 'rating' ? 'selected' : ''}>Sort: Highest Rating</option>
          <option value="newest" ${searchState.clientSort === 'newest' ? 'selected' : ''}>Sort: Newest Released</option>
        </select>
        <button type="button" class="chip" onclick="copySearchCompetitors(this)" title="Copy all loaded apps' titles &amp; descriptions at once">📋 Copy All Titles &amp; Descs</button>
        <button type="button" class="chip" onclick="exportSearchCsv()">⬇ CSV</button>
      </div>
    </div>
  ` : '';

  renderGrid(out, filtered, false, searchState.meta, searchState.bannerHtml + toolbarHtml);
}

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

  if (q) {
    saveHistory('pe_recent_searches', q);
    renderSearchRecent();
  }
  updateSearchFilterBadge();

  wantDate ? renderLoadingDate(out) : renderLoading(out, `Searching Play Store (${country.toUpperCase()}) with live ASO & velocity enrichment…`);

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
    if (q)            parts.push(`keyword: <span>"${escHtml(q)}"</span>`);
    if (country)      parts.push(`country: <span>${country.toUpperCase()}</span>`);
    if (data.scope === 'all-categories') parts.push('scope: <span>12 categories</span>');
    if (wantDate)     parts.push(`released: <span>${releasedAfter||'…'} → ${releasedBefore||'now'}</span>`);
    if (minInstalls)  parts.push(`min installs: <span>${fmtInstalls(parseInt(minInstalls))}</span>`);
    if (data.elapsedMs != null) parts.push(`${data.cached ? '⚡ cached' : (data.elapsedMs / 1000).toFixed(1) + 's'}`);
    const meta = `<span>${data.total}</span> app${data.total!==1?'s':''} found${parts.length?' &nbsp;·&nbsp; '+parts.join(' &nbsp;·&nbsp; '):''}`;

    let bannerHtml = '';
    if (data.asoSummary && data.asoSummary.volumeScore != null) {
      const s = data.asoSummary;
      const sTerm = s.term || q;
      const sCountry = (s.country || country).toUpperCase();
      const volColor = s.volumeScore >= 60 ? '#10b981' : (s.volumeScore >= 35 ? '#f59e0b' : '#9ca3af');
      const diffColor = s.difficultyScore >= 60 ? '#ef4444' : (s.difficultyScore >= 35 ? '#f59e0b' : '#10b981');
      const crkColor = (s.crackabilityScore ?? 50) >= 60 ? '#10b981' : ((s.crackabilityScore ?? 50) >= 35 ? '#f59e0b' : '#ef4444');
      bannerHtml = `
        <div class="search-aso-banner">
          <div class="search-aso-banner-left">
            <span class="aso-banner-icon">⌗</span>
            <div>
              <div class="aso-banner-title">
                ASO &amp; Niche Pulse for "<strong>${escHtml(sTerm)}</strong>" (${sCountry})
                <span class="badge ${s.badgeClass || 'badge-gray'}" style="margin-left:6px">${escHtml(s.opportunityLabel || '')}</span>
              </div>
              <div class="aso-banner-sub">
                ${s.under100kCount || 0}/${s.totalRanked || 20} Top apps ≤100K installs · Avg ${s.avgRating || '—'}★ · ${s.stale180Count || 0} stale (6m+)
              </div>
            </div>
          </div>
          <div class="search-aso-banner-stats">
            <div class="aso-banner-stat">
              <span class="stat-lbl">Volume</span>
              <span class="stat-val" style="color:${volColor}">${s.volumeScore}</span>
            </div>
            <div class="aso-banner-sep"></div>
            <div class="aso-banner-stat">
              <span class="stat-lbl">Difficulty</span>
              <span class="stat-val" style="color:${diffColor}">${s.difficultyScore}</span>
            </div>
            <div class="aso-banner-sep"></div>
            <div class="aso-banner-stat">
              <span class="stat-lbl">Crackable</span>
              <span class="stat-val" style="color:${crkColor}">${s.crackabilityScore ?? '—'}</span>
            </div>
            <div class="aso-banner-sep"></div>
            <div class="aso-banner-stat">
              <span class="stat-lbl">Opportunity</span>
              <span class="stat-val" style="color:var(--accent)">${s.opportunityScore}</span>
            </div>
            <div class="aso-banner-sep"></div>
            <button type="button" class="btn-accent" onclick="openIdeaBlueprint('${escJs(sTerm)}', '${escJs(s.country || country)}')" style="flex:0 0 auto;font-size:11.5px;padding:6px 11px;">🛠 Blueprint</button>
            <button type="button" class="btn-outline" onclick="quickAnalyzeKeyword('${escJs(sTerm)}', '${escJs(s.country || country)}')" style="flex:0 0 auto;font-size:11.5px;padding:6px 11px;">Deep ASO ↗</button>
          </div>
        </div>
      `;
    }

    searchState.apps = data.apps || [];
    searchState.bannerHtml = bannerHtml;
    searchState.meta = meta;
    searchState.filterText = '';
    searchState.quickFilter = 'all';
    searchState.clientSort = 'default';
    searchState.lastQuery = q;
    searchState.lastCountry = country;

    renderSearchResults();
  } catch(e) {
    renderError(out, e.message);
  }
  btn.disabled = false;
}

window.quickSearchApp = function(term, country) {
  switchTab('search');
  const qInput = document.getElementById('searchQuery');
  if (qInput) qInput.value = term;
  if (country && document.getElementById('searchCountry')) {
    document.getElementById('searchCountry').value = country;
  }
  resetSearchFilters();
  runSearch();
};

/* ── Trending discovery (Fast Live Chunked Streaming) ── */
const trendingState = {
  presets: [],
  selectedFocus: 'utilities',
  apps: [],
  previousIds: new Set(),
  autoTimer: null,
  scanning: false,
  scanToken: 0,
  scannedSources: 0,
  totalSources: 0,
  filterText: '',
  genreFilter: '',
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
    if (mode === 'velocity') return (b.estDailyVel || 0) - (a.estDailyVel || 0) || installsForSort(b) - installsForSort(a);
    if (mode === 'rating') return (b.score || 0) - (a.score || 0) || (b.breakoutScore || 0) - (a.breakoutScore || 0);
    if (mode === 'installs') return installsForSort(b) - installsForSort(a) || dateForSort(b) - dateForSort(a);
    if (mode === 'newest') return dateForSort(b) - dateForSort(a) || (b.estDailyVel || 0) - (a.estDailyVel || 0);
    return (b.breakoutScore || 0) - (a.breakoutScore || 0) || dateForSort(b) - dateForSort(a);
  });
}

function setTrendingStatus(message, active = false) {
  const status = document.getElementById('trendingStatus');
  if (!status) return;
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

function appendTrendingLog(message) {
  const log = document.getElementById('trendingLog');
  if (!log) return;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  log.insertAdjacentHTML('beforeend', `<div class="log-line"><span>${time}</span>${escHtml(message)}</div>`);
  log.scrollTop = log.scrollHeight;
}

function clearTrendingLog() {
  const log = document.getElementById('trendingLog');
  if (log) log.innerHTML = '';
}

async function loadTrendingPresets() {
  const grid = document.getElementById('trendingPresetGrid');
  if (!grid) return;
  try {
    const data = await fetchJson(`${API}/api/trending/presets`);
    trendingState.presets = [
      ...(data.presets || []),
      { id: 'custom', name: 'Custom Keywords', icon: '🎯', description: 'Hunt breakout apps in your own comma-separated keywords', categoriesCount: 0, keywordsCount: 0 },
    ];
    renderTrendingPresets();
  } catch (_) {}
}

function renderTrendingPresets() {
  const grid = document.getElementById('trendingPresetGrid');
  if (!grid) return;
  grid.innerHTML = trendingState.presets.map(p => `
    <button type="button" class="pack-card ${p.id === trendingState.selectedFocus ? 'selected' : ''}"
      onclick="selectTrendingFocus('${escJs(p.id)}')" title="${escHtml(p.description)}">
      <div class="pack-card-top">
        <span>${p.icon || '↯'} ${escHtml(p.name)}</span>
      </div>
      <div class="pack-card-desc">${escHtml(p.description)}</div>
    </button>
  `).join('');
  const customRow = document.getElementById('trendingCustomRow');
  if (customRow) customRow.style.display = trendingState.selectedFocus === 'custom' ? 'block' : 'none';
}

window.selectTrendingFocus = function(focusId) {
  trendingState.selectedFocus = focusId;
  renderTrendingPresets();
};

window.onTrendingClientFilter = function(val) {
  trendingState.filterText = val;
  renderTrendingGrid();
};

window.onTrendingGenreFilter = function(val) {
  trendingState.genreFilter = val;
  renderTrendingGrid();
};

window.exportTrendingCsv = function() {
  const sortMode = document.getElementById('trendingSort')?.value || 'breakout';
  const apps = sortTrendingApps(trendingState.apps, sortMode);
  if (!apps.length) return;
  downloadCsv(
    `play-trending-${trendingState.selectedFocus}.csv`,
    ['Title', 'App ID', 'Developer', 'Genre', 'Installs', 'Velocity/Day', 'Age (Days)', 'Rating', 'Released', 'Discovered Via', 'URL'],
    apps.map(a => [a.title, a.appId, a.developer, a.genre, a.installs || a.minInstalls, a.estDailyVel || '', a.ageDays || '', a.score || '', a.released || '', a._matchedSource || '', a.url])
  );
};

function renderTrendingGrid() {
  const out = document.getElementById('trendingResults');
  if (!out) return;
  const sortMode = document.getElementById('trendingSort')?.value || 'breakout';
  const all = sortTrendingApps(trendingState.apps, sortMode);

  if (!all.length) {
    if (trendingState.scanning) return;
    out.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">↯</div>
        <p>No breakout apps matched these filters.</p>
        <p class="empty-sub">Tip: Try setting <strong>Released within</strong> to <strong>180 days</strong> or <strong>Any</strong>, or lowering Min Installs to <strong>Any / 500+</strong>.</p>
      </div>`;
    return;
  }

  const genres = [...new Set(all.map(a => a.genre).filter(Boolean))].sort();
  let filtered = all;
  const txt = trendingState.filterText.trim().toLowerCase();
  if (txt) {
    filtered = filtered.filter(a =>
      (a.title || '').toLowerCase().includes(txt) ||
      (a.developer || '').toLowerCase().includes(txt) ||
      (a._matchedSource || '').toLowerCase().includes(txt)
    );
  }
  if (trendingState.genreFilter) {
    filtered = filtered.filter(a => a.genre === trendingState.genreFilter);
  }

  const velocities = all.map(a => a.estDailyVel || 0).filter(v => v > 0);
  const fastest = velocities.length ? Math.max(...velocities) : 0;
  const avgRating = all.filter(a => a.score > 0).length
    ? (all.filter(a => a.score > 0).reduce((s, a) => s + a.score, 0) / all.filter(a => a.score > 0).length).toFixed(2)
    : '—';
  const indieHits = all.filter(a => (a.minInstalls || 0) <= 100000).length;

  const kpiHtml = `
    <div class="idea-summary-strip">
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Breakout Apps Found</div>
        <div class="idea-sum-val green">${all.length}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Sources Scanned</div>
        <div class="idea-sum-val">${trendingState.scannedSources} / ${trendingState.totalSources || trendingState.scannedSources}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Fastest Velocity</div>
        <div class="idea-sum-val green">${fastest ? fmtNum(fastest) + '/d' : '—'}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Indie Apps (≤100K)</div>
        <div class="idea-sum-val blue">${indieHits}</div>
      </div>
      <div class="idea-sum-box">
        <div class="idea-sum-lbl">Avg Rating</div>
        <div class="idea-sum-val">${avgRating}★</div>
      </div>
    </div>
    <div class="results-toolbar">
      <div class="results-toolbar-left">
        <input type="text" class="toolbar-filter-input" placeholder="Filter apps or source..."
          value="${escHtml(trendingState.filterText)}" oninput="onTrendingClientFilter(this.value)" />
        <select class="toolbar-select" onchange="onTrendingGenreFilter(this.value)">
          <option value="">All Genres (${genres.length})</option>
          ${genres.map(g => `<option value="${escHtml(g)}" ${trendingState.genreFilter === g ? 'selected' : ''}>${escHtml(g)}</option>`).join('')}
        </select>
      </div>
      <div class="results-toolbar-right">
        <button type="button" class="chip" onclick="exportTrendingCsv()">⬇ Export CSV</button>
      </div>
    </div>
  `;

  const days = document.getElementById('trendingDaysBack')?.value || '90';
  const daysLabel = days === '0' ? 'any release date' : `last <span>${days}</span> days`;
  const meta = `Showing <span>${filtered.length}</span> of <span>${all.length}</span> unique breakout apps (${daysLabel})`;
  renderGrid(out, filtered, false, meta, kpiHtml);
}

function stopTrendingScan() {
  trendingState.scanToken++;
  trendingState.scanning = false;
  const btn = document.getElementById('trendingBtn');
  const stopBtn = document.getElementById('trendingStopBtn');
  if (btn) btn.disabled = false;
  if (stopBtn) stopBtn.style.display = 'none';
  setTrendingStatus(`Scan stopped. Showing ${trendingState.apps.length} breakout apps found so far.`, false);
  appendTrendingLog('Scan stopped by user.');
  renderTrendingGrid();
}

async function runTrendingDiscovery({ auto = false } = {}) {
  const btn = document.getElementById('trendingBtn');
  const stopBtn = document.getElementById('trendingStopBtn');
  const out = document.getElementById('trendingResults');

  const focus = trendingState.selectedFocus || 'utilities';
  const customKeywords = document.getElementById('trendingCustomKeywords')?.value?.trim() || '';
  if (focus === 'custom' && !customKeywords) {
    renderError(out, 'Enter at least one custom keyword (comma-separated) before scanning.');
    return;
  }

  const token = ++trendingState.scanToken;
  trendingState.scanning = true;
  const priorIds = new Set(trendingState.apps.map(a => a.appId));
  trendingState.previousIds = priorIds;
  trendingState.apps = [];
  trendingState.scannedSources = 0;
  trendingState.filterText = '';
  trendingState.genreFilter = '';

  if (btn) btn.disabled = true;
  if (stopBtn) stopBtn.style.display = 'inline-block';
  clearTrendingLog();
  setTrendingProgress(4);

  const depth = document.getElementById('trendingDepth')?.value || 'quick';
  const country = document.getElementById('trendingCountry')?.value || 'us';
  const daysBack = document.getElementById('trendingDaysBack')?.value || '90';
  const minRating = document.getElementById('trendingMinRating')?.value || '0';
  const minInstalls = document.getElementById('trendingMinInstalls')?.value || '500';
  const maxResults = document.getElementById('trendingMaxResults')?.value || '8';
  const lang = document.getElementById('globalLang')?.value || 'en';

  try {
    setTrendingStatus('Building live scan plan...', true);
    const planParams = new URLSearchParams({ focus, depth, country, customKeywords });
    const plan = await fetchJson(`${API}/api/trending/plan?${planParams}`);
    if (trendingState.scanToken !== token) return;

    const sources = plan.sources || [];
    trendingState.totalSources = sources.length;
    appendTrendingLog(`Plan ready: ${sources.length} sources across ${plan.countries.join(', ').toUpperCase()} (${depth} mode).`);
    renderLoading(out, `Streaming live breakout scan across ${sources.length} Play Store sources...`);

    const seenAppIds = new Set();
    const seenResultIds = new Set();
    const chunkSize = 4;

    for (let i = 0; i < sources.length; i += chunkSize) {
      if (trendingState.scanToken !== token) return;
      const chunk = sources.slice(i, i + chunkSize);
      setTrendingStatus(`Scanning batch ${Math.floor(i / chunkSize) + 1}/${Math.ceil(sources.length / chunkSize)} (${trendingState.scannedSources}/${sources.length} sources)...`, true);

      const batchData = await fetchJson(`${API}/api/trending/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sources: chunk,
          daysBack: parseInt(daysBack, 10) || 0,
          minRating: parseFloat(minRating) || 0,
          minInstalls: parseInt(minInstalls, 10) || 0,
          maxResults: parseInt(maxResults, 10) || 8,
          lang,
          seenAppIds: [...seenAppIds],
        }),
      });
      if (trendingState.scanToken !== token) return;

      trendingState.scannedSources = Math.min(sources.length, i + chunk.length);
      for (const id of (batchData.seenIdsAdded || [])) seenAppIds.add(id);

      let addedThisBatch = 0;
      for (const app of (batchData.apps || [])) {
        if (!app?.appId || seenResultIds.has(app.appId)) continue;
        seenResultIds.add(app.appId);
        trendingState.apps.push({
          ...app,
          _isNew: auto && priorIds.size > 0 && !priorIds.has(app.appId),
        });
        addedThisBatch++;
      }

      const logSummary = (batchData.sourceLogs || [])
        .map(l => `${l.label} (${l.newCandidates} new)`)
        .join(' · ');
      appendTrendingLog(`${logSummary} → +${addedThisBatch} matched`);

      const pct = Math.round((trendingState.scannedSources / Math.max(sources.length, 1)) * 100);
      setTrendingProgress(pct);
      if (trendingState.apps.length) {
        renderTrendingGrid();
      }
    }

    trendingState.scanning = false;
    setTrendingProgress(100);
    setTrendingStatus(`Complete! Found ${trendingState.apps.length} breakout apps across ${sources.length} sources.`, false);
    appendTrendingLog(`Done: ${trendingState.apps.length} unique breakout apps matched your filters.`);
    renderTrendingGrid();
  } catch (e) {
    trendingState.scanning = false;
    setTrendingProgress(0);
    setTrendingStatus('Discovery failed. Adjust filters and try again.', false);
    appendTrendingLog(`Error: ${e.message}`);
    renderError(out, e.message);
  }

  if (btn) btn.disabled = false;
  if (stopBtn) stopBtn.style.display = 'none';
}

function updateTrendingAutoRefresh() {
  if (trendingState.autoTimer) {
    clearInterval(trendingState.autoTimer);
    trendingState.autoTimer = null;
  }

  const enabled = document.getElementById('trendingAutoRefresh')?.checked;
  if (!enabled) return;

  const minutes = Math.max(parseInt(document.getElementById('trendingRefreshMinutes')?.value, 10) || 60, 5);
  trendingState.autoTimer = setInterval(() => runTrendingDiscovery({ auto: true }), minutes * 60 * 1000);
}

/* ── Quick discover ─────────────────────────────────── */
function quickDiscover(days, category) {
  switchTab('search');
  const now = new Date(), past = new Date();
  past.setDate(now.getDate() - days);
  document.getElementById('searchReleasedAfter').value  = past.toISOString().split('T')[0];
  document.getElementById('searchReleasedBefore').value = now.toISOString().split('T')[0];
  document.getElementById('searchQuery').value          = '';
  document.getElementById('searchCategory').value       = category;
  document.getElementById('searchMinInstalls').value    = '500';
  document.getElementById('searchNum').value            = '20';
  document.getElementById('searchAllCategories').checked = !category;
  updateSearchFilterBadge();
  runSearch();
}

/* ── Top Charts (Country-Aware + Indie Filter + CSV) ── */
const topState = { apps: [], onlyIndie: false, country: 'us' };

window.toggleTopIndie = function(val) {
  topState.onlyIndie = Boolean(val);
  renderTopResults();
};

window.exportTopCsv = function() {
  const apps = topState.onlyIndie ? topState.apps.filter(a => (a.minInstalls || 0) <= 100000) : topState.apps;
  if (!apps.length) return;
  downloadCsv(
    `play-top-charts-${topState.country}.csv`,
    ['Rank', 'Title', 'App ID', 'Developer', 'Genre', 'Installs', 'Rating', 'Velocity/Day', 'Released', 'URL'],
    apps.map((a, i) => [i + 1, a.title, a.appId, a.developer, a.genre, a.installs || a.minInstalls, a.score, a.estDailyVel || '', a.released || '', a.url])
  );
};

function renderTopResults() {
  const out = document.getElementById('topResults');
  if (!out) return;
  const indieCount = topState.apps.filter(a => (a.minInstalls || 0) <= 100000).length;
  const filtered = topState.onlyIndie ? topState.apps.filter(a => (a.minInstalls || 0) <= 100000) : topState.apps;
  const toolbar = topState.apps.length ? `
    <div class="results-toolbar">
      <div class="results-toolbar-left">
        <button type="button" class="chip ${!topState.onlyIndie ? 'active-filter' : ''}" onclick="toggleTopIndie(false)">All Charts (${topState.apps.length})</button>
        <button type="button" class="chip ${topState.onlyIndie ? 'active-filter' : ''}" onclick="toggleTopIndie(true)">⚡ Indie ≤100K (${indieCount})</button>
      </div>
      <div class="results-toolbar-right">
        <button type="button" class="chip" onclick="exportTopCsv()">⬇ Export CSV</button>
      </div>
    </div>
  ` : '';
  const meta = `Showing <span>${filtered.length}</span> apps in <span>${topState.country.toUpperCase()}</span> charts`;
  renderGrid(out, filtered, true, meta, toolbar);
}

async function runTop() {
  const btn = document.getElementById('topBtn'), out = document.getElementById('topResults');
  btn.disabled = true;
  const country = document.getElementById('topCountry')?.value || 'us';
  renderLoading(out, `Loading ${country.toUpperCase()} Top Charts with install & velocity enrichment...`);
  const params = new URLSearchParams({
    collection: document.getElementById('topCollection').value,
    category: document.getElementById('topCategory').value,
    num: document.getElementById('topNum').value,
    country,
    lang: document.getElementById('globalLang').value,
    enrich: 'true',
  });
  try {
    const data = await fetchJson(`${API}/api/top?${params}`);
    topState.apps = data.apps || [];
    topState.country = country;
    renderTopResults();
  } catch (e) { renderError(out, e.message); }
  btn.disabled = false;
}

window.quickTopIndie = function(category) {
  switchTab('top');
  const catEl = document.getElementById('topCategory');
  if (catEl) catEl.value = category || '';
  topState.onlyIndie = true;
  runTop();
};

/* ── Lookup (With Country + Data Safety & Permissions) ─ */
async function runLookup(appId) {
  const id = appId || document.getElementById('lookupId').value.trim();
  if (!id) return;
  const btn = document.getElementById('lookupBtn'), out = document.getElementById('lookupResults');
  const country = document.getElementById('lookupCountry')?.value || 'us';
  const includePrivacy = document.getElementById('lookupIncludePrivacy')?.checked !== false;
  btn.disabled = true;
  renderLoading(out, `Fetching full details${includePrivacy ? ', Data Safety & Permissions' : ''} for ${id}...`);
  try {
    const data = await fetchJson(`${API}/api/app/${encodeURIComponent(id)}?lang=${document.getElementById('globalLang').value}&country=${country}&includePrivacy=${includePrivacy}`);
    out.innerHTML = detailView(data);
  } catch (e) { renderError(out, e.message); }
  btn.disabled = false;
}
function quickLookup(id) { document.getElementById('lookupId').value = id; runLookup(id); }

/* ── Developer Portfolio Analytics + CSV ────────────── */
let lastDevData = null;

window.exportDevCsv = function() {
  if (!lastDevData?.apps?.length) return;
  downloadCsv(
    `developer-${(lastDevData.portfolio?.developerName || 'portfolio').replace(/[^a-z0-9]+/gi, '-')}.csv`,
    ['Title', 'App ID', 'Genre', 'Installs', 'Rating', 'Velocity/Day', 'Released', 'Updated', 'Free', 'Ads', 'IAP'],
    lastDevData.apps.map(a => [a.title, a.appId, a.genre, a.installs || a.minInstalls, a.score, a.estDailyVel || '', a.released || '', a.updated ? fmtDate(a.updated) : '', a.free, a.adSupported, a.offersIAP])
  );
};

async function runDev(devId) {
  const id = devId || document.getElementById('devId').value.trim();
  if (!id) return;
  const btn = document.getElementById('devBtn'), out = document.getElementById('devResults');
  const country = document.getElementById('devCountry')?.value || 'us';
  btn.disabled = true;
  renderLoading(out, `Analyzing developer portfolio for "${id}"...`);
  const params = new URLSearchParams({
    num: document.getElementById('devNum').value,
    lang: document.getElementById('globalLang').value,
    country,
  });
  try {
    const data = await fetchJson(`${API}/api/developer/${encodeURIComponent(id)}?${params}`);
    lastDevData = data;
    const p = data.portfolio;
    const portfolioHtml = p ? `
      <div class="idea-summary-strip">
        <div class="idea-sum-box"><div class="idea-sum-lbl">Studio / Developer</div><div class="idea-sum-val" style="font-size:14px">${escHtml(p.developerName)}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">Apps Analyzed</div><div class="idea-sum-val">${p.totalApps}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">Total Min Installs</div><div class="idea-sum-val green">${fmtInstalls(p.totalMinInstalls)}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">Avg Rating</div><div class="idea-sum-val">${p.avgRating || '—'}★</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">Monetization Mix</div><div class="idea-sum-val" style="font-size:13px">${p.adSupportedCount} Ads · ${p.iapCount} IAP</div></div>
      </div>
      <div class="results-toolbar">
        <div class="results-toolbar-left">
          <span class="preset-label">Top Genres:</span>
          ${(p.topGenres || []).map(g => `<span class="badge badge-blue">${escHtml(g.genre)} (${g.count})</span>`).join('')}
          ${p.newestRelease ? `<span class="badge badge-green">Newest: ${escHtml(p.newestRelease.title)} (${fmtDate(p.newestRelease.released)})</span>` : ''}
        </div>
        <div class="results-toolbar-right">
          <button type="button" class="chip" onclick="exportDevCsv()">⬇ Export CSV</button>
        </div>
      </div>
    ` : '';
    renderGrid(out, data.apps || [], false, `Portfolio: <span>${data.total}</span> apps by <span>${escHtml(p?.developerName || id)}</span>`, portfolioHtml);
  } catch (e) { renderError(out, e.message); }
  btn.disabled = false;
}
function quickDev(id) { document.getElementById('devId').value = id; runDev(id); }

/* ── Modal ──────────────────────────────────────────── */
async function openDetail(appId) {
  const overlay=document.getElementById('modalOverlay'), body=document.getElementById('modalBody');
  overlay.querySelector('.modal')?.classList.remove('modal-wide');
  overlay.classList.add('open');
  body.innerHTML=`<div class="loading-state"><div class="spinner"></div><span>Loading…</span></div>`;
  try {
    const data=await fetchJson(`${API}/api/app/${encodeURIComponent(appId)}?lang=${document.getElementById('globalLang').value}&includePrivacy=true`);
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
    const data=await fetchJson(`${API}/api/reviews/${encodeURIComponent(appId)}?lang=${document.getElementById('globalLang').value}&num=20`);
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
  updateSearchFilterBadge();
}
function clearDates() {
  document.getElementById('searchReleasedAfter').value='';
  document.getElementById('searchReleasedBefore').value='';
  updateSearchFilterBadge();
}

/* ── Tabs ───────────────────────────────────────────── */
const tabTitles={
  ideas: 'Organic App Idea Finder',
  search: 'Search Apps',
  keywords: 'Keyword ASO & Volume Intelligence',
  studio: 'Pro ASO Studio',
  trending: 'Trending Discovery',
  top: 'Top Charts',
  lookup: 'App Lookup',
  developer: 'Developer Portfolio',
  saved: 'Saved Watchlist & Shortlist'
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
let lastAsoReport = null;
let asoMode = 'single';

window.setAsoMode = function(mode) {
  asoMode = mode === 'compare' ? 'compare' : 'single';
  document.querySelectorAll('[data-aso-mode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.asoMode === asoMode);
  });
  const singleEl = document.getElementById('asoSingleControls');
  const compEl = document.getElementById('asoCompareControls');
  if (singleEl) singleEl.style.display = asoMode === 'single' ? 'block' : 'none';
  if (compEl) compEl.style.display = asoMode === 'compare' ? 'block' : 'none';
};

function renderAsoRecent() {
  const row = document.getElementById('asoRecentRow');
  if (!row) return;
  const recent = getHistory('pe_recent_aso');
  if (!recent.length) {
    row.style.display = 'none';
    return;
  }
  row.style.display = 'flex';
  row.innerHTML = `<span class="preset-label">Recent ASO:</span>` + recent.map(k =>
    `<button type="button" class="chip" onclick="quickAnalyzeKeyword('${escJs(k)}')">↺ ${escHtml(k)}</button>`
  ).join('');
}

function quickAnalyzeKeyword(kw, country) {
  closeModal();
  switchTab('keywords');
  setAsoMode('single');
  if (kw) document.getElementById('keywordInput').value = kw;
  if (country) document.getElementById('keywordCountry').value = country;
  runKeywordAnalysis();
}

window.quickCompareKeywords = function(csv) {
  switchTab('keywords');
  setAsoMode('compare');
  const inp = document.getElementById('keywordCompareInput');
  if (inp) inp.value = csv;
  updateKeywordCompareCounter();
  runKeywordCompare();
};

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

window.exportAsoCsv = function() {
  if (!lastAsoReport || !lastAsoReport.rankedApps?.length) return;
  const r = lastAsoReport;
  downloadCsv(
    `aso-${r.keyword.replace(/[^a-z0-9]+/gi, '-')}-${r.country}.csv`,
    ['Rank', 'Title', 'App ID', 'Developer', 'Title Match', 'Installs', 'Rating', 'Est Velocity/Day', 'Updated', 'Released'],
    r.rankedApps.map(a => [a.rank, a.title, a.appId, a.developer, a.matchType, a.installsText, a.score, a.estDailyVel || '', a.updated || '', a.released || ''])
  );
};

/* ── Bulk 50-Keyword Side-by-Side Comparison (Live Chunked Streaming) ─ */
const kwCompareState = {
  items: [],
  country: 'us',
  countryInfo: null,
  scanning: false,
  token: 0,
  sortBy: 'opportunity',
  filterTier: 'all',
  searchText: '',
};

function parseCompareKeywords(raw) {
  return [...new Set(
    String(raw || '')
      .split(/[\n,;]+/)
      .map(s => s.trim())
      .filter(s => s.length >= 2)
  )];
}

function updateKeywordCompareCounter() {
  const inp = document.getElementById('keywordCompareInput');
  const cnt = document.getElementById('keywordCompareCounter');
  if (!inp || !cnt) return;
  const list = parseCompareKeywords(inp.value);
  cnt.textContent = `${list.length} / 50 keywords${list.length > 50 ? ' (first 50 will run)' : ''}`;
  cnt.classList.toggle('over', list.length > 50);
}

function setCompareProgress(pct, text, scanning = false) {
  const wrap = document.getElementById('keywordCompareStatusWrap');
  const bar = document.getElementById('keywordCompareProgressBar');
  const txt = document.getElementById('keywordCompareStatusText');
  const btn = document.getElementById('keywordCompareBtn');
  const stopBtn = document.getElementById('keywordCompareStopBtn');
  if (wrap) wrap.style.display = 'flex';
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
  if (txt) txt.textContent = text;
  if (btn) btn.disabled = scanning;
  if (stopBtn) stopBtn.style.display = scanning ? 'inline-block' : 'none';
}

function stopKeywordCompare() {
  kwCompareState.token++;
  kwCompareState.scanning = false;
  setCompareProgress(100, `Stopped. Showing ${kwCompareState.items.length} compared keywords.`, false);
  renderKeywordCompareReport(document.getElementById('keywordResults'));
}

window.setKwCompareSort = function(val) {
  kwCompareState.sortBy = val;
  renderKeywordCompareReport(document.getElementById('keywordResults'));
};

window.setKwCompareFilter = function(val) {
  kwCompareState.filterTier = val;
  renderKeywordCompareReport(document.getElementById('keywordResults'));
};

window.onKwCompareSearch = function(val) {
  kwCompareState.searchText = val;
  renderKeywordCompareReport(document.getElementById('keywordResults'));
};

function getFilteredComparedItems() {
  let list = [...kwCompareState.items];
  const q = kwCompareState.searchText.trim().toLowerCase();
  if (q) {
    list = list.filter(i => i.keyword.toLowerCase().includes(q) || (i.topApp?.title || '').toLowerCase().includes(q));
  }
  if (kwCompareState.filterTier === 'winners') {
    list = list.filter(i => i.opportunityScore >= 60 || ['Sweet Spot', 'High Potential', 'Low-Hanging Fruit'].includes(i.opportunityLabel));
  } else if (kwCompareState.filterTier === 'indie') {
    list = list.filter(i => i.crackabilityScore >= 60 || i.under100kCount >= 2);
  } else if (kwCompareState.filterTier === 'avoid') {
    list = list.filter(i => i.opportunityLabel === 'Red Ocean Wall' || i.opportunityLabel === 'Low Opportunity' || i.crackabilityScore <= 20);
  }

  const s = kwCompareState.sortBy;
  list.sort((a, b) => {
    if (s === 'volume') return b.volumeScore - a.volumeScore;
    if (s === 'difficulty_asc') return a.difficultyScore - b.difficultyScore;
    if (s === 'crackability') return b.crackabilityScore - a.crackabilityScore;
    if (s === 'indie') return b.under100kCount - a.under100kCount || b.opportunityScore - a.opportunityScore;
    if (s === 'rating_asc') return (a.avgRating || 9) - (b.avgRating || 9);
    return b.opportunityScore - a.opportunityScore;
  });
  return list;
}

window.exportKwCompareCsv = function() {
  const items = getFilteredComparedItems();
  if (!items.length) return;
  downloadCsv(
    `keyword-compare-${kwCompareState.country}-${items.length}kws.csv`,
    ['Rank', 'Keyword', 'Opportunity Score', 'Opportunity Label', 'Volume Score', 'Est. Monthly Searches', 'Difficulty', 'Crackability', '≤100K Top20', 'Avg Rating', 'Stale 6m+', 'Exact Title Matches', '#1 App', '#1 Installs'],
    items.map((item, idx) => [
      idx + 1, item.keyword, item.opportunityScore, item.opportunityLabel,
      item.volumeScore, item.searchesPerMonth, item.difficultyScore,
      item.crackabilityScore, `${item.under100kCount}/${item.totalRanked}`,
      item.avgRating, item.stale180Count, item.exactMatches,
      item.topApp?.title || '', item.topApp?.installsText || '',
    ])
  );
};

window.copyKwCompareWinners = function(btnEl) {
  const items = getFilteredComparedItems();
  const winners = items.filter(i => i.opportunityScore >= 58 || i.crackabilityScore >= 60);
  const pick = winners.length ? winners : items.slice(0, 10);
  if (!pick.length) return;
  window.copyTextWithFeedback(pick.map(i => i.keyword).join(', '), btnEl);
};

async function runKeywordCompare() {
  const out = document.getElementById('keywordResults');
  const raw = (document.getElementById('keywordCompareInput')?.value || '').trim();
  const country = document.getElementById('keywordCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';

  const allKeywords = parseCompareKeywords(raw).slice(0, 50);
  if (!allKeywords.length) {
    renderError(out, 'Paste 2 to 50 keywords (comma-separated or one per line) to compare side-by-side.');
    return;
  }

  const token = ++kwCompareState.token;
  kwCompareState.scanning = true;
  kwCompareState.items = [];
  kwCompareState.country = country;
  kwCompareState.countryInfo = null;
  kwCompareState.filterTier = 'all';
  kwCompareState.searchText = '';
  kwCompareState.sortBy = 'opportunity';

  const total = allKeywords.length;
  const chunkSize = 5;
  let completed = 0;

  setCompareProgress(4, `Comparing ${total} keywords in ${country.toUpperCase()} (live chunks of ${chunkSize})...`, true);
  renderLoading(out, `Comparing ${total} keywords side-by-side in ${country.toUpperCase()}...`);

  try {
    for (let i = 0; i < total; i += chunkSize) {
      if (kwCompareState.token !== token) return;
      const chunk = allKeywords.slice(i, i + chunkSize);
      const data = await fetchJson(`${API}/api/keyword-compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: chunk, country, lang }),
      });
      if (kwCompareState.token !== token) return;

      if (data.countryInfo) kwCompareState.countryInfo = data.countryInfo;
      for (const item of (data.items || [])) {
        if (!kwCompareState.items.some(x => x.keyword.toLowerCase() === item.keyword.toLowerCase())) {
          kwCompareState.items.push(item);
        }
      }
      completed = Math.min(total, i + chunk.length);
      const pct = Math.round((completed / total) * 100);
      setCompareProgress(pct, `Compared ${completed} / ${total} keywords in ${country.toUpperCase()}...`, completed < total);
      renderKeywordCompareReport(out);
    }

    kwCompareState.scanning = false;
    const sweetSpots = kwCompareState.items.filter(i => i.opportunityScore >= 60).length;
    setCompareProgress(100, `Done! Compared ${kwCompareState.items.length} keywords — found ${sweetSpots} strong opportunities.`, false);
    renderKeywordCompareReport(out);
  } catch (err) {
    kwCompareState.scanning = false;
    setCompareProgress(0, 'Comparison failed.', false);
    if (kwCompareState.items.length) {
      renderKeywordCompareReport(out);
    } else {
      renderError(out, err.message || 'Keyword comparison failed');
    }
  }
}

function renderKeywordCompareReport(el) {
  if (!el) return;
  const all = kwCompareState.items || [];
  const country = kwCompareState.country || 'us';
  const flag = kwCompareState.countryInfo?.flag || '🌐';
  const cName = kwCompareState.countryInfo?.name || country.toUpperCase();

  if (!all.length) {
    renderError(el, 'No keywords returned from comparison.');
    return;
  }

  const items = getFilteredComparedItems();
  const winnersCnt = all.filter(i => i.opportunityScore >= 60 || ['Sweet Spot', 'High Potential', 'Low-Hanging Fruit'].includes(i.opportunityLabel)).length;
  const indieCnt = all.filter(i => i.crackabilityScore >= 60 || i.under100kCount >= 2).length;
  const avoidCnt = all.filter(i => i.opportunityLabel === 'Red Ocean Wall' || i.opportunityLabel === 'Low Opportunity' || i.crackabilityScore <= 20).length;
  const topBest = [...all].sort((a, b) => b.opportunityScore - a.opportunityScore)[0];

  const rows = items.length ? items.map((item, idx) => `
    <tr>
      <td class="comp-rank">#${idx + 1}</td>
      <td>
        <div style="font-weight:600;color:var(--text);cursor:pointer" onclick="quickAnalyzeKeyword('${escJs(item.keyword)}', '${escJs(country)}')">${escHtml(item.keyword)}</div>
        <div style="font-size:11px;color:var(--text3)">#1: ${escHtml(item.topApp?.title || '—')} (${escHtml(item.topApp?.installsText || '—')})</div>
      </td>
      <td><span class="badge ${item.badgeClass}">${escHtml(item.opportunityLabel)} (${item.opportunityScore})</span></td>
      <td style="font-family:var(--mono);font-weight:600;color:${item.volumeScore >= 60 ? 'var(--accent)' : 'var(--yellow)'}">${item.volumeScore} <small style="color:var(--text3)">(${escHtml(item.searchesPerMonth)})</small></td>
      <td style="font-family:var(--mono);font-weight:600;color:${item.difficultyScore >= 60 ? 'var(--red)' : 'var(--accent)'}">${item.difficultyScore}</td>
      <td style="font-family:var(--mono);font-weight:600;color:${item.crackabilityScore >= 60 ? 'var(--accent)' : (item.crackabilityScore >= 35 ? 'var(--yellow)' : 'var(--red)')}">${item.crackabilityScore}</td>
      <td style="font-family:var(--mono)">${item.under100kCount}/${item.totalRanked}</td>
      <td style="font-family:var(--mono);color:var(--yellow)">${item.avgRating}★</td>
      <td>
        <div style="display:flex;gap:6px">
          <button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(item.keyword)}', '${escJs(country)}')">⌗ Deep</button>
          <button type="button" class="card-mini-btn" onclick="openIdeaBlueprint('${escJs(item.keyword)}', '${escJs(country)}')">🛠 Plan</button>
        </div>
      </td>
    </tr>
  `).join('') : `<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:1.5rem">No keywords match the active filter.</td></tr>`;

  el.innerHTML = `
    <div class="keyword-report">
      <div class="idea-summary-strip" style="margin-bottom:0">
        <div class="idea-sum-box"><div class="idea-sum-lbl">Keywords Compared</div><div class="idea-sum-val">${all.length}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">🟢 Top Opportunities</div><div class="idea-sum-val green">${winnersCnt}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">⚡ Indie Crackable</div><div class="idea-sum-val blue">${indieCnt}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">🔴 Red Ocean / Hard</div><div class="idea-sum-val red">${avoidCnt}</div></div>
        <div class="idea-sum-box"><div class="idea-sum-lbl">#1 Best Keyword</div><div class="idea-sum-val green" style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${escHtml(topBest?.keyword || '')}">${topBest ? `${escHtml(topBest.keyword)} (${topBest.opportunityScore})` : '—'}</div></div>
      </div>

      <div class="results-toolbar" style="margin-bottom:0">
        <div class="results-toolbar-left">
          <input type="text" class="toolbar-filter-input" placeholder="Search in table..."
            value="${escHtml(kwCompareState.searchText)}" oninput="onKwCompareSearch(this.value)" />
          <button type="button" class="chip ${kwCompareState.filterTier === 'all' ? 'active-filter' : ''}" onclick="setKwCompareFilter('all')">All (${all.length})</button>
          <button type="button" class="chip ${kwCompareState.filterTier === 'winners' ? 'active-filter' : ''}" onclick="setKwCompareFilter('winners')">🟢 Opportunities (${winnersCnt})</button>
          <button type="button" class="chip ${kwCompareState.filterTier === 'indie' ? 'active-filter' : ''}" onclick="setKwCompareFilter('indie')">⚡ Indie Friendly (${indieCnt})</button>
          <button type="button" class="chip ${kwCompareState.filterTier === 'avoid' ? 'active-filter' : ''}" onclick="setKwCompareFilter('avoid')">🔴 Avoid (${avoidCnt})</button>
        </div>
        <div class="results-toolbar-right">
          <select class="toolbar-select" onchange="setKwCompareSort(this.value)">
            <option value="opportunity" ${kwCompareState.sortBy === 'opportunity' ? 'selected' : ''}>Sort: Opportunity Score</option>
            <option value="volume" ${kwCompareState.sortBy === 'volume' ? 'selected' : ''}>Sort: Highest Volume</option>
            <option value="crackability" ${kwCompareState.sortBy === 'crackability' ? 'selected' : ''}>Sort: Highest Crackability</option>
            <option value="difficulty_asc" ${kwCompareState.sortBy === 'difficulty_asc' ? 'selected' : ''}>Sort: Easiest Difficulty</option>
            <option value="indie" ${kwCompareState.sortBy === 'indie' ? 'selected' : ''}>Sort: Most ≤100K Apps</option>
            <option value="rating_asc" ${kwCompareState.sortBy === 'rating_asc' ? 'selected' : ''}>Sort: Lowest Competitor ★</option>
          </select>
          <button type="button" class="copy-inline-btn" onclick="copyKwCompareWinners(this)">📋 Copy Winners</button>
          <button type="button" class="chip" onclick="exportKwCompareCsv()">⬇ CSV</button>
        </div>
      </div>

      <div class="compare-table-panel">
        <div class="aso-panel-header">
          <div class="aso-panel-title">⚖️ Side-by-Side Keyword Comparison · ${flag} ${escHtml(cName)}</div>
          <span class="aso-panel-sub">Showing ${items.length} of ${all.length} keywords</span>
        </div>
        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Keyword</th>
                <th>Opportunity</th>
                <th>Volume</th>
                <th>Difficulty</th>
                <th>Crackable</th>
                <th>≤100K Top20</th>
                <th>Avg Rating</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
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

  saveHistory('pe_recent_aso', kw);
  renderAsoRecent();

  btn.disabled = true;
  out.innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <span>Analyzing "${escHtml(kw)}" in ${country.toUpperCase()} (Search Volume, Difficulty, Indie Crackability, Live Long-Tails)...</span>
    </div>
  `;

  try {
    const data = await fetchJson(`${API}/api/keyword-analysis?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}`);
    lastAsoReport = data;
    renderKeywordReport(out, data);
  } catch (err) {
    renderError(out, err.message || 'Failed to analyze keyword');
  }
  btn.disabled = false;
}

function renderKeywordReport(el, data) {
  const {
    keyword, country, countryInfo, volume, difficulty, crackability,
    opportunity, downloadEstimates, stats, rankedApps, suggestions,
    competitorKeywords, recommendations,
  } = data;

  const flag = countryInfo?.flag || '🌐';
  const cName = countryInfo?.name || country.toUpperCase();

  const volColor = volume?.color || 'green';
  const diffColor = difficulty?.color || 'yellow';
  const crkColor = crackability?.color || 'yellow';
  const oppBadge = `<span class="badge ${opportunity.badgeClass}" style="font-size:12px;padding:4px 10px">${escHtml(opportunity.label)}</span>`;

  window._copyBuffer['aso:all_comps'] = window.formatCompetitorsCopyText(
    `TOP RANKING COMPETITORS FOR "${keyword}" (${cName})`,
    rankedApps || []
  );

  const recsHtml = (recommendations && recommendations.length)
    ? `<div class="aso-recs-grid">
         ${recommendations.map(r => `
           <div class="aso-rec-card rec-${escHtml(r.type || 'win')}">
             <div class="aso-rec-title">${r.type === 'danger' ? '🚨' : (r.type === 'warn' ? '⚠️' : '✅')} ${escHtml(r.title)}</div>
             <div class="aso-rec-detail">${escHtml(r.detail)}</div>
           </div>
         `).join('')}
       </div>`
    : '';

  const suggestionsHtml = suggestions?.length
    ? suggestions.map(s => `
        <div class="suggestion-item" onclick="quickAnalyzeKeyword('${escJs(s.term)}', '${escJs(country)}')" title="Click to analyze '${escHtml(s.term)}'">
          <span class="suggestion-term">⌕ ${escHtml(s.term)} ${s.isLive ? '<span class="live-tag">LIVE</span>' : ''}</span>
          <div class="suggestion-score-wrap">
            <span class="suggestion-score">${s.trafficScore}</span>
            <span class="badge badge-gray">${escHtml(s.trafficTier)}</span>
          </div>
        </div>
      `).join('')
    : '<div style="color:var(--text3);font-size:12px">No direct live autocomplete suggestions found.</div>';

  const compCloudHtml = (competitorKeywords && competitorKeywords.length)
    ? `<div class="extracted-chips">
         ${competitorKeywords.map(k => `
           <span class="kw-chip" onclick="quickAnalyzeKeyword('${escJs(k.term)}', '${escJs(country)}')" title="Used by ${k.appsUsing} Top ${stats.totalRanked || 20} competitors · Click to analyze">
             ${escHtml(k.term)} <span class="kw-density">${k.appsUsing} apps</span>
           </span>
         `).join('')}
       </div>`
    : '<div style="color:var(--text3);font-size:12px">Not enough competitor metadata to extract common terms.</div>';

  const competitorRows = rankedApps?.length
    ? rankedApps.map(app => {
        let matchClass = 'match-none';
        let matchText = 'None';
        if (app.matchType === 'exact') { matchClass = 'match-exact'; matchText = 'Exact'; }
        else if (app.matchType === 'broad') { matchClass = 'match-broad'; matchText = 'Broad'; }
        else if (app.matchType === 'partial') { matchClass = 'match-partial'; matchText = 'Partial'; }

        const icon = app.icon
          ? `<img class="comp-icon" src="${escHtml(app.icon)}" alt="" onerror="this.style.display='none'"/>`
          : `<div class="comp-icon" style="display:flex;align-items:center;justify-content:center;font-size:18px">📱</div>`;

        const isIndie = (app.installs || 0) <= 100000;
        const isStale = app.daysSinceUpdate != null && app.daysSinceUpdate >= 180;
        const isLowRating = app.scoreNum > 0 && app.scoreNum < 4.2;
        const isRecentRel = app.released && (Date.now() - new Date(app.released).getTime()) <= 730 * 86400 * 1000;

        return `
          <tr onclick="openDetail('${escJs(app.appId)}')" title="Click to view full app details">
            <td class="comp-rank">#${app.rank}</td>
            <td>
              <div class="comp-app-cell">
                ${icon}
                <div class="comp-app-info">
                  <div class="comp-title">${escHtml(app.title || 'Unknown')}</div>
                  <div class="comp-dev">${escHtml(app.developer || '—')}</div>
                </div>
              </div>
            </td>
            <td><span class="match-badge ${matchClass}">${matchText}</span></td>
            <td style="font-family:var(--mono);color:${isIndie ? 'var(--accent)' : 'var(--text)'};font-weight:600">
              ${escHtml(app.installsText || '—')}${isIndie ? ' <span class="badge badge-green" style="font-size:9px">Indie</span>' : ''}
            </td>
            <td style="font-family:var(--mono);color:${isLowRating ? 'var(--orange)' : 'var(--yellow)'};font-weight:600">${app.score !== '—' ? app.score + ' ★' : '—'}</td>
            <td style="font-family:var(--mono);color:var(--text2);font-size:11px">${app.estDailyVel != null ? '~' + fmtNum(app.estDailyVel) + '/d' : '—'}</td>
            <td style="font-family:var(--mono);color:${isRecentRel ? 'var(--accent)' : 'var(--text3)'};font-size:11px;white-space:nowrap">${app.released || '—'}</td>
            <td style="font-family:var(--mono);color:${isStale ? 'var(--accent)' : 'var(--text3)'};font-size:11px;white-space:nowrap">
              ${app.updated || '—'}${isStale ? ' <span class="badge badge-yellow" style="font-size:9px">Stale</span>' : ''}
            </td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="8" style="text-align:center;color:var(--text3);padding:2rem">No ranked apps found for this keyword in ${escHtml(cName)}</td></tr>`;

  el.innerHTML = `
    <div class="keyword-report">
      <!-- HERO -->
      <div class="keyword-hero">
        <div class="keyword-hero-left">
          <div class="keyword-title-row">
            <span class="keyword-title">"${escHtml(keyword)}"</span>
            <span class="keyword-country-pill">${flag} ${escHtml(cName)}</span>
            ${oppBadge}
          </div>
          <div class="keyword-hero-meta">
            <div>Title Matches: <span>${stats.exactMatches} Exact, ${stats.broadMatches} Broad</span></div>
            <div>Indie (≤100K): <span>${stats.under100kCount || 0}/${stats.totalRanked}</span></div>
            <div>Stale 6m+: <span>${stats.stale180Count || 0}</span></div>
            <div>Avg Rating: <span>${stats.avgRating} ★</span></div>
            <div>Median Installs: <span>${fmtInstalls(stats.medianInstalls || stats.avgInstalls)}</span></div>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-accent" style="flex:0 0 auto" onclick="openIdeaBlueprint('${escJs(keyword)}', '${escJs(country)}')">
            🛠 Build Blueprint
          </button>
          <button class="btn-outline" style="flex:0 0 auto" onclick="openStudioToolWithKeyword('visual', '${escJs(keyword)}', '${escJs(country)}')">
            🖼️ Screenshots
          </button>
          <button class="btn-outline" style="flex:0 0 auto" onclick="openStudioToolWithKeyword('local', '${escJs(keyword)}')">
            🌍 12 Markets
          </button>
          <button class="btn-outline" style="flex:0 0 auto" onclick="loadCountryComparison('${escJs(keyword)}')" id="compareCountriesBtn">
            🌐 Global (8)
          </button>
          <button class="btn-outline" style="flex:0 0 auto" onclick="exportAsoCsv()">
            ⬇ CSV
          </button>
        </div>
      </div>

      <!-- 5 METRICS CARDS -->
      <div class="keyword-metrics-grid">
        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Search Volume</span>
            <span class="metric-badge badge-${volColor}">${escHtml(volume.tier)}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num ${volColor}">${volume.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track"><div class="metric-bar-fill ${volColor}" style="width:${volume.score}%"></div></div>
          <div class="metric-sub-detail">Est. Monthly Searches: <strong>${escHtml(volume.searchesPerMonth)}</strong></div>
        </div>

        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">ASO Difficulty</span>
            <span class="metric-badge badge-${diffColor}">${escHtml(difficulty.label)}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num ${diffColor}">${difficulty.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track"><div class="metric-bar-fill ${diffColor}" style="width:${difficulty.score}%"></div></div>
          <div class="metric-sub-detail">Title Density: <strong>${difficulty.titleDensity}%</strong> · Install Barrier: <strong>${difficulty.installsBarrier}%</strong></div>
        </div>

        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Indie Crackability</span>
            <span class="metric-badge badge-${crkColor}">${escHtml(crackability?.label || '—')}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num ${crkColor}">${crackability?.score ?? 50}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track"><div class="metric-bar-fill ${crkColor}" style="width:${crackability?.score ?? 50}%"></div></div>
          <div class="metric-sub-detail">≤100K in Top ${stats.totalRanked || 20}: <strong>${stats.under100kCount || 0}</strong> · Newcomers (&lt;2y): <strong>${stats.newcomerWinners || 0}</strong></div>
        </div>

        <div class="metric-card">
          <div class="metric-card-header">
            <span class="metric-card-label">Opportunity Score</span>
            <span class="metric-badge ${opportunity.badgeClass}">${escHtml(opportunity.label)}</span>
          </div>
          <div class="metric-main-row">
            <span class="metric-big-num green">${opportunity.score}</span>
            <span class="metric-max-score">/ 100</span>
          </div>
          <div class="metric-bar-track"><div class="metric-bar-fill green" style="width:${opportunity.score}%"></div></div>
          <div class="metric-sub-detail" style="font-size:11.5px">${escHtml(opportunity.advice)}</div>
        </div>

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

      <!-- ACTIONABLE ASO RECOMMENDATIONS -->
      ${recsHtml}

      <!-- 2-COLUMNS: Competitors vs Live Suggestions + Competitor Keyword Cloud + Global -->
      <div class="aso-columns">
        <div style="display:flex;flex-direction:column;gap:1.25rem">
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🏆 Top Ranking Competitors in ${escHtml(cName)}</div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="aso-panel-sub">${rankedApps.length} apps analyzed</span>
                ${rankedApps.length ? `<button type="button" class="copy-inline-btn" onclick="copyFromBuffer('aso:all_comps', this)" title="Copy all Top ${rankedApps.length} competitors' titles &amp; descriptions at once">📋 Copy All Titles &amp; Descs</button>` : ''}
              </div>
            </div>
            <div class="competitor-table-wrap">
              <table class="competitor-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>App</th>
                    <th>Match</th>
                    <th>Installs</th>
                    <th>Rating</th>
                    <th>Velocity</th>
                    <th>Released</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>${competitorRows}</tbody>
              </table>
            </div>
          </div>

          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🏷️ Competitor Title &amp; Summary Keyword Cloud</div>
              <span class="aso-panel-sub">Click any term to analyze</span>
            </div>
            ${compCloudHtml}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:1.25rem">
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">💡 Live Play Store Long-Tail Keywords</div>
              <span class="aso-panel-sub">Real user searches</span>
            </div>
            <div class="suggestions-grid">${suggestionsHtml}</div>
          </div>

          <div class="aso-panel" id="countryComparisonPanel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🌐 Global Storefront Ranking</div>
              <span class="aso-panel-sub">Top App &amp; Entry Signal</span>
            </div>
            <div id="countryComparisonBody" class="country-comp-grid">
              <button class="btn-outline" style="width:100%" onclick="loadCountryComparison('${escJs(keyword)}')">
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
  container.innerHTML = `<div class="loading-state" style="padding:1rem"><div class="spinner"></div><span>Querying 8 global storefronts...</span></div>`;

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
      const installs = topApp?.installsText ? `(${topApp.installsText})` : '';
      const entryBadge = c.entrySignal === 'Easy'
        ? `<span class="badge badge-green" style="font-size:9px">Easy</span>`
        : c.entrySignal === 'Open'
        ? `<span class="badge badge-blue" style="font-size:9px">Open</span>`
        : `<span class="badge badge-gray" style="font-size:9px">Hard</span>`;

      return `
        <div class="country-comp-card" onclick="quickAnalyzeKeyword('${escJs(keyword)}', '${escJs(c.country)}')" style="cursor:pointer" title="Click to run full ASO in ${escHtml(c.countryName)}">
          <div class="country-comp-left">
            <span class="country-flag">${c.flag}</span>
            <span class="country-label">${escHtml(c.countryName)}</span>
          </div>
          <div class="country-comp-right">
            <span class="country-top-app-title" title="${escHtml(appTitle)}">#1: ${escHtml(appTitle)}</span>
            <span style="font-size:10px;color:var(--accent);font-family:var(--mono)">${escHtml(installs)}</span>
            ${entryBadge}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="error-state" style="padding:0.5rem">Failed to load country comparisons</div>`;
  }
}

/* ── Organic App Idea Finder (Zero AI API Key · Daily/Weekly Fresh) ── */
const SEEN_IDEAS_KEY = 'pe_seen_idea_keywords_v1';
const IDEA_CADENCE_KEY = 'pe_idea_cadence_v1';

const ideaState = window.ideaState = {
  packs: [],
  selectedPack: 'daily_fresh',
  cadence: (function() {
    try { return localStorage.getItem(IDEA_CADENCE_KEY) === 'weekly' ? 'weekly' : 'daily'; } catch { return 'daily'; }
  })(),
  ideas: [],
  skippedTraps: [],
  filter: 'all',
  scanning: false,
  scanToken: 0,
  sourceLabel: '',
  originMap: {},
  periodInfo: null,
};

function getSeenIdeaKeywords() {
  try {
    const raw = localStorage.getItem(SEEN_IDEAS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function recordSeenIdeaKeywords(keywords) {
  const existing = getSeenIdeaKeywords();
  const set = new Set(existing.map(k => String(k).toLowerCase()));
  for (const kw of (keywords || [])) {
    const clean = String(kw || '').trim().toLowerCase();
    if (clean) set.add(clean);
  }
  const capped = [...set].slice(-600);
  try { localStorage.setItem(SEEN_IDEAS_KEY, JSON.stringify(capped)); } catch {}
  updateSeenIdeasCounter();
}

function resetSeenIdeaKeywords() {
  try { localStorage.removeItem(SEEN_IDEAS_KEY); } catch {}
  updateSeenIdeasCounter();
}

function updateSeenIdeasCounter() {
  const el = document.getElementById('ideaSeenCount');
  if (!el) return;
  const count = getSeenIdeaKeywords().length;
  el.textContent = `${count} explored`;
}

function updateIdeaCadenceUi() {
  document.querySelectorAll('[data-idea-cadence]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ideaCadence === ideaState.cadence);
  });
  const stamp = document.getElementById('ideaPeriodStamp');
  const firstPack = ideaState.packs[0];
  if (stamp) {
    if (ideaState.cadence === 'weekly') {
      stamp.textContent = firstPack?.weeklyLabel ? `Weekly · ${firstPack.weeklyLabel}` : 'Weekly Fresh';
    } else {
      stamp.textContent = firstPack?.dailyLabel ? `Daily · ${firstPack.dailyLabel}` : 'Daily Fresh';
    }
  }
}

window.setIdeaCadence = function(cadence) {
  ideaState.cadence = cadence === 'weekly' ? 'weekly' : 'daily';
  try { localStorage.setItem(IDEA_CADENCE_KEY, ideaState.cadence); } catch {}
  updateIdeaCadenceUi();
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
    if (ideaState.packs.length && !ideaState.packs.some(p => p.id === ideaState.selectedPack)) {
      ideaState.selectedPack = ideaState.packs[0].id;
    }
    renderIdeaPacks();
    updateIdeaCadenceUi();
    updateSeenIdeasCounter();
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
        <span>${p.icon || '✧'} ${escHtml(p.name)}</span>
        <span class="pack-card-count">${p.count}+</span>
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
  const shuffleBtn = document.getElementById('ideaShufflePackBtn');
  const expandBtn = document.getElementById('ideaExpandBtn');
  const valBtn = document.getElementById('ideaValidateBtn');

  if (barWrap) barWrap.style.display = 'flex';
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
  if (txt) txt.textContent = text;
  if (stopBtn) stopBtn.style.display = scanning ? 'inline-block' : 'none';
  if (scoutBtn) scoutBtn.disabled = scanning;
  if (shuffleBtn) shuffleBtn.disabled = scanning;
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
          <div class="idea-card-title">
            ${escHtml(idea.ideaTitle)}
            ${ideaState.originMap[idea.keyword?.toLowerCase()] === 'live'
              ? '<span class="badge badge-fresh-live" style="margin-left:6px" title="Freshly harvested from live Google Play Autocomplete">✨ LIVE NEW</span>'
              : ideaState.originMap[idea.keyword?.toLowerCase()] === 'rotated'
              ? '<span class="badge badge-fresh-rot" style="margin-left:6px" title="Fresh rotated unseen niche pick">🔄 FRESH</span>'
              : ''}
          </div>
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
          <div class="stat-label">≤100K Top20</div>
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
          <div class="idea-comp-strip-title">Top 4 of ${(idea.competitors || []).length || 20} Competitors (open Blueprint for all ${(idea.competitors || []).length || 20})</div>
          ${compHtml}
        </div>
      ` : ''}

      <div class="idea-card-actions">
        <button class="btn-accent" onclick="openIdeaBlueprint('${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}')">
          🛠 Blueprint
        </button>
        <button class="btn-outline" style="flex:0 0 auto" onclick="toggleSaveIdea('${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}', ${idea.organicScore || 0}, '${escJs(idea.verdict?.label || '')}', '${escJs(idea.estimatedDaily?.label || '')}')" title="Save idea to your persistent shortlist">
          ${typeof window.isIdeaSaved === 'function' && window.isIdeaSaved(idea.keyword, idea.country || 'us') ? '★ Saved' : '☆ Save'}
        </button>
        <button class="btn-outline" style="flex:0 0 auto" onclick="openStudioToolWithKeyword('privacy', '${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}')" title="Compare Google Play vs Apple iOS App Store">
          📱 iOS
        </button>
        <button class="btn-outline" style="flex:0 0 auto" onclick="quickAnalyzeKeyword('${escJs(idea.keyword)}', '${escJs(idea.country || 'us')}')">
          ⌗ ASO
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

async function scoutSelectedPack({ forceShuffle = false } = {}) {
  const limit = parseInt(document.getElementById('ideaScanLimit')?.value || '10', 10);
  if (!ideaState.packs.length) {
    await loadIdeaPacks();
  }
  const activePack = ideaState.packs.find(p => p.id === ideaState.selectedPack) || ideaState.packs[0];
  if (!activePack) return;

  const country = document.getElementById('ideaCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const skipDeadTraps = document.getElementById('ideaSkipDead')?.checked !== false;
  const skipSeen = document.getElementById('ideaSkipSeen')?.checked !== false;
  const excludeKeywords = skipSeen ? getSeenIdeaKeywords() : [];
  const cadence = ideaState.cadence || 'daily';

  setIdeaProgress(6, `Harvesting fresh ${cadence} keywords for ${activePack.name} (live Google Play autocomplete + unseen rotation)...`, true);
  renderLoading(document.getElementById('ideaResults'), `Generating fresh ${cadence} unseen keywords for ${activePack.name} in ${country.toUpperCase()}...`);

  try {
    const fresh = await fetchJson(`${API}/api/ideas/fresh-pack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pack: activePack.id,
        cadence,
        country,
        lang,
        limit,
        excludeKeywords,
        skipDeadTraps,
        nonce: forceShuffle ? `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : '',
      }),
    });

    ideaState.originMap = {};
    for (const item of (fresh.items || [])) {
      ideaState.originMap[item.keyword.toLowerCase()] = item.origin;
    }
    ideaState.periodInfo = { cadence: fresh.cadence, periodLabel: fresh.periodLabel, liveCount: fresh.liveCount, rotatedCount: fresh.rotatedCount };

    const candidates = fresh.candidates || [];
    if (!candidates.length) {
      setIdeaProgress(0, 'No fresh keywords returned. Try clicking Reset Seen History.', false);
      renderError(document.getElementById('ideaResults'), 'Could not find fresh unseen keywords. Click "↺ Reset" next to explored count and try again.');
      return;
    }

    // Record newly generated keywords so next Daily/Weekly scout never repeats old ones!
    recordSeenIdeaKeywords(candidates);

    const label = `${activePack.name} · ${fresh.cadence === 'weekly' ? 'Weekly' : 'Daily'} (${fresh.periodLabel}) · ${fresh.liveCount} Live + ${fresh.rotatedCount} Rotated`;
    await runBatchEvaluation(candidates, label, fresh.skippedTraps || []);
  } catch (err) {
    setIdeaProgress(0, 'Fresh pack generation failed.', false);
    renderError(document.getElementById('ideaResults'), err.message || 'Could not generate fresh keywords for this pack.');
  }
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

  window._copyBuffer['bp:title'] = kit.recommendedTitle || '';
  window._copyBuffer['bp:short'] = kit.recommendedShortDesc || '';
  window._copyBuffer['bp:keywords'] = (kit.secondaryKeywords || []).join(', ');
  window._copyBuffer['bp:both'] = `Title:\n${kit.recommendedTitle || ''}\n\nShort Description:\n${kit.recommendedShortDesc || ''}`;
  window._copyBuffer['bp:all_comps'] = window.formatCompetitorsCopyText(
    `TOP RANKING COMPETITORS FOR "${data.keyword || data.ideaTitle}" (${(data.country || 'us').toUpperCase()})`,
    data.competitors || []
  );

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

  const compRows = (data.competitors || []).map(c => {
    const isRecentRel = c.released && (Date.now() - new Date(c.released).getTime()) <= 730 * 86400 * 1000;
    return `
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
      <td style="font-family:var(--mono);font-size:11px;color:${isRecentRel ? 'var(--accent)' : 'var(--text3)'};white-space:nowrap">${c.released || '—'}</td>
      <td style="font-family:var(--mono);font-size:11px;color:${(c.daysSinceUpdate || 0) >= 180 ? 'var(--accent)' : 'var(--text3)'};white-space:nowrap">${c.updated || '—'}</td>
    </tr>
  `;
  }).join('');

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
        <div class="bp-section-title">
          <span>🚀 Play Store ASO Launch Kit</span>
          <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('bp:both', this)">📋 Copy Title + Short Desc</button>
        </div>
        <div class="aso-kit-box">
          <div class="aso-kit-field">
            <div class="aso-kit-lbl">
              <span>Suggested Play Store Title</span>
              <span style="display:flex;align-items:center;gap:8px">${kit.titleChars || 0} / 30 chars <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('bp:title', this)">📋 Copy</button></span>
            </div>
            <div class="aso-kit-val">${escHtml(kit.recommendedTitle || '')}</div>
          </div>
          <div class="aso-kit-field">
            <div class="aso-kit-lbl">
              <span>Suggested Short Description</span>
              <span style="display:flex;align-items:center;gap:8px">${kit.shortDescChars || 0} / 80 chars <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('bp:short', this)">📋 Copy</button></span>
            </div>
            <div class="aso-kit-val">${escHtml(kit.recommendedShortDesc || '')}</div>
          </div>
          <div class="aso-kit-field">
            <div class="aso-kit-lbl">
              <span>Target Long-Tail Keywords (Click to Run Deep ASO)</span>
              <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('bp:keywords', this)">📋 Copy Keywords</button>
            </div>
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
        <div class="bp-section-title">
          <span>🏆 Top ${(data.competitors || []).length || 20} Ranking Competitors Breakdown</span>
          <span style="display:flex;align-items:center;gap:8px">
            ${(data.competitors || []).length ? `<button type="button" class="copy-inline-btn" onclick="copyFromBuffer('bp:all_comps', this)" title="Copy all Top ${(data.competitors || []).length || 20} competitors' titles &amp; descriptions at once">📋 Copy All Titles &amp; Descs</button>` : ''}
            <span>Click any app for full details</span>
          </span>
        </div>
        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead>
              <tr><th>#</th><th>App</th><th>Installs</th><th>Rating</th><th>Velocity</th><th>Released</th><th>Updated</th></tr>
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
  if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&e.target.id==='keywordCompareInput') runKeywordCompare();
  if(e.key==='Enter'&&e.target.id==='trendingCustomKeywords') runTrendingDiscovery();
  if(e.key==='Enter'&&e.target.id==='lookupId') runLookup();
  if(e.key==='Enter'&&e.target.id==='devId') runDev();
});
document.addEventListener('DOMContentLoaded',()=>{
  loadIdeaPacks();
  loadCategories();
  loadTrendingPresets();
  renderSearchRecent();
  renderAsoRecent();
  updateSearchFilterBadge();

  document.querySelectorAll('.nav-item').forEach(el=>el.addEventListener('click',()=>switchTab(el.dataset.tab)));
  document.getElementById('searchBtn').addEventListener('click',runSearch);
  document.getElementById('searchFiltersToggleBtn')?.addEventListener('click', () => {
    const drawer = document.getElementById('searchFiltersDrawer');
    const toggleBtn = document.getElementById('searchFiltersToggleBtn');
    const isOpen = drawer?.classList.toggle('open');
    toggleBtn?.classList.toggle('open', Boolean(isOpen));
  });
  document.getElementById('searchResetFiltersBtn')?.addEventListener('click', resetSearchFilters);
  ['searchCategory','searchPrice','searchMinInstalls','searchMaxInstalls','searchMinRating','searchMinReviews','searchContent','searchReleasedAfter','searchReleasedBefore','searchAllCategories'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', updateSearchFilterBadge);
  });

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
  document.getElementById('keywordCompareBtn')?.addEventListener('click', runKeywordCompare);
  document.getElementById('keywordCompareStopBtn')?.addEventListener('click', stopKeywordCompare);
  document.getElementById('keywordCompareInput')?.addEventListener('input', updateKeywordCompareCounter);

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
      if (asoMode === 'compare') {
        const cVal = document.getElementById('keywordCompareInput')?.value?.trim();
        if (cVal) runKeywordCompare();
      } else {
        const val = document.getElementById('keywordInput')?.value?.trim();
        if (val) runKeywordAnalysis();
      }
    });
  }

  document.getElementById('ideaScoutPackBtn')?.addEventListener('click', () => scoutSelectedPack({ forceShuffle: false }));
  document.getElementById('ideaShufflePackBtn')?.addEventListener('click', () => scoutSelectedPack({ forceShuffle: true }));
  document.getElementById('ideaResetSeenBtn')?.addEventListener('click', () => {
    resetSeenIdeaKeywords();
    setIdeaProgress(0, 'Explored keyword history cleared — all packs ready for fresh discovery.', false);
  });
  document.getElementById('ideaExpandBtn')?.addEventListener('click', () => expandAndScoreSeed());
  document.getElementById('ideaValidateBtn')?.addEventListener('click', () => validateSingleIdea());
  document.getElementById('ideaStopBtn')?.addEventListener('click', stopIdeaScan);

  document.getElementById('topBtn').addEventListener('click',runTop);
  document.getElementById('trendingBtn').addEventListener('click',()=>runTrendingDiscovery());
  document.getElementById('trendingStopBtn')?.addEventListener('click', stopTrendingScan);
  document.getElementById('trendingSort').addEventListener('change',renderTrendingGrid);
  document.getElementById('trendingAutoRefresh').addEventListener('change',updateTrendingAutoRefresh);
  document.getElementById('trendingRefreshMinutes').addEventListener('change',updateTrendingAutoRefresh);
  document.getElementById('lookupBtn').addEventListener('click',()=>runLookup());
  document.getElementById('devBtn').addEventListener('click',()=>runDev());
  document.getElementById('menuToggle').addEventListener('click',()=>document.getElementById('sidebar').classList.toggle('open'));
});
