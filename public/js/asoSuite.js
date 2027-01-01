/* ═══════════════════════════════════════════════════════════════════════
   Pro ASO Studio, Saved Watchlist & Shareable URL Router (Zero AI API Key)
   ═══════════════════════════════════════════════════════════════════════ */

const WATCH_STORAGE_KEY = 'pe_saved_workspace_v1';

function loadWorkspaceStore() {
  try {
    const raw = localStorage.getItem(WATCH_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      ideas: Array.isArray(parsed.ideas) ? parsed.ideas : [],
      apps: Array.isArray(parsed.apps) ? parsed.apps : [],
      rankProjects: Array.isArray(parsed.rankProjects) ? parsed.rankProjects : [],
    };
  } catch {
    return { ideas: [], apps: [], rankProjects: [] };
  }
}

function saveWorkspaceStore(store) {
  try {
    localStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify(store));
  } catch {}
  updateSavedBadge();
}

function updateSavedBadge() {
  const badge = document.getElementById('savedNavBadge');
  if (!badge) return;
  const store = loadWorkspaceStore();
  const total = store.ideas.length + store.apps.length + store.rankProjects.length;
  badge.textContent = String(total);
  badge.style.display = total > 0 ? 'inline-block' : 'none';
}

/* ── Save / Watch Helpers (Called from App Cards, Idea Cards & Detail Modal) ─ */
window.toggleSaveIdea = function(keyword, country, organicScore, verdictLabel, estDaily) {
  const store = loadWorkspaceStore();
  const key = `${String(keyword).toLowerCase()}:${String(country || 'us').toLowerCase()}`;
  const existsIdx = store.ideas.findIndex(i => `${i.keyword.toLowerCase()}:${(i.country || 'us').toLowerCase()}` === key);
  let saved = false;
  if (existsIdx >= 0) {
    store.ideas.splice(existsIdx, 1);
  } else {
    store.ideas.unshift({
      keyword,
      country: country || 'us',
      organicScore: Number(organicScore) || 0,
      verdictLabel: verdictLabel || '',
      estDaily: estDaily || '',
      savedAt: new Date().toISOString().slice(0, 10),
    });
    saved = true;
  }
  saveWorkspaceStore(store);
  renderSavedWorkspace();
  if (typeof renderIdeaResults === 'function' && window.ideaState?.ideas?.length) {
    renderIdeaResults();
  }
  return saved;
};

window.isIdeaSaved = function(keyword, country) {
  const store = loadWorkspaceStore();
  const key = `${String(keyword).toLowerCase()}:${String(country || 'us').toLowerCase()}`;
  return store.ideas.some(i => `${i.keyword.toLowerCase()}:${(i.country || 'us').toLowerCase()}` === key);
};

window.toggleWatchApp = function(appId, title, developer, installsText, score, icon) {
  const store = loadWorkspaceStore();
  const idx = store.apps.findIndex(a => a.appId === appId);
  let watched = false;
  if (idx >= 0) {
    store.apps.splice(idx, 1);
  } else {
    store.apps.unshift({
      appId,
      title: title || appId,
      developer: developer || '—',
      installsText: installsText || '—',
      score: score || '—',
      icon: icon || null,
      savedAt: new Date().toISOString().slice(0, 10),
    });
    watched = true;
  }
  saveWorkspaceStore(store);
  renderSavedWorkspace();
  return watched;
};

window.isAppWatched = function(appId) {
  const store = loadWorkspaceStore();
  return store.apps.some(a => a.appId === appId);
};

window.trackAppInStudio = function(appId, sampleKeywords = '') {
  closeModal();
  switchTab('studio');
  switchStudioTool('ranks');
  const appInput = document.getElementById('rankAppId');
  const kwInput = document.getElementById('rankKeywords');
  if (appInput) appInput.value = appId || '';
  if (kwInput && sampleKeywords) kwInput.value = sampleKeywords;
};

/* ── Studio Sub-Tab Switcher ────────────────────────────────────────── */
let activeStudioTool = 'ranks';

window.switchStudioTool = function(tool) {
  activeStudioTool = tool || 'ranks';
  document.querySelectorAll('#studioSubnav [data-studio]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.studio === activeStudioTool);
  });
  document.querySelectorAll('.studio-control-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === `studio-ctrl-${activeStudioTool}`);
  });
  if (activeStudioTool === 'ranks') renderRankProjectsRow();
};

window.openStudioToolWithKeyword = function(tool, keyword, country) {
  closeModal();
  switchTab('studio');
  switchStudioTool(tool);
  if (tool === 'visual') {
    const inp = document.getElementById('visualKeyword');
    if (inp && keyword) inp.value = keyword;
    if (country && document.getElementById('visualCountry')) document.getElementById('visualCountry').value = country;
    if (keyword) runVisualBoard();
  } else if (tool === 'local') {
    const inp = document.getElementById('localKeyword');
    if (inp && keyword) inp.value = keyword;
    if (keyword) runLocalizationScan();
  } else if (tool === 'privacy') {
    const inp = document.getElementById('privacyKeyword');
    if (inp && keyword) inp.value = keyword;
    if (country && document.getElementById('privacyCountry')) document.getElementById('privacyCountry').value = country;
    if (keyword) runCrossPlatformCompare();
  } else if (tool === 'listing') {
    const inp = document.getElementById('listCompKeyword');
    if (inp && keyword) inp.value = keyword;
  }
};

/* ── 1. KEYWORD RANK TRACKER ────────────────────────────────────────── */
function renderRankProjectsRow() {
  const row = document.getElementById('rankProjectsRow');
  if (!row) return;
  const store = loadWorkspaceStore();
  if (!store.rankProjects.length) {
    row.innerHTML = `<span class="preset-label">Examples:</span>
      <button type="button" class="chip" onclick="loadRankPreset('com.daemon.ebookconverter', 'ebook converter, epub to pdf, mobi converter, pdf to epub', 'us')">Ebook Converter Demo</button>
      <button type="button" class="chip" onclick="loadRankPreset('com.vialsoft.radarbot_free', 'speed camera detector, radar detector, speed trap, traffic camera', 'us')">Radarbot Demo</button>`;
    return;
  }
  row.innerHTML = `<span class="preset-label">Saved Apps:</span>` + store.rankProjects.map((p, idx) => `
    <button type="button" class="chip chip-action" onclick="loadSavedRankProject(${idx})" title="${escHtml(p.keywords)}">
      📈 ${escHtml(p.label || p.appId)} (${(p.country || 'us').toUpperCase()})
    </button>
  `).join('');
}

window.loadRankPreset = function(appId, keywords, country) {
  document.getElementById('rankAppId').value = appId;
  document.getElementById('rankKeywords').value = keywords;
  if (country) document.getElementById('rankCountry').value = country;
  runRankCheck();
};

window.loadSavedRankProject = function(idx) {
  const store = loadWorkspaceStore();
  const p = store.rankProjects[idx];
  if (!p) return;
  document.getElementById('rankAppId').value = p.appId;
  document.getElementById('rankKeywords').value = p.keywords;
  if (p.country) document.getElementById('rankCountry').value = p.country;
  runRankCheck();
};

function saveRankProject() {
  const appId = document.getElementById('rankAppId')?.value.trim();
  const keywords = document.getElementById('rankKeywords')?.value.trim();
  const country = document.getElementById('rankCountry')?.value || 'us';
  if (!appId || !keywords) {
    renderError(document.getElementById('studioResults'), 'Enter both an App Package ID and Target Keywords to save a Rank Tracker project.');
    return;
  }
  const store = loadWorkspaceStore();
  const existing = store.rankProjects.find(p => p.appId === appId && p.country === country);
  if (existing) {
    existing.keywords = keywords;
  } else {
    store.rankProjects.unshift({
      appId,
      label: appId.split('.').slice(-1)[0] || appId,
      keywords,
      country,
      history: [],
    });
  }
  saveWorkspaceStore(store);
  renderRankProjectsRow();
  renderSavedWorkspace();
}

let lastRankCheckData = null;

window.exportRankCsv = function() {
  if (!lastRankCheckData?.ranks?.length) return;
  downloadCsv(
    `rank-tracker-${lastRankCheckData.appId}-${lastRankCheckData.country}.csv`,
    ['Keyword', 'Rank', 'In Top 10', '#1 Competitor', '#1 Installs', '#1 Rating', 'Checked At'],
    lastRankCheckData.ranks.map(r => [
      r.keyword, r.rank || 'Not in Top 50', r.inTop10 ? 'Yes' : 'No',
      r.leader?.title || '', r.leader?.installsText || '', r.leader?.score || '', lastRankCheckData.checkedAt,
    ])
  );
};

async function runRankCheck() {
  const appId = document.getElementById('rankAppId')?.value.trim();
  const keywords = document.getElementById('rankKeywords')?.value.trim();
  const country = document.getElementById('rankCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!appId || !keywords) {
    renderError(out, 'Enter an App Package ID and at least one keyword (comma-separated).');
    return;
  }

  renderLoading(out, `Checking Top 50 Play Store rankings for ${appId} in ${country.toUpperCase()}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/rank-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appId, keywords, country, lang }),
    });
    lastRankCheckData = data;

    // Compare against previous snapshot & save new snapshot in localStorage
    const store = loadWorkspaceStore();
    let proj = store.rankProjects.find(p => p.appId === appId && p.country === country);
    const prevRanksMap = {};
    if (proj && proj.history?.length) {
      const lastSnap = proj.history[0];
      for (const item of (lastSnap.ranks || [])) {
        prevRanksMap[item.keyword.toLowerCase()] = item.rank;
      }
    }

    // Auto-record snapshot if project exists (or update label)
    if (proj) {
      if (data.app?.title) proj.label = data.app.title.slice(0, 22);
      proj.keywords = keywords;
      proj.history = [
        { date: data.checkedAt.slice(0, 10), ranks: data.ranks.map(r => ({ keyword: r.keyword, rank: r.rank })) },
        ...(proj.history || []).filter(h => h.date !== data.checkedAt.slice(0, 10)),
      ].slice(0, 14);
      saveWorkspaceStore(store);
      renderRankProjectsRow();
    }

    const rows = data.ranks.map(r => {
      const prev = prevRanksMap[r.keyword.toLowerCase()];
      let deltaHtml = `<span class="rank-delta-flat">—</span>`;
      if (prev != null && r.rank != null) {
        const diff = prev - r.rank;
        if (diff > 0) deltaHtml = `<span class="rank-delta-up">▲ +${diff}</span>`;
        else if (diff < 0) deltaHtml = `<span class="rank-delta-down">▼ ${diff}</span>`;
        else deltaHtml = `<span class="rank-delta-flat">• 0</span>`;
      } else if (prev == null && r.rank != null && Object.keys(prevRanksMap).length) {
        deltaHtml = `<span class="rank-delta-up">NEW</span>`;
      }

      const rankBadge = r.rank == null
        ? `<span class="badge badge-gray">&gt;50</span>`
        : r.rank <= 3
        ? `<span class="badge badge-green" style="font-size:12px;font-weight:700">#${r.rank}</span>`
        : r.rank <= 10
        ? `<span class="badge badge-blue" style="font-size:12px;font-weight:700">#${r.rank}</span>`
        : `<span class="badge badge-yellow">#${r.rank}</span>`;

      return `
        <tr>
          <td style="font-weight:600;color:var(--text)">${escHtml(r.keyword)}</td>
          <td>${rankBadge}</td>
          <td>${deltaHtml}</td>
          <td>
            <div style="font-weight:500;color:var(--text)">${escHtml(r.leader?.title || '—')}</div>
            <div style="font-size:11px;color:var(--text3);font-family:var(--mono)">${escHtml(r.leader?.installsText || '')} · ${r.leader?.score || '—'}★</div>
          </td>
          <td>
            <div style="display:flex;gap:6px">
              <button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(r.keyword)}', '${escJs(country)}')">⌗ ASO</button>
              <button type="button" class="card-mini-btn" onclick="openIdeaBlueprint('${escJs(r.keyword)}', '${escJs(country)}')">🛠 Plan</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    out.innerHTML = `
      <div class="compare-table-panel">
        <div class="keyword-hero" style="padding:1rem 1.2rem">
          <div style="display:flex;align-items:center;gap:12px">
            ${data.app?.icon ? `<img class="app-icon" src="${escHtml(data.app.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
            <div>
              <div style="font-size:17px;font-weight:600">${escHtml(data.app?.title || data.appId)}</div>
              <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${escHtml(data.appId)} · ${country.toUpperCase()} · ${escHtml(data.app?.installs || '—')} · ${data.app?.score || '—'}★</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-outline" style="flex:0 0 auto" onclick="exportRankCsv()">⬇ Export CSV</button>
            ${!proj ? `<button type="button" class="btn-accent" style="flex:0 0 auto" onclick="document.getElementById('rankSaveProjectBtn').click()">★ Save for Daily History</button>` : '<span class="badge badge-green" style="align-self:center">★ Snapshot Saved</span>'}
          </div>
        </div>

        <div class="idea-summary-strip" style="margin-bottom:0">
          <div class="idea-sum-box"><div class="idea-sum-lbl">Keywords Checked</div><div class="idea-sum-val">${data.summary.totalKeywords}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Ranked in Top 50</div><div class="idea-sum-val blue">${data.summary.rankedCount}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Ranked in Top 10</div><div class="idea-sum-val green">${data.summary.top10Count}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Best Position</div><div class="idea-sum-val green">${data.summary.bestRank ? '#' + data.summary.bestRank : '—'}</div></div>
        </div>

        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead>
              <tr><th>Keyword</th><th>Your Rank</th><th>Change</th><th>Current #1 Leader</th><th>Actions</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Rank check failed');
  }
}

/* ── 2. PLAY STORE LISTING OPTIMIZER & DENSITY AUDITOR ──────────────── */
function updateListingCounters() {
  const setCnt = (inputId, counterId, max) => {
    const el = document.getElementById(inputId);
    const cnt = document.getElementById(counterId);
    if (!el || !cnt) return;
    const len = el.value.length;
    cnt.textContent = `${len} / ${max}`;
    cnt.classList.toggle('over', len > max);
  };
  setCnt('listTitle', 'listTitleCounter', 30);
  setCnt('listShort', 'listShortCounter', 80);
  setCnt('listFull', 'listFullCounter', 4000);
}

function loadListingDemo() {
  document.getElementById('listTitle').value = 'Ebook Converter: EPUB to PDF';
  document.getElementById('listShort').value = 'Fast offline EPUB, MOBI, AZW3 & PDF ebook converter. Batch convert with no login.';
  document.getElementById('listFull').value = `Convert any ebook format in seconds with our fast, offline Ebook Converter.\n\n• EPUB to PDF converter with crisp formatting & chapter preservation\n• Convert MOBI, AZW3, FB2, TXT, and RTF to EPUB or PDF\n• 100% local on-device conversion — no cloud upload queue, works offline\n• Batch convert multiple ebooks at once directly to your Downloads folder\n• Clean Material UI with Dark Mode and zero account sign-up\n\nWhether you need an epub to pdf converter for Kindle books or a fast offline ebook converter for study documents, this lightweight tool gets it done in one tap.`;
  document.getElementById('listKeywords').value = 'ebook converter, epub to pdf, mobi, offline, batch convert';
  document.getElementById('listCompKeyword').value = 'ebook converter';
  updateListingCounters();
  runListingAudit();
}

async function runListingAudit() {
  const title = document.getElementById('listTitle')?.value || '';
  const shortDesc = document.getElementById('listShort')?.value || '';
  const fullDesc = document.getElementById('listFull')?.value || '';
  const keywords = document.getElementById('listKeywords')?.value || '';
  const competitorKeyword = document.getElementById('listCompKeyword')?.value.trim() || '';
  const country = document.getElementById('listCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!title.trim() && !shortDesc.trim() && !fullDesc.trim()) {
    renderError(out, 'Enter at least a draft Title, Short Description, or Full Description to audit (or click Demo).');
    return;
  }

  renderLoading(out, competitorKeyword ? `Auditing listing & benchmarking against Top 3 for "${competitorKeyword}"...` : 'Auditing store listing & keyword density...');
  try {
    const data = await fetchJson(`${API}/api/aso/listing-audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, shortDesc, fullDesc, keywords, competitorKeyword, country, lang }),
    });

    const scColor = data.score >= 80 ? 'green' : data.score >= 60 ? 'yellow' : 'red';
    const kwRows = (data.keywordAudit || []).map(k => {
      const badge = k.status === 'optimal' ? 'badge-green'
        : k.status === 'stuffing' ? 'badge-red'
        : k.status === 'low' ? 'badge-yellow' : 'badge-gray';
      return `
        <tr>
          <td style="font-weight:600;color:var(--text)">${escHtml(k.keyword)}</td>
          <td style="font-family:var(--mono)">${k.inTitle ? '✅ ' + k.inTitle : '—'}</td>
          <td style="font-family:var(--mono)">${k.inShort ? '✅ ' + k.inShort : '—'}</td>
          <td style="font-family:var(--mono)">${k.inFull}x</td>
          <td style="font-family:var(--mono);color:${k.densityPct > 4.5 ? 'var(--red)' : 'var(--accent)'}">${k.densityPct}%</td>
          <td><span class="badge ${badge}">${escHtml(k.status)}</span></td>
          <td style="font-size:11.5px;color:var(--text2)">${escHtml(k.advice)}</td>
        </tr>
      `;
    }).join('');

    const bench = data.competitorBenchmark;
    const benchHtml = bench ? `
      <div class="aso-panel">
        <div class="aso-panel-header">
          <div class="aso-panel-title">🏆 Live Competitor Benchmark for "${escHtml(bench.keyword)}"</div>
          <span class="aso-panel-sub">Avg Title: ${bench.avgTitleLen} chars · Avg Desc: ${bench.avgDescLen} chars</span>
        </div>
        ${bench.missingFromDraft?.length ? `
          <div>
            <div class="filter-section-label">High-Frequency Competitor Keywords Missing From Your Draft</div>
            <div class="extracted-chips">
              ${bench.missingFromDraft.map(m => `<span class="kw-chip" onclick="quickAnalyzeKeyword('${escJs(m.term)}', '${escJs(country)}')">${escHtml(m.term)} <span class="kw-density">${m.competitorsUsing}/3 apps</span></span>`).join('')}
            </div>
          </div>
        ` : '<div style="font-size:12px;color:var(--accent)">✓ Great job — your draft covers the main keywords used by Top 3 competitors!</div>'}
      </div>
    ` : '';

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero">
          <div>
            <div class="keyword-title-row">
              <span class="keyword-title">Store Listing ASO Score</span>
              <span class="badge badge-${scColor}" style="font-size:13px;padding:4px 10px">Grade ${escHtml(data.grade)}</span>
            </div>
            <div class="keyword-hero-meta" style="margin-top:6px">
              <div>Title: <span>${data.limits.title.chars}/30</span></div>
              <div>Short Desc: <span>${data.limits.shortDesc.chars}/80</span></div>
              <div>Full Desc: <span>${data.limits.fullDesc.chars}/4000 (${data.limits.fullDesc.words} words)</span></div>
            </div>
          </div>
          <div class="idea-score-pill" style="padding:10px 18px">
            <div class="idea-score-num ${scColor}" style="font-size:30px">${data.score}</div>
            <div class="idea-score-sub">ASO Score</div>
          </div>
        </div>

        <div class="aso-recs-grid">
          ${(data.checks || []).map(c => `
            <div class="aso-rec-card rec-${escHtml(c.type)}">
              <div class="aso-rec-title">${c.type === 'danger' ? '🚨' : (c.type === 'warn' ? '⚠️' : '✅')} ${escHtml(c.label)}</div>
              <div class="aso-rec-detail">${escHtml(c.detail)}</div>
            </div>
          `).join('')}
        </div>

        ${kwRows ? `
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">⌗ Keyword Placement &amp; Density Matrix</div>
              <span class="aso-panel-sub">Ideal density: 1.5% – 3.5%</span>
            </div>
            <div class="competitor-table-wrap">
              <table class="competitor-table">
                <thead><tr><th>Keyword</th><th>Title</th><th>Short</th><th>Full</th><th>Density</th><th>Status</th><th>Advice</th></tr></thead>
                <tbody>${kwRows}</tbody>
              </table>
            </div>
          </div>
        ` : ''}

        ${benchHtml}
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Listing audit failed');
  }
}

/* ── 3. VISUAL STOREFRONT & SCREENSHOT COMPARATOR ───────────────────── */
async function runVisualBoard() {
  const kw = document.getElementById('visualKeyword')?.value.trim();
  const country = document.getElementById('visualCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!kw) {
    renderError(out, 'Enter a niche keyword to load the Top 20 visual screenshot board.');
    return;
  }

  renderLoading(out, `Loading icons & screenshots for Top 20 "${kw}" competitors in ${country.toUpperCase()}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/visual-board?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}&num=20`);
    const apps = data.apps || [];
    if (!apps.length) {
      renderError(out, 'No apps found for this keyword.');
      return;
    }

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero" style="padding:1rem 1.25rem">
          <div>
            <div class="keyword-title-row">
              <span class="keyword-title">🖼️ Visual Creative Board: "${escHtml(data.keyword)}"</span>
              <span class="keyword-country-pill">${data.countryInfo?.flag || '🌐'} ${escHtml(data.countryInfo?.name || country)}</span>
            </div>
            <div class="keyword-hero-meta">
              <div>Apps Shown: <span>${data.summary.total}</span></div>
              <div>Avg Screenshots: <span>${data.summary.avgScreenshots}</span></div>
              <div>Avg Title Length: <span>${data.summary.avgTitleLen} chars</span></div>
            </div>
          </div>
        </div>
        <div class="visual-board-list">
          ${apps.map(a => `
            <div class="visual-row-card">
              <div class="visual-row-head">
                <div class="visual-app-meta" onclick="openDetail('${escJs(a.appId)}')" style="cursor:pointer">
                  <div class="rank-badge">#${a.rank}</div>
                  ${a.icon ? `<img class="app-icon" src="${escHtml(a.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
                  <div>
                    <div style="font-size:14.5px;font-weight:600;color:var(--text)">${escHtml(a.title)} <span style="font-size:10.5px;font-family:var(--mono);color:var(--text3)">(${a.titleLen}/30)</span></div>
                    <div style="font-size:11.5px;color:var(--text3)">${escHtml(a.developer)} · <span style="color:var(--accent);font-family:var(--mono)">${escHtml(a.installsText)}</span> · <span style="color:var(--yellow);font-family:var(--mono)">${a.score}★</span></div>
                  </div>
                </div>
                <button type="button" class="card-mini-btn" onclick="openDetail('${escJs(a.appId)}')">Inspect App ↗</button>
              </div>
              <div class="visual-shots-strip">
                ${a.screenshots.length
                  ? a.screenshots.map(s => `<a href="${escHtml(s)}" target="_blank" rel="noopener"><img class="visual-shot-img" src="${escHtml(s)}" loading="lazy" alt="screenshot"/></a>`).join('')
                  : '<span style="font-size:12px;color:var(--text3)">No screenshots returned</span>'}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Visual board failed');
  }
}

/* ── 4. LOCALIZATION OPPORTUNITY FINDER (12 NATIVE MARKETS) ─────────── */
let lastLocalData = null;

window.exportLocalCsv = function() {
  if (!lastLocalData?.markets?.length) return;
  downloadCsv(
    `localization-${lastLocalData.keyword.replace(/[^a-z0-9]+/gi, '-')}.csv`,
    ['Country', 'Language', 'Priority Score', 'Label', 'Autocomplete Hits', '≤100K Top5', 'Unlocalized English Titles', 'Avg Rating', '#1 App', 'Tip'],
    lastLocalData.markets.map(m => [
      m.countryName, m.langName, m.priorityScore, m.priorityLabel,
      m.suggestCount, m.under100kTop5, m.unlocalizedCount, m.avgRating, m.topApp?.title || '', m.tip,
    ])
  );
};

async function runLocalizationScan() {
  const kw = document.getElementById('localKeyword')?.value.trim();
  const out = document.getElementById('studioResults');
  if (!kw) {
    renderError(out, 'Enter a keyword to scan across 12 native global storefronts.');
    return;
  }

  renderLoading(out, `Scanning "${kw}" across 12 native-language Play Store markets (DE, FR, ES, BR, MX, IT, TR, ID, SA, JP, US, GB)...`);
  try {
    const data = await fetchJson(`${API}/api/aso/localization?q=${encodeURIComponent(kw)}`);
    lastLocalData = data;
    const rows = (data.markets || []).map((m, idx) => `
      <tr onclick="quickAnalyzeKeyword('${escJs(kw)}', '${escJs(m.country)}')" title="Click to run full ASO in ${escHtml(m.countryName)}">
        <td class="comp-rank">#${idx + 1}</td>
        <td><span style="font-size:16px;margin-right:6px">${m.flag}</span><strong>${escHtml(m.countryName)}</strong> <span style="color:var(--text3);font-size:11px">(${escHtml(m.langName)})</span></td>
        <td><span class="badge ${m.badgeClass}">${m.priorityScore} · ${escHtml(m.priorityLabel)}</span></td>
        <td style="font-family:var(--mono)">${m.suggestCount} hits</td>
        <td style="font-family:var(--mono);color:${m.under100kTop5 >= 2 ? 'var(--accent)' : 'var(--text2)'}">${m.under100kTop5}/5</td>
        <td style="font-family:var(--mono);color:${m.unlocalizedCount >= 2 ? 'var(--accent)' : 'var(--text3)'}">${m.lang === 'en' ? '—' : m.unlocalizedCount + '/5 Eng'}</td>
        <td style="font-family:var(--mono);color:var(--yellow)">${m.avgRating || '—'}★</td>
        <td style="font-size:11.5px;color:var(--text2);max-width:260px">${escHtml(m.tip)}</td>
      </tr>
    `).join('');

    out.innerHTML = `
      <div class="compare-table-panel">
        <div class="aso-panel-header">
          <div>
            <div class="aso-panel-title">🌍 Localization Priority Matrix for "${escHtml(data.keyword)}"</div>
            <div style="font-size:12px;color:var(--accent);margin-top:3px">Top Non-English Markets to Translate First: ${(data.topRecommended || []).join(' · ') || '—'}</div>
          </div>
          <button type="button" class="chip" onclick="exportLocalCsv()">⬇ Export CSV</button>
        </div>
        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead><tr><th>#</th><th>Market &amp; Lang</th><th>Priority</th><th>Suggests</th><th>≤100K Top5</th><th>Unlocalized</th><th>Avg ★</th><th>Localization Insight</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Localization scan failed');
  }
}

/* ── 5. COMPETITOR KEYWORD GAP SPY ──────────────────────────────────── */
async function runKeywordGap() {
  const myAppId = document.getElementById('gapMyAppId')?.value.trim();
  const competitorAppIds = document.getElementById('gapCompIds')?.value.trim();
  const country = document.getElementById('gapCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!myAppId || !competitorAppIds) {
    renderError(out, 'Enter both Your App Package ID and 1–3 Competitor Package IDs (comma-separated).');
    return;
  }

  renderLoading(out, `Comparing keyword rankings of ${myAppId} against competitors in ${country.toUpperCase()}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/keyword-gap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ myAppId, competitorAppIds, country, lang }),
    });

    const rows = (data.gaps || []).map(g => {
      const gapBadge = g.gapType === 'high_gap'
        ? `<span class="badge badge-green">🔥 High Gap</span>`
        : g.gapType === 'metadata_gap'
        ? `<span class="badge badge-blue">Metadata Gap</span>`
        : `<span class="badge badge-gray">Watch</span>`;

      const compRanksHtml = (g.compRanks || []).map(cr =>
        `<span class="badge ${cr.rank && cr.rank <= 10 ? 'badge-yellow' : 'badge-gray'}" title="${escHtml(cr.title)}">${cr.rank ? '#' + cr.rank : '>40'}</span>`
      ).join(' ');

      return `
        <tr>
          <td style="font-weight:600;color:var(--text)">${escHtml(g.keyword)}</td>
          <td>${gapBadge}</td>
          <td style="font-family:var(--mono);color:${g.myRank ? 'var(--accent)' : 'var(--red)'};font-weight:600">${g.myRank ? '#' + g.myRank : 'Not in Top 40'}</td>
          <td style="font-family:var(--mono);color:var(--yellow);font-weight:600">${g.bestCompRank ? '#' + g.bestCompRank : '>40'}</td>
          <td>${compRanksHtml}</td>
          <td>${g.inMyDescription ? '<span class="badge badge-gray">In Desc</span>' : '<span class="badge badge-red">Missing</span>'}</td>
          <td><button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(g.keyword)}', '${escJs(country)}')">⌗ ASO</button></td>
        </tr>
      `;
    }).join('');

    out.innerHTML = `
      <div class="compare-table-panel">
        <div class="aso-panel-header">
          <div>
            <div class="aso-panel-title">🕵️ Competitor Keyword Gap: ${escHtml(data.myApp.title)}</div>
            <div style="font-size:12px;color:var(--text2);margin-top:2px">Found <strong style="color:var(--accent)">${data.highGapCount}</strong> high-priority missing keywords competitors rank for.</div>
          </div>
          <span class="aso-panel-sub">vs ${data.competitors.length} competitor${data.competitors.length === 1 ? '' : 's'}</span>
        </div>
        <div class="competitor-table-wrap">
          <table class="competitor-table">
            <thead><tr><th>Missing Keyword</th><th>Priority</th><th>Your Rank</th><th>Best Comp</th><th>All Comps</th><th>In Your Listing?</th><th>Action</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Keyword gap failed');
  }
}

/* ── 6. PRIVACY/PERMISSIONS & CROSS-PLATFORM PLAY vs iOS ────────────── */
async function runPrivacyCompare() {
  const input = document.getElementById('privacyKeyword')?.value.trim();
  const country = document.getElementById('privacyCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!input) {
    renderError(out, 'Enter a niche keyword or comma-separated package IDs to compare Data Safety & Permissions.');
    return;
  }

  const looksLikeIds = /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+(\s*,\s*[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+)*$/.test(input);
  const qs = looksLikeIds
    ? `appIds=${encodeURIComponent(input)}&country=${country}&lang=${lang}`
    : `q=${encodeURIComponent(input)}&country=${country}&lang=${lang}`;

  renderLoading(out, `Fetching Google Play Data Safety & Permissions for "${input}"...`);
  try {
    const data = await fetchJson(`${API}/api/aso/privacy-compare?${qs}`);
    const apps = data.apps || [];

    out.innerHTML = `
      <div class="keyword-report">
        <div class="hint-bar">
          <span class="hint-icon">🛡️</span>
          <span><strong>Privacy Positioning Tip:</strong> ${escHtml(data.positioningTip)}</span>
        </div>
        <div class="privacy-cards-grid">
          ${apps.map(a => {
            const pColor = a.privacyScore >= 75 ? 'green' : a.privacyScore >= 50 ? 'yellow' : 'red';
            return `
              <div class="privacy-card">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                  <div style="display:flex;gap:10px;align-items:center;min-width:0;cursor:pointer" onclick="openDetail('${escJs(a.appId)}')">
                    ${a.icon ? `<img class="comp-icon" src="${escHtml(a.icon)}" alt=""/>` : '<div class="comp-icon">📱</div>'}
                    <div style="min-width:0">
                      <div class="comp-title">${escHtml(a.title)}</div>
                      <div class="comp-dev">${escHtml(a.installsText)} · ${a.score}★</div>
                    </div>
                  </div>
                  <div class="idea-score-pill" style="min-width:54px;padding:4px 8px">
                    <div class="idea-score-num ${pColor}" style="font-size:18px">${a.privacyScore}</div>
                    <div class="idea-score-sub">Privacy</div>
                  </div>
                </div>
                <div class="idea-stats-row" style="grid-template-columns:repeat(3,1fr)">
                  <div class="stat-box"><div class="stat-label">Shared</div><div class="stat-value ${a.sharedCount === 0 ? 'green' : ''}">${a.sharedCount}</div></div>
                  <div class="stat-box"><div class="stat-label">Collected</div><div class="stat-value ${a.collectedCount === 0 ? 'green' : ''}">${a.collectedCount}</div></div>
                  <div class="stat-box"><div class="stat-label">Perms</div><div class="stat-value">${a.permissionsCount}</div></div>
                </div>
                ${a.collectedTypes.length ? `<div style="font-size:11px;color:var(--text2)"><strong style="color:var(--text3)">Collects:</strong> ${escHtml(a.collectedTypes.join(', '))}</div>` : '<div style="font-size:11px;color:var(--accent)">✓ No collected data listed</div>'}
                ${a.samplePermissions.length ? `<div style="font-size:10.5px;color:var(--text3);font-family:var(--mono)">Perms: ${escHtml(a.samplePermissions.slice(0, 4).join(' · '))}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Privacy comparison failed');
  }
}

async function runCrossPlatformCompare() {
  const kw = document.getElementById('privacyKeyword')?.value.trim();
  const country = document.getElementById('privacyCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!kw) {
    renderError(out, 'Enter an app idea / keyword to compare Google Play vs Apple iOS App Store.');
    return;
  }

  renderLoading(out, `Comparing "${kw}" across Google Play & Apple iOS App Store (${country.toUpperCase()})...`);
  try {
    const data = await fetchJson(`${API}/api/aso/cross-platform?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}`);
    const gp = data.playStore;
    const ios = data.appStore;
    const gpColor = scoreColorClass(gp.organicScore);
    const iosColor = scoreColorClass(ios.iosScore);

    out.innerHTML = `
      <div class="keyword-report">
        <div class="hint-bar">
          <span class="hint-icon">📱</span>
          <span><strong>Cross-Platform Verdict (${data.countryInfo?.flag || '🌐'} ${country.toUpperCase()}):</strong> ${escHtml(data.recommendation)}</span>
        </div>

        <div class="dual-platform-grid">
          <!-- Google Play Column -->
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🤖 Google Play Store (Android)</div>
              <span class="badge ${gp.verdict?.badgeClass || 'badge-gray'}">${gp.organicScore}/100 · ${escHtml(gp.verdict?.label || '')}</span>
            </div>
            <div class="idea-stats-row" style="grid-template-columns:repeat(3,1fr)">
              <div class="stat-box"><div class="stat-label">Win Score</div><div class="stat-value ${gpColor === 'green' ? 'green' : ''}">${gp.organicScore}/100</div></div>
              <div class="stat-box"><div class="stat-label">≤100K Top20</div><div class="stat-value green">${gp.under100kCount}/${gp.totalAnalyzed || (gp.topApps || []).length || 20}</div></div>
              <div class="stat-box"><div class="stat-label">Avg Rating</div><div class="stat-value yellow">${gp.avgRating || '—'}★</div></div>
            </div>
            <div class="idea-comp-strip">
              <div class="idea-comp-strip-title">Top ${(gp.topApps || []).length || 20} Google Play Competitors</div>
              ${(gp.topApps || []).map(a => `
                <div class="idea-comp-mini" onclick="openDetail('${escJs(a.appId)}')">
                  <div class="idea-comp-mini-left">
                    <span style="font-family:var(--mono);color:var(--text3);font-size:10px">#${a.rank}</span>
                    ${a.icon ? `<img src="${escHtml(a.icon)}" alt=""/>` : ''}
                    <span class="idea-comp-mini-name">${escHtml(a.title)}</span>
                  </div>
                  <div class="idea-comp-mini-meta">
                    <span>${escHtml(a.installsText || '—')}</span>
                    <span style="color:var(--yellow)">${a.score ? a.score.toFixed(1) + '★' : '—'}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Apple iOS Column -->
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🍎 Apple App Store (iOS)</div>
              <span class="badge ${ios.badgeClass}">${ios.iosScore}/100 · ${escHtml(ios.verdictLabel)}</span>
            </div>
            <div class="idea-stats-row" style="grid-template-columns:repeat(3,1fr)">
              <div class="stat-box"><div class="stat-label">iOS Score</div><div class="stat-value ${iosColor === 'green' ? 'green' : ''}">${ios.iosScore}/100</div></div>
              <div class="stat-box"><div class="stat-label">≤500 Ratings</div><div class="stat-value green">${ios.under500Ratings}/${ios.totalFound}</div></div>
              <div class="stat-box"><div class="stat-label">Avg Rating</div><div class="stat-value yellow">${ios.avgRating || '—'}★</div></div>
            </div>
            <div class="idea-comp-strip">
              <div class="idea-comp-strip-title">Top ${(ios.topApps || []).length || 20} iOS App Store Competitors (Ratings · Price)</div>
              ${(ios.topApps || []).map(a => `
                <a class="idea-comp-mini" href="${escHtml(a.url || '#')}" target="_blank" rel="noopener" style="text-decoration:none">
                  <div class="idea-comp-mini-left">
                    <span style="font-family:var(--mono);color:var(--text3);font-size:10px">#${a.rank}</span>
                    ${a.icon ? `<img src="${escHtml(a.icon)}" alt=""/>` : ''}
                    <span class="idea-comp-mini-name">${escHtml(a.title)}</span>
                  </div>
                  <div class="idea-comp-mini-meta">
                    <span>${fmtNum(a.ratings)} ★s</span>
                    <span style="color:var(--yellow)">${a.score ? a.score.toFixed(1) + '★' : '—'}</span>
                    <span style="color:var(--accent)">${escHtml(a.priceText)}</span>
                  </div>
                </a>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Cross-platform comparison failed');
  }
}

/* ── SAVED WATCHLIST & IDEA SHORTLIST TAB ───────────────────────────── */
window.renderSavedWorkspace = function() {
  const out = document.getElementById('savedResults');
  if (!out) return;
  const store = loadWorkspaceStore();
  updateSavedBadge();

  if (!store.ideas.length && !store.apps.length && !store.rankProjects.length) {
    out.innerHTML = `
      <div class="empty-state" style="height:260px">
        <div class="empty-icon">★</div>
        <p>Your Saved Workspace is empty</p>
        <p class="empty-sub">Click <strong>★ Save</strong> on any App Idea, <strong>★ Watch</strong> in any App Detail, or save an app in the <strong>Rank Tracker</strong> to build your personal ASO workspace.</p>
      </div>`;
    return;
  }

  out.innerHTML = `
    <div class="saved-sections-grid">
      <div class="saved-section-box">
        <div class="aso-panel-header">
          <div class="aso-panel-title">✧ Saved App Ideas Shortlist (${store.ideas.length})</div>
          <span class="aso-panel-sub">Your candidate apps to build</span>
        </div>
        ${store.ideas.length ? store.ideas.map(i => `
          <div class="saved-item-row">
            <div>
              <div style="font-weight:600;color:var(--text)">${escHtml(i.keyword)} <span class="badge badge-green" style="margin-left:6px">${i.organicScore}/100</span></div>
              <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${(i.country || 'us').toUpperCase()} · ${escHtml(i.verdictLabel)} · Est. ${escHtml(i.estDaily || '—')} · Saved ${i.savedAt || ''}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="card-mini-btn" onclick="openIdeaBlueprint('${escJs(i.keyword)}', '${escJs(i.country || 'us')}')">🛠 Blueprint</button>
              <button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(i.keyword)}', '${escJs(i.country || 'us')}')">⌗ ASO</button>
              <button type="button" class="card-mini-btn" onclick="openStudioToolWithKeyword('privacy', '${escJs(i.keyword)}', '${escJs(i.country || 'us')}')">📱 Play vs iOS</button>
              <button type="button" class="card-mini-btn" style="color:var(--red)" onclick="toggleSaveIdea('${escJs(i.keyword)}', '${escJs(i.country || 'us')}')">✕</button>
            </div>
          </div>
        `).join('') : '<div style="font-size:12px;color:var(--text3)">No saved app ideas yet.</div>'}
      </div>

      <div class="saved-section-box">
        <div class="aso-panel-header">
          <div class="aso-panel-title">◎ Watched Apps &amp; Competitors (${store.apps.length})</div>
          <span class="aso-panel-sub">Quick access to inspect or track ranks</span>
        </div>
        ${store.apps.length ? store.apps.map(a => `
          <div class="saved-item-row">
            <div style="display:flex;align-items:center;gap:10px;cursor:pointer" onclick="openDetail('${escJs(a.appId)}')">
              ${a.icon ? `<img class="comp-icon" src="${escHtml(a.icon)}" alt=""/>` : '<div class="comp-icon">📱</div>'}
              <div>
                <div style="font-weight:600;color:var(--text)">${escHtml(a.title)}</div>
                <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${escHtml(a.appId)} · ${escHtml(a.installsText)} · ${escHtml(a.score)}★</div>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="card-mini-btn" onclick="openDetail('${escJs(a.appId)}')">Inspect</button>
              <button type="button" class="card-mini-btn" onclick="trackAppInStudio('${escJs(a.appId)}')">📈 Track Ranks</button>
              <button type="button" class="card-mini-btn" style="color:var(--red)" onclick="toggleWatchApp('${escJs(a.appId)}')">✕</button>
            </div>
          </div>
        `).join('') : '<div style="font-size:12px;color:var(--text3)">No watched apps yet.</div>'}
      </div>

      <div class="saved-section-box">
        <div class="aso-panel-header">
          <div class="aso-panel-title">📈 Saved Rank Tracker Projects (${store.rankProjects.length})</div>
          <span class="aso-panel-sub">Click to re-check ranks &amp; track deltas</span>
        </div>
        ${store.rankProjects.length ? store.rankProjects.map((p, idx) => `
          <div class="saved-item-row">
            <div>
              <div style="font-weight:600;color:var(--text)">${escHtml(p.label || p.appId)} <span class="badge badge-blue">${(p.country || 'us').toUpperCase()}</span></div>
              <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${escHtml(p.appId)} · Keywords: ${escHtml(p.keywords)} · ${p.history?.length || 0} snapshots</div>
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="card-mini-btn" onclick="switchTab('studio');switchStudioTool('ranks');loadSavedRankProject(${idx})">▶ Check Now</button>
              <button type="button" class="card-mini-btn" style="color:var(--red)" onclick="deleteRankProject(${idx})">✕</button>
            </div>
          </div>
        `).join('') : '<div style="font-size:12px;color:var(--text3)">No saved rank tracker projects yet.</div>'}
      </div>
    </div>
  `;
};

window.deleteRankProject = function(idx) {
  const store = loadWorkspaceStore();
  store.rankProjects.splice(idx, 1);
  saveWorkspaceStore(store);
  renderRankProjectsRow();
  renderSavedWorkspace();
};

function exportSavedWorkspaceJson() {
  const store = loadWorkspaceStore();
  const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `play-explorer-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importSavedWorkspaceJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || '{}'));
      saveWorkspaceStore({
        ideas: Array.isArray(parsed.ideas) ? parsed.ideas : [],
        apps: Array.isArray(parsed.apps) ? parsed.apps : [],
        rankProjects: Array.isArray(parsed.rankProjects) ? parsed.rankProjects : [],
      });
      renderRankProjectsRow();
      renderSavedWorkspace();
    } catch {
      alert('Invalid JSON backup file.');
    }
  };
  reader.readAsText(file);
}

/* ── SHAREABLE URL QUERY PARAMS ─────────────────────────────────────── */
function buildShareableUrl() {
  const activeTabEl = document.querySelector('.nav-item.active');
  const tab = activeTabEl?.dataset?.tab || 'ideas';
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('tab', tab);

  if (tab === 'ideas') {
    const q = document.getElementById('ideaSeedInput')?.value.trim();
    const c = document.getElementById('ideaCountry')?.value;
    if (q) url.searchParams.set('q', q);
    if (c) url.searchParams.set('country', c);
  } else if (tab === 'search') {
    const q = document.getElementById('searchQuery')?.value.trim();
    const c = document.getElementById('searchCountry')?.value;
    if (q) url.searchParams.set('q', q);
    if (c) url.searchParams.set('country', c);
  } else if (tab === 'keywords') {
    const q = document.getElementById('keywordInput')?.value.trim();
    const c = document.getElementById('keywordCountry')?.value;
    if (q) url.searchParams.set('q', q);
    if (c) url.searchParams.set('country', c);
  } else if (tab === 'studio') {
    url.searchParams.set('tool', activeStudioTool);
    const q = document.getElementById('visualKeyword')?.value.trim()
      || document.getElementById('localKeyword')?.value.trim()
      || document.getElementById('privacyKeyword')?.value.trim();
    if (q) url.searchParams.set('q', q);
  } else if (tab === 'lookup') {
    const id = document.getElementById('lookupId')?.value.trim();
    if (id) url.searchParams.set('q', id);
  }
  return url.toString();
}

function applyUrlParamsOnLoad() {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  const q = params.get('q');
  const country = params.get('country');
  const tool = params.get('tool');

  if (!tab) return;
  switchTab(tab);

  if (tab === 'keywords' && q) {
    quickAnalyzeKeyword(q, country || undefined);
  } else if (tab === 'search' && q) {
    quickSearchApp(q, country || undefined);
  } else if (tab === 'ideas' && q) {
    if (country && document.getElementById('ideaCountry')) document.getElementById('ideaCountry').value = country;
    document.getElementById('ideaSeedInput').value = q;
    validateSingleIdea(q);
  } else if (tab === 'studio') {
    const t = tool || 'ranks';
    switchStudioTool(t);
    if (q) openStudioToolWithKeyword(t, q, country || undefined);
  } else if (tab === 'lookup' && q) {
    quickLookup(q);
  }
}

/* ── INIT ASO SUITE ─────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  updateSavedBadge();
  renderRankProjectsRow();
  renderSavedWorkspace();

  document.getElementById('rankCheckBtn')?.addEventListener('click', runRankCheck);
  document.getElementById('rankSaveProjectBtn')?.addEventListener('click', saveRankProject);

  ['listTitle', 'listShort', 'listFull'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateListingCounters);
  });
  document.getElementById('listAuditBtn')?.addEventListener('click', runListingAudit);
  document.getElementById('listDemoBtn')?.addEventListener('click', loadListingDemo);

  document.getElementById('visualLoadBtn')?.addEventListener('click', runVisualBoard);
  document.getElementById('localScanBtn')?.addEventListener('click', runLocalizationScan);
  document.getElementById('gapRunBtn')?.addEventListener('click', runKeywordGap);
  document.getElementById('privacyCompareBtn')?.addEventListener('click', runPrivacyCompare);
  document.getElementById('crossPlatformBtn')?.addEventListener('click', runCrossPlatformCompare);

  document.getElementById('savedExportJsonBtn')?.addEventListener('click', exportSavedWorkspaceJson);
  document.getElementById('savedImportJsonInput')?.addEventListener('change', e => {
    importSavedWorkspaceJson(e.target.files?.[0]);
    e.target.value = '';
  });
  document.getElementById('savedClearAllBtn')?.addEventListener('click', () => {
    saveWorkspaceStore({ ideas: [], apps: [], rankProjects: [] });
    renderRankProjectsRow();
    renderSavedWorkspace();
  });

  document.getElementById('copyShareUrlBtn')?.addEventListener('click', async () => {
    const shareUrl = buildShareableUrl();
    const btn = document.getElementById('copyShareUrlBtn');
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (btn) {
        btn.textContent = '✓ Link Copied!';
        setTimeout(() => { btn.textContent = '🔗 Share Link'; }, 1800);
      }
    } catch {
      window.prompt('Copy shareable link:', shareUrl);
    }
  });

  // Enter-key shortcuts inside ASO Studio inputs
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'rankKeywords' || e.target.id === 'rankAppId') runRankCheck();
    if (e.target.id === 'visualKeyword') runVisualBoard();
    if (e.target.id === 'localKeyword') runLocalizationScan();
    if (e.target.id === 'gapCompIds') runKeywordGap();
    if (e.target.id === 'privacyKeyword') runCrossPlatformCompare();
  });

  // Re-render Saved tab whenever user clicks it
  document.querySelector('.nav-item[data-tab="saved"]')?.addEventListener('click', renderSavedWorkspace);

  // Hydrate deep-linked shareable URL if present
  setTimeout(applyUrlParamsOnLoad, 50);
});
