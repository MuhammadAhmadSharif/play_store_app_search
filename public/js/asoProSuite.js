/* ═══════════════════════════════════════════════════════════════════════
   Advanced Online ASO Suite (AppTweak / ASOdesk / AppFollow / MobileAction)
   - Keyword Shuffler & Phrase Mixer + iOS 100-char Field Deduplicator
   - Live Mobile SERP Simulator (Android Play Store Mockup)
   - Review Sentiment, Praise/Pain Clusters & Feature Request Miner
   - Metadata Update & Change Timeline Tracker (LocalStorage Snapshots)
   - ASO Visibility Score & Organic Keyword Impact (What-If Top-3 ROI)
   - Similar Apps Semantic Cluster & Indie Gem Harvester
   ═══════════════════════════════════════════════════════════════════════ */

const TIMELINE_STORAGE_KEY = 'pe_aso_timeline_snapshots_v1';

function loadTimelineStore() {
  try {
    const raw = localStorage.getItem(TIMELINE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function saveTimelineStore(store) {
  try { localStorage.setItem(TIMELINE_STORAGE_KEY, JSON.stringify(store)); } catch {}
}

/* ── Cross-Tab Quick Jump Helpers (Called from App Detail Modal) ────── */
window.quickReviewSentiment = function(appId, country) {
  closeModal();
  switchTab('studio');
  switchStudioTool('sentiment');
  const inp = document.getElementById('sentAppId');
  if (inp && appId) inp.value = appId;
  if (country && document.getElementById('sentCountry')) document.getElementById('sentCountry').value = country;
  if (appId) runReviewSentiment();
};

window.quickSimilarCluster = function(appId, country) {
  closeModal();
  switchTab('studio');
  switchStudioTool('similar');
  const inp = document.getElementById('similarAppId');
  if (inp && appId) inp.value = appId;
  if (country && document.getElementById('similarCountry')) document.getElementById('similarCountry').value = country;
  if (appId) runSimilarCluster();
};

window.quickTimelineCapture = function(appId, country) {
  closeModal();
  switchTab('studio');
  switchStudioTool('timeline');
  const inp = document.getElementById('timelineAppId');
  if (inp && appId) inp.value = appId;
  if (country && document.getElementById('timelineCountry')) document.getElementById('timelineCountry').value = country;
  if (appId) runTimelineCapture();
};

/* ── 7. KEYWORD SHUFFLER & PHRASE MIXER ─────────────────────────────── */
let lastShuffleItems = [];

window.sendShuffleToRankTracker = function() {
  const topLive = lastShuffleItems.filter(i => i.suggestHits > 0).slice(0, 12).map(i => i.keyword);
  const pick = topLive.length ? topLive : lastShuffleItems.slice(0, 12).map(i => i.keyword);
  if (!pick.length) return;
  switchStudioTool('ranks');
  const kwEl = document.getElementById('rankKeywords');
  if (kwEl) kwEl.value = pick.join(', ');
};

window.sendShuffleToCompare50 = function() {
  const pick = lastShuffleItems.slice(0, 50).map(i => i.keyword);
  if (!pick.length) return;
  quickCompareKeywords(pick.join('\n'));
};

async function runKeywordShuffler() {
  const roots = document.getElementById('shuffleRoots')?.value || '';
  const actions = document.getElementById('shuffleActions')?.value || '';
  const modifiers = document.getElementById('shuffleMods')?.value || '';
  const validateLive = document.getElementById('shuffleLiveValidate')?.checked !== false;
  const country = document.getElementById('shuffleCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!roots.trim()) {
    renderError(out, 'Enter at least one root keyword in Column 1.');
    return;
  }

  renderLoading(out, validateLive ? `Shuffling combinations & validating live on Google Play (${country.toUpperCase()})...` : 'Shuffling keyword permutations...');
  try {
    const data = await fetchJson(`${API}/api/aso/shuffle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roots, actions, modifiers, validateLive, country, lang, maxValidate: 18 }),
    });
    lastShuffleItems = data.items || [];
    window._copyBuffer['shuffle:all'] = lastShuffleItems.map(i => i.keyword).join('\n');
    window._copyBuffer['shuffle:live'] = lastShuffleItems.filter(i => i.suggestHits > 0).map(i => i.keyword).join(', ');
    window._copyBuffer['shuffle:ios'] = data.iosKeywordField || '';

    const rows = lastShuffleItems.map((item, idx) => `
      <tr>
        <td class="comp-rank">#${idx + 1}</td>
        <td style="font-weight:600;color:var(--text)">${escHtml(item.keyword)}</td>
        <td><span class="badge badge-gray">${escHtml(item.pattern)}</span></td>
        <td>
          ${!item.liveValidated
            ? '<span class="badge badge-gray">Not probed</span>'
            : item.exactHit
            ? `<span class="badge badge-green">✓ LIVE EXACT (${item.suggestHits} hits)</span>`
            : item.suggestHits > 0
            ? `<span class="badge badge-blue">LIVE (${item.suggestHits} hits)</span>`
            : '<span class="badge badge-gray">0 hits</span>'}
        </td>
        <td style="font-size:11px;color:var(--text3)">${escHtml((item.liveSuggestions || []).join(' · ') || '—')}</td>
        <td>
          <div style="display:flex;gap:6px">
            <button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(item.keyword)}', '${escJs(country)}')">⌗ ASO</button>
            <button type="button" class="card-mini-btn" onclick="openIdeaBlueprint('${escJs(item.keyword)}', '${escJs(country)}')">🛠 Plan</button>
          </div>
        </td>
      </tr>
    `).join('');

    out.innerHTML = `
      <div class="keyword-report">
        <div class="idea-summary-strip" style="margin-bottom:0">
          <div class="idea-sum-box"><div class="idea-sum-lbl">Total Permutations</div><div class="idea-sum-val">${data.totalGenerated}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Live Validated</div><div class="idea-sum-val blue">${data.validatedCount}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Confirmed Play Hits</div><div class="idea-sum-val green">${data.liveMatchesCount}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">iOS Keyword Field</div><div class="idea-sum-val">${data.iosKeywordFieldChars}/100</div></div>
        </div>

        <div class="aso-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">🍎 Zero-Duplicate iOS 100-Char Keyword Field</div>
            <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('shuffle:ios', this)">📋 Copy iOS Field</button>
          </div>
          <div style="font-family:var(--mono);font-size:12.5px;color:var(--accent);background:var(--bg);padding:9px 12px;border-radius:7px;border:1px solid var(--border);word-break:break-all">${escHtml(data.iosKeywordField || '—')}</div>
        </div>

        <div class="compare-table-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">🔀 Generated Long-Tail Permutations (${lastShuffleItems.length})</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${data.liveMatchesCount ? `<button type="button" class="copy-inline-btn" onclick="copyFromBuffer('shuffle:live', this)">📋 Copy Live Hits</button>` : ''}
              <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('shuffle:all', this)">📋 Copy All</button>
              <button type="button" class="card-mini-btn" onclick="sendShuffleToCompare50()">⚖️ Compare All (up to 50)</button>
              <button type="button" class="card-mini-btn" onclick="sendShuffleToRankTracker()">📈 Send to Rank Tracker</button>
            </div>
          </div>
          <div class="competitor-table-wrap">
            <table class="competitor-table">
              <thead><tr><th>#</th><th>Keyword Phrase</th><th>Pattern</th><th>Live Play Autocomplete</th><th>Related Live Suggestions</th><th>Actions</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Keyword shuffler failed');
  }
}

/* ── 8. LIVE MOBILE SERP SIMULATOR ──────────────────────────────────── */
async function runMobileSerpSim() {
  const kw = document.getElementById('serpKeyword')?.value.trim();
  const draftTitle = document.getElementById('serpDraftTitle')?.value.trim() || 'Your New App Title';
  const draftDev = document.getElementById('serpDraftDev')?.value.trim() || 'Your Studio Name';
  const insertRank = parseInt(document.getElementById('serpInsertRank')?.value || '2', 10);
  const country = document.getElementById('serpCountry')?.value || 'us';
  const iconColor = document.getElementById('serpIconColor')?.value || '#00e5a0';
  const iconEmoji = document.getElementById('serpIconEmoji')?.value.trim() || '📘';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!kw) {
    renderError(out, 'Enter a search keyword to simulate the live Google Play mobile search page.');
    return;
  }

  renderLoading(out, `Fetching live Play Store mobile SERP for "${kw}" in ${country.toUpperCase()}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/serp-sim?q=${encodeURIComponent(kw)}&country=${country}&lang=${lang}`);
    const list = [...(data.apps || [])];
    const draftApp = {
      isDraft: true,
      title: draftTitle,
      developer: draftDev,
      score: '4.8',
      installsText: 'NEW · 0 ads',
      iconColor,
      iconEmoji,
    };
    const pos = Math.max(0, Math.min(list.length, insertRank - 1));
    list.splice(pos, 0, draftApp);

    const truncatedWarn = draftTitle.length > 26
      ? `⚠️ Your draft title is ${draftTitle.length} chars — mobile Play Store cards often truncate past ~25 chars. Put your main keyword in the first 22 chars!`
      : `✅ Your draft title (${draftTitle.length}/30 chars) fits cleanly without mobile truncation.`;

    const phoneCards = list.map((app, i) => {
      if (app.isDraft) {
        return `
          <div class="phone-result-card is-draft">
            <div class="phone-app-icon" style="background:${escHtml(app.iconColor)};color:#000">${escHtml(app.iconEmoji)}</div>
            <div style="flex:1;min-width:0">
              <div class="phone-app-title">${escHtml(app.title)}</div>
              <div class="phone-app-sub">${escHtml(app.developer)} · <span style="color:var(--accent);font-weight:600">YOUR DRAFT (#${i + 1})</span></div>
              <div class="phone-app-sub">${app.score} ★ · Free · Offline</div>
            </div>
          </div>
        `;
      }
      return `
        <div class="phone-result-card" onclick="openDetail('${escJs(app.appId)}')" style="cursor:pointer">
          ${app.icon ? `<img class="phone-app-icon" src="${escHtml(app.icon)}" alt=""/>` : '<div class="phone-app-icon" style="background:var(--bg3)">📱</div>'}
          <div style="flex:1;min-width:0">
            <div class="phone-app-title">${escHtml(app.title)}</div>
            <div class="phone-app-sub">${escHtml(app.developer)}</div>
            <div class="phone-app-sub">${app.score} ★ · ${escHtml(app.installsText)} · ${app.free ? 'Free' : escHtml(app.priceText || 'Paid')}</div>
            ${i === 0 && app.screenshots?.length ? `<div class="phone-shots-mini">${app.screenshots.map(s => `<img src="${escHtml(s)}" alt=""/>`).join('')}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    out.innerHTML = `
      <div class="serp-sim-layout">
        <div class="phone-frame">
          <div class="phone-notch"></div>
          <div class="phone-search-pill">
            <span>⌕ ${escHtml(data.keyword)}</span>
            <span style="font-size:10px;font-family:var(--mono);color:var(--text3)">${data.countryInfo?.flag || '🌐'} ${country.toUpperCase()} · ${data.apps?.length || 0} live apps</span>
          </div>
          <div class="phone-results-scroll">
            ${phoneCards}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">📱 Mobile CTR &amp; Truncation Check</div>
              <span class="badge ${draftTitle.length <= 26 ? 'badge-green' : 'badge-yellow'}">${draftTitle.length} / 30 chars</span>
            </div>
            <div style="font-size:12.5px;color:var(--text2);line-height:1.55">${truncatedWarn}</div>
            <div style="font-size:12px;color:var(--text2)">
              <strong>Visual Standout Tip:</strong> Compare your icon color (<span style="display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:middle;background:${escHtml(iconColor)}"></span>) directly against the Top 5 live icons on the left. Pick a contrasting hue not dominated by Rank #1–#3 to boost tap-through rate (CTR).
            </div>
          </div>

          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">⌕ Live Play Store Autocomplete Suggestions</div>
              <span class="aso-panel-sub">Shown while typing</span>
            </div>
            <div class="extracted-chips">
              ${(data.autocompletePreview || []).map(s => `<span class="kw-chip" onclick="quickAnalyzeKeyword('${escJs(s)}', '${escJs(country)}')">${escHtml(s)}</span>`).join('') || '<span style="font-size:12px;color:var(--text3)">No suggestions returned.</span>'}
            </div>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Mobile SERP simulation failed');
  }
}

/* ── 9. REVIEW SENTIMENT & FEATURE REQUEST MINER ────────────────────── */
let lastSentimentData = null;
let sentimentFeedFilter = 'all';

window.setSentimentFeedFilter = function(mode) {
  sentimentFeedFilter = mode;
  renderSentimentFeedList();
};

window.exportSentimentCsv = function() {
  if (!lastSentimentData?.reviews?.length) return;
  downloadCsv(
    `reviews-sentiment-${lastSentimentData.appId}.csv`,
    ['Date', 'User', 'Rating', 'Sentiment', 'Feature Request', 'Version', 'Review'],
    lastSentimentData.reviews.map(r => [r.date || '', r.userName, r.score, r.sentiment, r.isFeatureRequest ? 'Yes' : 'No', r.version || '', r.text])
  );
};

function renderSentimentFeedList() {
  const el = document.getElementById('sentReviewFeed');
  if (!el || !lastSentimentData) return;
  let list = lastSentimentData.reviews || [];
  if (sentimentFeedFilter === 'negative') list = list.filter(r => r.score <= 2);
  else if (sentimentFeedFilter === 'requests') list = lastSentimentData.featureRequests || [];
  else if (sentimentFeedFilter === 'positive') list = list.filter(r => r.score >= 4);

  document.querySelectorAll('[data-sent-filter]').forEach(b => {
    b.classList.toggle('active-filter', b.dataset.sentFilter === sentimentFeedFilter);
  });

  if (!list.length) {
    el.innerHTML = `<div style="font-size:12px;color:var(--text3);padding:1rem 0">No reviews match this filter.</div>`;
    return;
  }
  el.innerHTML = list.slice(0, 25).map(r => `
    <div class="review-card">
      <div class="review-header">
        <span class="review-user">${escHtml(r.userName)} ${r.isFeatureRequest ? '<span class="badge badge-blue" style="margin-left:6px">💡 Feature Request</span>' : ''}</span>
        <span class="review-rating">${'★'.repeat(r.score || 0)}${'☆'.repeat(5 - (r.score || 0))}</span>
      </div>
      <div class="review-text">${escHtml(r.text || '—')}</div>
      <div class="review-date">${r.date || '—'}${r.version ? ' · v' + escHtml(r.version) : ''} · ${escHtml(r.sentiment)}</div>
    </div>
  `).join('');
}

async function runReviewSentiment() {
  const appId = document.getElementById('sentAppId')?.value.trim();
  const country = document.getElementById('sentCountry')?.value || 'us';
  const num = document.getElementById('sentNum')?.value || '80';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!appId) {
    renderError(out, 'Enter an App Package ID to analyze review sentiment & feature requests.');
    return;
  }

  renderLoading(out, `Mining & classifying ${num} newest reviews for ${appId}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/review-sentiment/${encodeURIComponent(appId)}?country=${country}&lang=${lang}&num=${num}`);
    lastSentimentData = data;
    sentimentFeedFilter = 'all';

    const total = Math.max(data.totalAnalyzed, 1);
    const histHtml = [5, 4, 3, 2, 1].map(star => {
      const cnt = data.starCounts?.[star] || 0;
      const pct = Math.round((cnt / total) * 100);
      return `
        <div class="star-hist-row">
          <span style="width:28px">${star}★</span>
          <div class="star-hist-track"><div class="star-hist-fill" style="width:${pct}%"></div></div>
          <span style="width:46px;text-align:right;color:var(--text2)">${cnt} (${pct}%)</span>
        </div>
      `;
    }).join('');

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero" style="padding:1rem 1.25rem">
          <div style="display:flex;align-items:center;gap:12px">
            ${data.app?.icon ? `<img class="app-icon" src="${escHtml(data.app.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
            <div>
              <div style="font-size:17px;font-weight:600">${escHtml(data.app?.title || data.appId)}</div>
              <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${data.totalAnalyzed} recent reviews analyzed · Store Rating ${data.app?.score || '—'}★ · ${escHtml(data.app?.installs || '—')}</div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            <button type="button" class="chip" onclick="exportSentimentCsv()">⬇ Export CSV</button>
            <div class="idea-score-pill" style="padding:6px 14px">
              <div class="idea-score-num ${scoreColorClass(data.sentimentScore)}">${data.sentimentScore}%</div>
              <div class="idea-score-sub">Sentiment</div>
            </div>
          </div>
        </div>

        <div class="dual-platform-grid">
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">💬 Sentiment Split</div>
              <span class="aso-panel-sub">Pos ${data.breakdown.positivePct}% · Neu ${data.breakdown.neutralPct}% · Neg ${data.breakdown.negativePct}%</span>
            </div>
            <div class="sentiment-bar">
              <div class="sent-pos" style="width:${data.breakdown.positivePct}%"></div>
              <div class="sent-neu" style="width:${data.breakdown.neutralPct}%"></div>
              <div class="sent-neg" style="width:${data.breakdown.negativePct}%"></div>
            </div>
            <div style="margin-top:8px">${histHtml}</div>
          </div>

          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🏷️ Most Mentioned Review Terms</div>
              <span class="aso-panel-sub">Click to run ASO</span>
            </div>
            <div class="extracted-chips">
              ${(data.topReviewTerms || []).map(k => `<span class="kw-chip" onclick="quickAnalyzeKeyword('${escJs(k.term)}', '${escJs(country)}')">${escHtml(k.term)} <span class="kw-density">${k.frequency}</span></span>`).join('') || '<span style="font-size:12px;color:var(--text3)">No frequent terms</span>'}
            </div>
          </div>
        </div>

        <div class="dual-platform-grid">
          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">💚 What Users Praise (4★–5★)</div>
              <span class="aso-panel-sub">${data.praiseThemes.length} themes</span>
            </div>
            ${data.praiseThemes.length ? data.praiseThemes.map(t => `
              <div class="pain-card">
                <div class="pain-header"><span>${t.icon} ${escHtml(t.label)}</span><span class="badge badge-green">${t.count} mentions</span></div>
                ${(t.quotes || []).map(q => `<div class="pain-quote" style="border-left-color:var(--accent)">"${escHtml(q)}"</div>`).join('')}
              </div>
            `).join('') : '<div style="font-size:12px;color:var(--text3)">No strong praise cluster detected.</div>'}
          </div>

          <div class="aso-panel">
            <div class="aso-panel-header">
              <div class="aso-panel-title">🔥 Top Complaints &amp; Bugs (1★–3★)</div>
              <span class="aso-panel-sub">${data.complaintThemes.length} themes</span>
            </div>
            ${data.complaintThemes.length ? data.complaintThemes.map(t => `
              <div class="pain-card">
                <div class="pain-header"><span>${t.icon} ${escHtml(t.label)}</span><span class="badge badge-red">${t.count} complaints</span></div>
                ${(t.quotes || []).map(q => `<div class="pain-quote">"${escHtml(q)}"</div>`).join('')}
              </div>
            `).join('') : '<div style="font-size:12px;color:var(--text3)">No major complaint cluster detected.</div>'}
          </div>
        </div>

        <div class="aso-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">📝 Filterable Review Feed &amp; Feature Requests (${data.featureRequests.length} requests found)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="chip active-filter" data-sent-filter="all" onclick="setSentimentFeedFilter('all')">All (${data.reviews.length})</button>
              <button type="button" class="chip" data-sent-filter="requests" onclick="setSentimentFeedFilter('requests')">💡 Feature Requests (${data.featureRequests.length})</button>
              <button type="button" class="chip" data-sent-filter="negative" onclick="setSentimentFeedFilter('negative')">🔥 1–2★ Negative</button>
              <button type="button" class="chip" data-sent-filter="positive" onclick="setSentimentFeedFilter('positive')">💚 4–5★ Positive</button>
            </div>
          </div>
          <div id="sentReviewFeed"></div>
        </div>
      </div>
    `;
    renderSentimentFeedList();
  } catch (err) {
    renderError(out, err.message || 'Review sentiment analysis failed');
  }
}

/* ── 10. METADATA UPDATE & CHANGE TIMELINE TRACKER ──────────────────── */
function renderTimelineSavedRow() {
  const row = document.getElementById('timelineSavedRow');
  if (!row) return;
  const store = loadTimelineStore();
  const keys = Object.keys(store);
  if (!keys.length) {
    row.innerHTML = `<span class="preset-label">Track changes on:</span>
      <button type="button" class="chip" onclick="quickTimelineCapture('com.daemon.ebookconverter', 'us')">Ebook Converter</button>
      <button type="button" class="chip" onclick="quickTimelineCapture('com.vialsoft.radarbot_free', 'us')">Radarbot</button>`;
    return;
  }
  row.innerHTML = `<span class="preset-label">Tracked Apps:</span>` + keys.map(k => {
    const snaps = store[k] || [];
    const latest = snaps[0];
    return `<button type="button" class="chip chip-action" onclick="quickTimelineCapture('${escJs(latest?.appId || k)}', '${escJs(latest?.country || 'us')}')">⏱️ ${escHtml((latest?.title || k).slice(0, 22))} (${snaps.length})</button>`;
  }).join('');
}

function computeSnapshotDiffs(curr, prev) {
  if (!prev) return [{ label: 'Initial Baseline Snapshot Captured', type: 'badge-blue' }];
  const diffs = [];
  if (curr.title !== prev.title) diffs.push({ label: `Title changed: "${prev.title}" → "${curr.title}"`, type: 'badge-green' });
  if (curr.summary !== prev.summary) diffs.push({ label: 'Short Description updated', type: 'badge-green' });
  if (curr.descriptionLen !== prev.descriptionLen) diffs.push({ label: `Full Desc length: ${prev.descriptionLen} → ${curr.descriptionLen} chars`, type: 'badge-blue' });
  if (curr.version !== prev.version) diffs.push({ label: `Version: ${prev.version} → ${curr.version}`, type: 'badge-yellow' });
  if (curr.score !== prev.score) diffs.push({ label: `Rating: ${prev.score}★ → ${curr.score}★`, type: curr.score > prev.score ? 'badge-green' : 'badge-red' });
  if (curr.installs !== prev.installs) diffs.push({ label: `Installs: ${prev.installs} → ${curr.installs}`, type: 'badge-green' });
  if (curr.screenshotsCount !== prev.screenshotsCount) diffs.push({ label: `Screenshots: ${prev.screenshotsCount} → ${curr.screenshotsCount}`, type: 'badge-blue' });
  if (!diffs.length) diffs.push({ label: 'No metadata changes detected since previous snapshot', type: 'badge-gray' });
  return diffs;
}

async function runTimelineCapture() {
  const appId = document.getElementById('timelineAppId')?.value.trim();
  const country = document.getElementById('timelineCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!appId) {
    renderError(out, 'Enter an App Package ID to capture a metadata snapshot & view its change timeline.');
    return;
  }

  renderLoading(out, `Capturing live metadata snapshot for ${appId}...`);
  try {
    const snap = await fetchJson(`${API}/api/aso/metadata-snapshot/${encodeURIComponent(appId)}?country=${country}&lang=${lang}`);
    const store = loadTimelineStore();
    const key = `${snap.appId}:${country}`;
    const history = Array.isArray(store[key]) ? store[key] : [];
    const prev = history[0] || null;
    const diffs = computeSnapshotDiffs(snap, prev);

    // Append snapshot (keep up to 20 per app)
    const entry = { ...snap, diffs };
    store[key] = [entry, ...history].slice(0, 20);
    saveTimelineStore(store);
    renderTimelineSavedRow();

    const entriesHtml = store[key].map((item, idx) => `
      <div class="timeline-entry">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <strong style="color:var(--text);font-size:13px">${idx === 0 ? '🟢 Latest Snapshot · ' : ''}${new Date(item.capturedAt).toLocaleString()}</strong>
          <span style="font-family:var(--mono);font-size:11px;color:var(--text3)">v${escHtml(item.version)} · Store Updated: ${item.updated || '—'}</span>
        </div>
        <div style="font-size:12px;color:var(--text2);margin-top:4px">
          <strong>Title:</strong> ${escHtml(item.title)} (${item.title.length}/30) · <strong>Rating:</strong> ${item.score}★ · <strong>Installs:</strong> ${escHtml(item.installs)} · <strong>Shots:</strong> ${item.screenshotsCount}
        </div>
        <div class="diff-pill-row">
          ${(item.diffs || []).map(d => `<span class="badge ${d.type}">${escHtml(d.label)}</span>`).join('')}
        </div>
        ${item.recentChanges ? `<div style="font-size:11.5px;color:var(--text3);margin-top:6px"><strong>What's New:</strong> ${escHtml(item.recentChanges.slice(0, 240))}</div>` : ''}
      </div>
    `).join('');

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero" style="padding:1rem 1.25rem">
          <div style="display:flex;align-items:center;gap:12px">
            ${snap.icon ? `<img class="app-icon" src="${escHtml(snap.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
            <div>
              <div style="font-size:17px;font-weight:600">⏱️ ASO Update Timeline: ${escHtml(snap.title)}</div>
              <div style="font-size:11.5px;color:var(--text3);font-family:var(--mono)">${escHtml(snap.appId)} · ${store[key].length} snapshot${store[key].length === 1 ? '' : 's'} saved locally</div>
            </div>
          </div>
          <button type="button" class="btn-outline" style="flex:0 0 auto" onclick="openDetail('${escJs(snap.appId)}')">Inspect Full App ↗</button>
        </div>
        <div class="timeline-list">${entriesHtml}</div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Metadata snapshot failed');
  }
}

/* ── 11. ASO VISIBILITY SCORE & ORGANIC KEYWORD IMPACT (ROI) ────────── */
async function runVisibilityImpact() {
  const appId = document.getElementById('impactAppId')?.value.trim();
  const keywords = document.getElementById('impactKeywords')?.value.trim();
  const country = document.getElementById('impactCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!appId || !keywords) {
    renderError(out, 'Enter an App Package ID and comma-separated target keywords to calculate Visibility & Top-3 ROI.');
    return;
  }

  renderLoading(out, `Computing ASO Visibility Score & Top-3 Organic Download ROI for ${appId}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/visibility-impact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appId, keywords, country, lang }),
    });

    const rows = (data.keywords || []).map(k => `
      <tr>
        <td style="font-weight:600;color:var(--text)">${escHtml(k.keyword)}</td>
        <td>${k.rank ? `<span class="badge ${k.rank <= 3 ? 'badge-green' : k.rank <= 10 ? 'badge-blue' : 'badge-yellow'}">#${k.rank}</span>` : '<span class="badge badge-gray">&gt;50</span>'}</td>
        <td style="font-family:var(--mono)">${k.volumeScore}/100 <small style="color:var(--text3)">(${escHtml(k.searchesPerMonth)})</small></td>
        <td style="font-family:var(--mono);color:${k.difficultyScore >= 65 ? 'var(--red)' : 'var(--accent)'}">${k.difficultyScore}</td>
        <td style="font-family:var(--mono)">~${fmtNum(k.currentMonthlyInstalls)}/mo</td>
        <td style="font-family:var(--mono);color:var(--accent);font-weight:700">+${fmtNum(k.upsideMonthlyInstalls)}/mo</td>
        <td><button type="button" class="card-mini-btn" onclick="quickAnalyzeKeyword('${escJs(k.keyword)}', '${escJs(country)}')">⌗ ASO</button></td>
      </tr>
    `).join('');

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero" style="padding:1rem 1.25rem">
          <div style="display:flex;align-items:center;gap:12px">
            ${data.app?.icon ? `<img class="app-icon" src="${escHtml(data.app.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
            <div>
              <div style="font-size:17px;font-weight:600">${escHtml(data.app?.title || data.appId)}</div>
              <div style="font-size:12px;color:var(--text2)">Biggest Untapped Keyword: <strong style="color:var(--accent)">"${escHtml(data.summary.topOpportunityKeyword || '—')}"</strong></div>
            </div>
          </div>
          <div class="idea-score-pill" style="padding:8px 16px">
            <div class="idea-score-num ${scoreColorClass(data.visibilityScore)}" style="font-size:28px">${data.visibilityScore}</div>
            <div class="idea-score-sub">Visibility · ${escHtml(data.grade)}</div>
          </div>
        </div>

        <div class="idea-summary-strip" style="margin-bottom:0">
          <div class="idea-sum-box"><div class="idea-sum-lbl">Ranked Top 10</div><div class="idea-sum-val blue">${data.summary.rankedTop10} / ${data.summary.keywordsChecked}</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Est. Current Organic</div><div class="idea-sum-val">~${fmtNum(data.summary.estCurrentMonthly)}/mo</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Est. If Top 3</div><div class="idea-sum-val green">~${fmtNum(data.summary.estPotentialTop3Monthly)}/mo</div></div>
          <div class="idea-sum-box"><div class="idea-sum-lbl">Untapped +Upside</div><div class="idea-sum-val green">+${fmtNum(data.summary.estUpsideMonthly)}/mo</div></div>
        </div>

        <div class="compare-table-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">📊 Keyword-by-Keyword Organic Impact (Sorted by Highest +Upside)</div>
            <span class="aso-panel-sub">CTR-modeled monthly installs</span>
          </div>
          <div class="competitor-table-wrap">
            <table class="competitor-table">
              <thead><tr><th>Keyword</th><th>Current Rank</th><th>Volume</th><th>Diff</th><th>Current Est.</th><th>+Upside If Top 3</th><th>Action</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Visibility impact calculation failed');
  }
}

/* ── 12. SIMILAR APPS SEMANTIC CLUSTER HARVESTER ────────────────────── */
async function runSimilarCluster() {
  const appId = document.getElementById('similarAppId')?.value.trim();
  const country = document.getElementById('similarCountry')?.value || 'us';
  const lang = document.getElementById('globalLang')?.value || 'en';
  const out = document.getElementById('studioResults');

  if (!appId) {
    renderError(out, 'Enter a seed App Package ID to harvest Google Play\'s Similar Apps semantic cluster.');
    return;
  }

  renderLoading(out, `Harvesting Google Play "Similar Apps" cluster & shared semantic keywords for ${appId}...`);
  try {
    const data = await fetchJson(`${API}/api/aso/similar-cluster/${encodeURIComponent(appId)}?country=${country}&lang=${lang}`);
    window._copyBuffer['similar:kws'] = (data.sharedKeywords || []).map(k => k.term).join(', ');

    const rows = (data.apps || []).map(a => `
      <tr onclick="openDetail('${escJs(a.appId)}')" title="Click to inspect app">
        <td>
          <div class="comp-app-cell">
            ${a.icon ? `<img class="comp-icon" src="${escHtml(a.icon)}" alt=""/>` : '<div class="comp-icon">📱</div>'}
            <div class="comp-app-info">
              <div class="comp-title">${escHtml(a.title)}</div>
              <div class="comp-dev">${escHtml(a.developer)} · ${escHtml(a.genre)}</div>
            </div>
          </div>
        </td>
        <td style="font-family:var(--mono);color:${a.minInstalls <= 100000 ? 'var(--accent)' : 'var(--text)'};font-weight:600">
          ${escHtml(a.installsText)}${a.minInstalls <= 100000 ? ' <span class="badge badge-green" style="font-size:9px">Indie Gem</span>' : ''}
        </td>
        <td style="font-family:var(--mono);color:var(--yellow)">${a.score}★</td>
        <td style="font-family:var(--mono);font-size:11px;color:var(--text3)">${a.released || '—'}</td>
        <td style="font-family:var(--mono);font-size:11px;color:var(--text3)">${a.updated || '—'}</td>
      </tr>
    `).join('');

    out.innerHTML = `
      <div class="keyword-report">
        <div class="keyword-hero" style="padding:1rem 1.25rem">
          <div style="display:flex;align-items:center;gap:12px">
            ${data.seedApp?.icon ? `<img class="app-icon" src="${escHtml(data.seedApp.icon)}" alt=""/>` : '<div class="app-icon-fallback">📱</div>'}
            <div>
              <div style="font-size:17px;font-weight:600">🔗 Similar Apps Graph: ${escHtml(data.seedApp?.title || appId)}</div>
              <div style="font-size:12px;color:var(--text2)">Found <strong>${data.totalSimilar}</strong> Play-linked similar apps · <strong style="color:var(--accent)">${data.indieGemsCount} Indie Gems (≤100K installs)</strong></div>
            </div>
          </div>
        </div>

        <div class="aso-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">🏷️ Shared Semantic Keywords Across Similar Apps (${data.sharedKeywords.length})</div>
            <button type="button" class="copy-inline-btn" onclick="copyFromBuffer('similar:kws', this)">📋 Copy Keywords</button>
          </div>
          <div class="extracted-chips">
            ${(data.sharedKeywords || []).map(k => `<span class="kw-chip" onclick="quickAnalyzeKeyword('${escJs(k.term)}', '${escJs(country)}')">${escHtml(k.term)} <span class="kw-density">${k.appsUsing} apps</span></span>`).join('') || '<span style="font-size:12px;color:var(--text3)">No shared keywords extracted.</span>'}
          </div>
        </div>

        <div class="compare-table-panel">
          <div class="aso-panel-header">
            <div class="aso-panel-title">📱 Google Play Similar Apps Carousel (${data.apps.length})</div>
            <span class="aso-panel-sub">Click any app to inspect</span>
          </div>
          <div class="competitor-table-wrap">
            <table class="competitor-table">
              <thead><tr><th>App</th><th>Installs</th><th>Rating</th><th>Released</th><th>Updated</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderError(out, err.message || 'Similar cluster harvest failed');
  }
}

/* ── INIT PRO ASO SUITE ─────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  renderTimelineSavedRow();

  document.getElementById('shuffleRunBtn')?.addEventListener('click', runKeywordShuffler);
  document.getElementById('serpSimBtn')?.addEventListener('click', runMobileSerpSim);
  document.getElementById('sentAnalyzeBtn')?.addEventListener('click', runReviewSentiment);
  document.getElementById('timelineCaptureBtn')?.addEventListener('click', runTimelineCapture);
  document.getElementById('impactRunBtn')?.addEventListener('click', runVisibilityImpact);
  document.getElementById('similarRunBtn')?.addEventListener('click', runSimilarCluster);

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (['shuffleRoots', 'shuffleActions', 'shuffleMods'].includes(e.target.id)) runKeywordShuffler();
    if (['serpKeyword', 'serpDraftTitle', 'serpDraftDev'].includes(e.target.id)) runMobileSerpSim();
    if (e.target.id === 'sentAppId') runReviewSentiment();
    if (e.target.id === 'timelineAppId') runTimelineCapture();
    if (['impactAppId', 'impactKeywords'].includes(e.target.id)) runVisibilityImpact();
    if (e.target.id === 'similarAppId') runSimilarCluster();
  });
});
