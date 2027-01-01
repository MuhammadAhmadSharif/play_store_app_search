import gplay from 'google-play-scraper';
import { classifyTitleMatch, extractMetadataKeywords, COUNTRY_NAMES } from './aso.js';
import { getAppDetailCached, getSuggestCached, scrapeSearchIdsCached, mapLimit } from './cache.js';

const ideaCache = new Map();
const blueprintCache = new Map();
const IDEA_CACHE_TTL_MS = 20 * 60 * 1000; // 20 mins

/**
 * Curated high-intent utility niche packs designed for indie organic downloads.
 * Intentionally avoids red-ocean mega-wall apps (QR scanners, video downloaders, VPNs, etc.).
 */
export const NICHE_PACKS = {
  daily_fresh: {
    id: 'daily_fresh',
    name: 'Daily/Weekly Fresh Mix',
    icon: '✨',
    description: 'Auto-rotating cross-category discovery blending live Google Play autocomplete + fresh utility picks',
    liveStems: [
      'converter', 'detector', 'meter', 'tracker', 'viewer', 'extractor',
      'resizer', 'calculator', 'logbook', 'scanner ocr', 'splitter', 'timer',
    ],
    keywords: [
      'ebook converter', 'speed camera detector', 'heic to jpg converter', 'decibel sound meter',
      'passport photo maker', 'shift work calendar', 'obd2 car scanner', 'audio converter mp3',
      'exif metadata editor', 'epub to pdf converter', 'lux light meter', 'medication pill reminder',
      'pdf splitter offline', 'pantry expiry tracker', 'barbell plate calculator', 'ssh terminal client',
      'subtitle editor srt', 'warranty receipt tracker', 'blood pressure logbook', 'ir universal remote',
      'morse code trainer', 'sourdough bread calculator', 'wifi signal analyzer', 'djvu reader offline',
    ],
  },
  converters: {
    id: 'converters',
    name: 'File & Format Converters',
    icon: '🔄',
    description: 'Specific format conversion tools with clear search intent and weak legacy leaders',
    liveStems: ['to pdf', 'to jpg', 'to epub', 'to mp3', 'file converter', 'file viewer', 'converter offline'],
    keywords: [
      'ebook converter', 'epub to pdf converter', 'heic to jpg converter', 'webp to png converter',
      'svg converter', 'djvu reader', 'cbr cbz comic reader', 'odt document viewer',
      'csv file viewer', 'xml json viewer', 'rtf to pdf converter', 'image resizer kb',
      'mobi to epub converter', 'azw3 to pdf converter', 'fb2 to epub', 'tiff to pdf converter',
      'avif to jpg converter', 'psd file viewer', 'ai eps file viewer', 'dwg cad viewer offline',
      'eml msg email viewer', 'vcf vcard converter', 'kml gpx converter', 'markdown to pdf',
    ],
  },
  driving: {
    id: 'driving',
    name: 'Driving, GPS & Auto Tools',
    icon: '🚗',
    description: 'Driver utilities, alerts, diagnostics, and offline GPS helpers',
    liveStems: ['speed camera', 'radar detector', 'obd2', 'speedometer', 'dashcam', 'car maintenance', 'gps offline'],
    keywords: [
      'speed camera detector', 'hud speedometer gps', 'obd2 car scanner', 'parking timer reminder',
      'fuel mileage tracker', 'car maintenance log', 'dashcam background recorder', 'gps coordinates converter',
      'altimeter compass offline', 'toll road calculator', 'mileage expense logbook', 'ev charging map',
      'red light camera alert', 'car fault code reader', 'vin number decoder', 'tire pressure log',
      'truck gps height route', 'motorcycle lean angle', 'boat anchor alarm gps', 'offline topo compass',
      'car parking spot finder', 'driver fatigue alert',
    ],
  },
  pdf_office: {
    id: 'pdf_office',
    name: 'PDF & Office Micro-Tools',
    icon: '📄',
    description: 'Single-purpose PDF splitting, compression, signing, OCR, and archive utilities',
    liveStems: ['pdf split', 'pdf compress', 'pdf merge', 'pdf to', 'document viewer', 'zip extractor', 'ocr pdf'],
    keywords: [
      'pdf splitter offline', 'pdf compressor kb', 'pdf page remover', 'pdf signature maker',
      'pdf password remover', 'scan to pdf id card', 'ocr pdf searchable', 'html to pdf converter',
      'excel csv viewer', 'pptx viewer offline', 'zip rar 7z extractor', 'pdf watermark adder',
      'pdf bookmark editor', 'pdf metadata editor', 'pdf page cropper', 'pdf dark mode reader',
      'doc docx viewer offline', 'latex tex editor mobile', 'rtf text editor', 'epub annotator',
    ],
  },
  audio_media: {
    id: 'audio_media',
    name: 'Audio & Media Utilities',
    icon: '🎧',
    description: 'Focused audio converters, editors, subtitle tools, and musician helpers',
    liveStems: ['audio converter', 'mp3', 'flac', 'vocal remover', 'subtitle', 'sound meter', 'pitch changer'],
    keywords: [
      'audio converter mp3', 'flac to mp3 converter', 'audio speed pitch changer', 'vocal remover karaoke',
      'audio noise reducer', 'subtitle editor srt', 'video to gif maker', 'mp3 tag editor',
      'guitar tuner metronome', 'frequency sound generator', 'hearing aid sound amplifier', 'ringtone cutter maker',
      'm4a to mp3 converter', 'wav to mp3 offline', 'ogg to mp3 converter', 'audio trimmer merger',
      'bpm tempo detector', 'piano chord finder', 'voice memo transcriber', 'white noise tinnitus',
      'audio spectrum analyzer', 'podcast chapter editor',
    ],
  },
  sensors_network: {
    id: 'sensors_network',
    name: 'Sensors, Hardware & Network',
    icon: '📡',
    description: 'Phone sensor meters, Bluetooth helpers, NFC, and local network utilities',
    liveStems: ['decibel meter', 'wifi analyzer', 'bluetooth', 'nfc tag', 'light meter', 'metal detector', 'network tool'],
    keywords: [
      'decibel sound meter', 'lux light meter', 'wifi signal analyzer', 'bluetooth battery monitor',
      'exif metadata editor', 'wake on lan tool', 'nfc tag reader writer', 'usb otg file manager',
      'ping traceroute network', 'stud finder sensor', 'emf magnetometer detector', 'bubble spirit level',
      'barometer pressure tracker', 'vibration seismometer', 'protractor angle meter', 'tachometer rpm meter',
      'bluetooth device finder', 'lan ip port scanner', 'cell tower signal map', 'rfid tag reader',
      'accelerometer data logger', 'laser tape measure ar',
    ],
  },
  photo_print: {
    id: 'photo_print',
    name: 'Photo, Print & Scan Micro-Tools',
    icon: '🖼️',
    description: 'Single-purpose image sizing, passport photos, OCR, and printing helpers',
    liveStems: ['passport photo', 'image resizer', 'photo compress', 'exif', 'color picker', 'watermark', 'ocr'],
    keywords: [
      'passport id photo maker', 'image resizer kb mb', 'batch photo compressor', 'color picker hex camera',
      'receipt scanner expense', 'business card scanner', 'handwriting to text ocr', 'photo metadata remover',
      'grid photo splitter', 'watermark adder batch', 'pixel art sprite editor', 'photo dpi converter',
      'visa photo size crop', 'print multiple photos pdf', 'svg icon viewer', 'photo timestamp camera',
      'raw dng photo viewer', 'duplicate photo cleaner', 'pantone color matcher', 'font identifier camera',
    ],
  },
  trackers: {
    id: 'trackers',
    name: 'Niche Trackers & Health Logs',
    icon: '📋',
    description: 'Practical daily trackers for health logs, shifts, bills, pets, and warranties',
    liveStems: ['shift calendar', 'pill reminder', 'blood pressure', 'symptom tracker', 'logbook', 'diary', 'reminder'],
    keywords: [
      'shift work calendar', 'medication pill reminder', 'blood pressure logbook', 'plant watering reminder',
      'subscription bill tracker', 'warranty receipt tracker', 'freelance invoice maker', 'migraine headache diary',
      'pet vet vaccine tracker', 'interval tabata timer', 'blood sugar glucose log', 'water intake reminder',
      'allergy symptom diary', 'eczema skin tracker', 'tinnitus log tracker', 'sleep apnea snore log',
      'sobriety days counter', 'habit streak widget', 'work hours timesheet', 'overtime pay tracker',
    ],
  },
  finance_calc: {
    id: 'finance_calc',
    name: 'Finance, Tax & Trade Calculators',
    icon: '💰',
    description: 'Specialized financial, freelance, construction, and engineering calculators',
    liveStems: ['calculator', 'emi calculator', 'tax calculator', 'invoice maker', 'split bill', 'loan calculator'],
    keywords: [
      'tip split calculator', 'loan emi calculator', 'gst vat tax calculator', 'hourly wage tracker',
      'freelance time billing', 'rent split roommates', 'currency converter offline', 'compound interest calc',
      'mortgage amortization', 'unit price grocery compare', 'fuel cost trip split', 'gold weight karat calc',
      'brick concrete calculator', 'ohms law electrical calc', 'paint area calculator', 'board foot lumber calc',
      'roof pitch stair calc', 'profit margin markup calc', 'salary paycheck tax calc', 'receipt mileage expense',
    ],
  },
  study_learn: {
    id: 'study_learn',
    name: 'Study, Flashcards & Skills',
    icon: '🎓',
    description: 'Focused study timers, flashcards, reference sheets, and skill trainers',
    liveStems: ['flashcard', 'study timer', 'morse code', 'periodic table', 'formula', 'quiz maker', 'typing'],
    keywords: [
      'spaced repetition flashcards', 'pomodoro study timer', 'math formula sheet', 'periodic table quiz',
      'morse code trainer', 'sign language dictionary', 'braille translator', 'ipa phonetic keyboard',
      'speed reading trainer', 'citation bibliography maker', 'chord progression trainer', 'ear training music',
      'typing speed wpm test', 'kanji stroke order', 'exam countdown widget', 'voice flashcard study',
      'mental math speed drill', 'chess endgame trainer', 'vocabulary root words', 'chemistry equation balancer',
    ],
  },
  fitness_sports: {
    id: 'fitness_sports',
    name: 'Sports, Fitness & Outdoor Timers',
    icon: '🏋️',
    description: 'Niche sport scoreboards, round timers, outdoor GPS, and strength calculators',
    liveStems: ['round timer', 'scoreboard', 'golf gps', 'fishing tide', 'pace calculator', 'workout timer'],
    keywords: [
      'emom amrap wod timer', 'boxing round timer', 'chess clock timer', 'golf rangefinder gps',
      'fishing tide solunar', 'hiking trail altimeter', 'cycling cadence meter', 'swim lap counter',
      'archery score tracker', 'pickleball scoreboard', 'tennis match scorekeeper', 'box breathing timer',
      'stretching routine timer', 'jump rope counter', 'barbell plate calculator', 'one rep max calculator',
      'running pace split calc', 'disc golf scorecard', 'badminton score keeper', 'darts scoreboard 501',
    ],
  },
  home_pets: {
    id: 'home_pets',
    name: 'Home, Cooking, Pets & Family',
    icon: '🏠',
    description: 'Pantry inventory, kitchen timers, pet training, baby logs, and home care',
    liveStems: ['pantry', 'expiry tracker', 'pet tracker', 'baby log', 'recipe converter', 'dog whistle', 'plant care'],
    keywords: [
      'pantry expiry tracker', 'fridge inventory list', 'recipe scaler converter', 'sourdough bread calculator',
      'coffee brew ratio timer', 'aquarium water parameter', 'dog whistle trainer', 'cat clicker trainer',
      'pet weight feeding log', 'baby contraction timer', 'breastfeeding pump log', 'chore chart kids',
      'home maintenance schedule', 'moving box inventory', 'laundry care symbols', 'stain removal guide',
      'garden planting calendar', 'meat smoking bbq timer', 'freezer food inventory', 'houseplant light meter',
    ],
  },
  remote_cast: {
    id: 'remote_cast',
    name: 'Remotes, Casting & Smart Home',
    icon: '📺',
    description: 'IR remotes, local file servers, casting utilities, and peripheral tools',
    liveStems: ['ir remote', 'ac remote', 'tv remote', 'dlna cast', 'ftp server', 'bluetooth keyboard'],
    keywords: [
      'ir universal tv remote', 'ac air conditioner remote', 'projector ir remote', 'dlna media server',
      'iptv m3u player', 'bluetooth keyboard mouse', 'ftp wifi file server', 'wake pc remote shutdown',
      'screen mirroring dlna', 'second screen pc display', 'roku wifi remote', 'soundbar ir remote',
      'fan ir remote control', 'android tv touchpad', 'smb lan file explorer', 'local webdav server',
    ],
  },
  dev_sysadmin: {
    id: 'dev_sysadmin',
    name: 'Developer, IT & SysAdmin Tools',
    icon: '💻',
    description: 'SSH clients, REST testers, subnet calculators, BLE scanners, and code utilities',
    liveStems: ['ssh client', 'json viewer', 'ip calculator', 'bluetooth scanner', 'serial monitor', 'regex', 'mqtt'],
    keywords: [
      'ssh terminal client', 'http api rest tester', 'json formatter viewer', 'regex tester mobile',
      'subnet ip cidr calculator', 'port scanner lan', 'dns lookup whois', 'hex binary converter',
      'serial usb monitor', 'ble bluetooth scanner', 'mqtt client iot', 'sqlite database viewer',
      'base64 encoder decoder', 'cron expression tester', 'ssl certificate checker', 'markdown wiki offline',
      'jwt token decoder', 'mac address lookup', 'modbus tcp client', 'snmp monitor tool',
    ],
  },
};

/**
 * Known dead / hyper-saturated / policy-risk niches where indie apps get buried.
 */
const DEAD_NICHE_PATTERNS = [
  { pattern: /\bqr\b.*\b(scan|scanner|reader|code)\b|\bbarcode\s*scanner\b/i, reason: 'Commoditized (built into phone cameras) & dominated by 100M+ install giants' },
  { pattern: /\b(video|youtube|tiktok|insta|instagram|fb|facebook|reel|reels|story)\s*(downloader|download|saver)\b/i, reason: 'Play Store policy risk & saturated with 100M+ download incumbents' },
  { pattern: /\bstatus\s*saver\b|\bwhatsapp\s*status\b/i, reason: 'Hyper-saturated clone niche with extreme competition & policy risk' },
  { pattern: /\b(flashlight|torch\s*light|led\s*torch)\b/i, reason: 'Built into Android OS — virtually zero organic discovery for new apps' },
  { pattern: /\b(free\s*)?vpn(\s*proxy)?\b/i, reason: 'Dominated by multi-million-dollar ad budgets and 100M+ brands' },
  { pattern: /\b(phone\s*cleaner|ram\s*booster|battery\s*saver|junk\s*cleaner|antivirus)\b/i, reason: 'Restricted by Google Play policies & saturated with legacy giants' },
  { pattern: /^(photo\s*editor|video\s*editor|music\s*player|pdf\s*reader|calculator|weather|wallpaper|ringtones?|launcher|gallery|file\s*manager)$/i, reason: 'Broad head term walled off by 50M–1B+ mega-apps' },
];

/**
 * Deterministic complaint categories for zero-API-key competitor review mining.
 */
const PAIN_POINT_PATTERNS = [
  {
    id: 'ads',
    label: 'Aggressive Ads & Popups',
    icon: '📢',
    regex: /\b(too many ads|full of ads|ads every|pop.?up ads|unusable.*ads|constant ads|annoying ads|ad after ad|spam.*ads|commercials|watch an ad)\b/i,
    mvpFix: 'Keep monetization clean: use a single non-intrusive banner or optional rewarded unlock instead of interrupting every action with full-screen ads.',
  },
  {
    id: 'paywall',
    label: 'Expensive Subscription / Forced Paywall',
    icon: '💸',
    regex: /\b(paywall|subscription|too expensive|monthly fee|weekly|money grab|not free|pay to|locked behind|free trial|charges|rip.?off|greedy|scam)\b/i,
    mvpFix: 'Make the core utility genuinely usable for free and offer an affordable one-time Pro unlock (or low annual plan) instead of aggressive weekly subscriptions.',
  },
  {
    id: 'crashes',
    label: 'Crashes, Freezing & Broken Core Flow',
    icon: '💥',
    regex: /\b(crash|crashes|crashing|freeze|freezes|frozen|force close|doesn'?t open|won'?t open|black screen|stuck|buggy|broken|stopped working|error)\b/i,
    mvpFix: 'Prioritize rock-solid stability on modern Android (13–15), graceful error messages, and instant startup without bloated SDKs.',
  },
  {
    id: 'formats',
    label: 'Missing Formats / Conversion Failures',
    icon: '📄',
    regex: /\b(format|doesn'?t convert|failed to convert|conversion failed|not supported|unsupported|corrupt|garbled|formatting|layout|epub|mobi|azw3|pdf|heic|flac|mp3|codec)\b/i,
    mvpFix: 'Support the most requested input/output formats cleanly, preserve formatting/metadata, and allow batch processing.',
  },
  {
    id: 'slow_limits',
    label: 'Slow Processing / File Size or Daily Limits',
    icon: '🐢',
    regex: /\b(too slow|takes forever|very slow|file size|limit|limited|max size|queue|waiting|server error|upload failed|watermark)\b/i,
    mvpFix: 'Process locally on-device whenever possible for instant speed, zero server queues, no ugly watermarks, and generous file limits.',
  },
  {
    id: 'offline',
    label: 'Requires Internet / No Offline Mode',
    icon: '✈️',
    regex: /\b(offline|internet connection|requires internet|no internet|online only|needs wifi|network error|server down)\b/i,
    mvpFix: 'Build an offline-first architecture so the app works reliably without internet, on airplanes, or on rural highways.',
  },
  {
    id: 'accuracy',
    label: 'Outdated Database / Inaccurate Detection',
    icon: '🎯',
    regex: /\b(inaccurate|wrong|outdated|doesn'?t detect|missed|false alarm|not accurate|old data|never updated|doesn'?t alert|no sound|no warning|gps)\b/i,
    mvpFix: 'Focus on accuracy, fresh regularly updated data/calibration, and reliable background/audio alerts that never fail silently.',
  },
  {
    id: 'login',
    label: 'Forced Account / Login Friction',
    icon: '🔐',
    regex: /\b(sign in|sign up|create account|login|log in|register|account required|email required|privacy|collects data|permissions)\b/i,
    mvpFix: 'Zero signup required — let users open the app and solve their problem in under 5 seconds with minimal permissions.',
  },
  {
    id: 'ui_ux',
    label: 'Clunky / Outdated UI & Hard to Use',
    icon: '🎨',
    regex: /\b(confusing|hard to use|complicated|ugly|outdated ui|interface|dark mode|cluttered|can'?t find|unintuitive)\b/i,
    mvpFix: 'Ship a clean Material 3 UI with Dark Mode, 1-tap primary action, and clear visual feedback.',
  },
  {
    id: 'save_export',
    label: 'Cannot Find Saved Files / Export Broken',
    icon: '💾',
    regex: /\b(can'?t save|won'?t save|where.*saved|can'?t find|export|share|download folder|storage permission|sdcard|sd card)\b/i,
    mvpFix: 'Use Android Storage Access Framework cleanly, show an instant "Open / Share / Saved to Downloads" confirmation after every output.',
  },
  {
    id: 'battery',
    label: 'Battery Drain / Background Kill',
    icon: '🔋',
    regex: /\b(battery|drains|overheat|background|stops in background|killed|foreground service|notification)\b/i,
    mvpFix: 'Optimize battery consumption and properly implement Android foreground services with clear notification controls.',
  },
];

function checkDeadNicheTrap(keyword) {
  const clean = String(keyword || '').trim();
  for (const item of DEAD_NICHE_PATTERNS) {
    if (item.pattern.test(clean)) {
      return { isTrap: true, reason: item.reason };
    }
  }
  return { isTrap: false, reason: null };
}

async function getSearchCandidates(term, { lang = 'en', country = 'us', num = 24 } = {}) {
  const scraperResults = await gplay.search({ term, lang, country, num }).catch(() => []);
  if (Array.isArray(scraperResults) && scraperResults.length) {
    return scraperResults.slice(0, num).map(item => ({
      appId: item.appId,
      title: item.title,
      developer: item.developer,
      icon: item.icon,
      score: item.score,
      url: item.url,
    }));
  }

  const ids = await scrapeSearchIdsCached(term, { lang, country, num });
  return ids.map(appId => ({
    appId,
    url: `https://play.google.com/store/apps/details?id=${encodeURIComponent(appId)}`,
  }));
}

function median(sortedNums) {
  if (!sortedNums.length) return 0;
  const mid = Math.floor(sortedNums.length / 2);
  return sortedNums.length % 2 === 0
    ? Math.round((sortedNums[mid - 1] + sortedNums[mid]) / 2)
    : sortedNums[mid];
}

function daysBetween(dateVal, nowMs) {
  if (!dateVal) return null;
  const t = typeof dateVal === 'number' ? dateVal : new Date(dateVal).getTime();
  if (!Number.isFinite(t) || isNaN(t)) return null;
  return Math.max(0, Math.round((nowMs - t) / (1000 * 60 * 60 * 24)));
}

function formatInstallsShort(n) {
  if (!n || n <= 0) return '0';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B+`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M+`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K+`;
  return `${n}+`;
}

function toTitleCase(str) {
  return String(str || '')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => {
      const upper = w.toUpperCase();
      if (['PDF', 'EPUB', 'MOBI', 'JPG', 'PNG', 'HEIC', 'WEBP', 'SVG', 'CSV', 'XML', 'JSON', 'GPS', 'HUD', 'OBD2', 'MP3', 'FLAC', 'GIF', 'SRT', 'OCR', 'NFC', 'USB', 'OTG', 'EMF', 'IR', 'AC', 'TV', 'DLNA', 'IPTV', 'M3U', 'FTP', 'PC', 'AI', 'EV', 'DPI', 'HEX', 'RTF', 'ODT', 'DJVU', 'CBR', 'CBZ'].includes(upper)) {
        return upper;
      }
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Estimates realistic indie daily organic downloads if a new app reaches Rank #3–#8.
 */
function estimateIndieDailyDownloads({ validApps, demandScore, crackabilityScore, isMegaWall, isNoDemand }) {
  if (isMegaWall || crackabilityScore < 18) {
    return {
      min: 0,
      max: 3,
      label: '0 – 3 / day',
      confidence: 'Dead Zone',
      note: 'New apps rarely crack Top 10 behind 10M–100M+ giants',
    };
  }

  if (isNoDemand) {
    return {
      min: 0,
      max: 5,
      label: '0 – 5 / day',
      confidence: 'Very Low Demand',
      note: 'Too few users actively search for this exact niche',
    };
  }

  const now = Date.now();
  // Measure actual install velocity of indie / mid-tier apps already ranking in Top 8
  const indieVelocities = [];
  for (const app of validApps) {
    const installs = app.minInstalls || 0;
    const ageDays = daysBetween(app.released, now);
    if (installs >= 1000 && installs <= 1_000_000 && ageDays && ageDays >= 21) {
      // Actual installs are typically ~1.6x minInstalls floor (e.g., 10K+ averages ~16K)
      const estTotal = installs * 1.6;
      const daily = estTotal / ageDays;
      if (daily >= 2 && daily <= 600) {
        indieVelocities.push(daily);
      }
    }
  }

  let estLow;
  let estHigh;
  let confidence = 'Modeled';

  if (indieVelocities.length >= 2) {
    indieVelocities.sort((a, b) => a - b);
    const medVel = median(indieVelocities);
    estLow = Math.max(5, Math.round(medVel * 0.55));
    estHigh = Math.max(estLow + 10, Math.round(medVel * 1.45));
    confidence = 'Velocity-Backed';
  } else {
    // Fallback calibration from demand × crackability
    const base = (demandScore / 100) * (crackabilityScore / 100) * 65;
    estLow = Math.max(5, Math.round(base * 0.6));
    estHigh = Math.max(estLow + 12, Math.round(base * 1.5));
  }

  // Keep indie estimate realistic (cap runaway outliers)
  estLow = Math.min(estLow, 120);
  estHigh = Math.min(estHigh, 280);

  return {
    min: estLow,
    max: estHigh,
    label: `${estLow} – ${estHigh} / day`,
    confidence,
    note: indieVelocities.length >= 2
      ? `Based on ${indieVelocities.length} indie/mid apps currently ranking in Top 8`
      : 'Estimated for a well-optimized indie app landing Rank #4–#8',
  };
}

/**
 * Classifies verdict badge & human-readable takeaway.
 */
function classifyVerdict(organicScore, { isMegaWall, isNoDemand, isKnownTrap }) {
  if (isMegaWall) {
    return {
      code: 'AVOID',
      label: 'Avoid · Red Ocean',
      badgeClass: 'badge-red',
      summary: 'Walled off by 10M–100M+ mega-apps with no indie foothold in Top 8.',
    };
  }
  if (isNoDemand) {
    return {
      code: 'LOW_DEMAND',
      label: 'Low Demand',
      badgeClass: 'badge-gray',
      summary: 'Very weak search demand — top apps have too few installs to sustain daily traffic.',
    };
  }
  if (organicScore >= 72) {
    return {
      code: 'BUILD',
      label: 'Green Ocean · Build This',
      badgeClass: 'badge-green',
      summary: 'Proven demand + penetrable Top 8 + beatable competitors. Strong 20–50+ organic/day potential!',
    };
  }
  if (organicScore >= 56) {
    return {
      code: 'PROMISING',
      label: 'Promising Niche',
      badgeClass: 'badge-blue',
      summary: 'Good organic potential if you differentiate on quality, speed, or clean monetization.',
    };
  }
  if (organicScore >= 38 && !isKnownTrap) {
    return {
      code: 'RISKY',
      label: 'Competitive · Needs Angle',
      badgeClass: 'badge-yellow',
      summary: 'Moderate competition — target a narrower sub-niche or long-tail variation first.',
    };
  }
  return {
    code: 'AVOID',
    label: 'Avoid · Saturated',
    badgeClass: 'badge-red',
    summary: 'Heavy competition or oversaturated market — unlikely to gain organic traction.',
  };
}

/**
 * Builds concise data-backed reasons why a niche wins or loses.
 */
function buildSignalReasons(metrics) {
  const wins = [];
  const risks = [];
  const totalShown = metrics.totalAnalyzed || 20;

  if (metrics.top5Under100k >= 2) {
    wins.push(`${metrics.top5Under100k} of the Top 5 apps have ≤ 100K installs — a new app can rank page 1 fast.`);
  } else if (metrics.under100kCount >= 2) {
    wins.push(`${metrics.under100kCount} of the Top ${totalShown} apps are small (≤ 100K installs), proving Google Play ranks indie apps here.`);
  } else if (metrics.under500kCount >= 2) {
    wins.push(`${metrics.under500kCount} of the Top ${totalShown} apps are mid-sized (≤ 500K installs) — not locked down by giants.`);
  }

  if (metrics.veryLowRatedCount >= 1) {
    wins.push(`${metrics.veryLowRatedCount} top competitor${metrics.veryLowRatedCount > 1 ? 's have' : ' has'} terrible ratings (< 3.8★) — users are actively unhappy.`);
  } else if (metrics.lowRatedCount >= 2) {
    wins.push(`${metrics.lowRatedCount} of Top ${totalShown} apps are rated below 4.2★ — clear quality gap to beat.`);
  }

  if (metrics.stale180Count >= 2) {
    wins.push(`${metrics.stale180Count} top apps haven't been updated in 6+ months (stale/abandoned competitors).`);
  }

  if (metrics.nonExactTitleCount >= 4) {
    wins.push(`${metrics.nonExactTitleCount} of Top ${totalShown} don't even match the exact keyword in their title (weak ASO supply).`);
  }

  if (metrics.newcomerWinners >= 1) {
    wins.push(`${metrics.newcomerWinners} recently released app${metrics.newcomerWinners > 1 ? 's' : ''} (< 2 yrs) already broke into Top ${totalShown} with real installs.`);
  }

  if (metrics.maxInstallsInTop8 >= 500_000) {
    wins.push(`Top leader has ${formatInstallsShort(metrics.maxInstallsInTop8)} installs — confirms real organic user demand.`);
  }

  // Risks
  if (metrics.isMegaWall) {
    risks.push(`Mega-Giant Wall: ${metrics.top5Over10m} of Top 5 apps have 10M+ installs and ZERO indie apps (≤ 100K) rank in Top 8.`);
  } else if (metrics.top5Over10m >= 3) {
    risks.push(`${metrics.top5Over10m} of Top 5 slots are held by 10M+ install incumbents.`);
  }

  if (metrics.trapInfo.isTrap) {
    risks.push(`Dead-Niche Trap: ${metrics.trapInfo.reason}.`);
  }

  if (metrics.isNoDemand) {
    risks.push(`Weak Demand: highest-ranking app only has ${formatInstallsShort(metrics.maxInstallsInTop8)} installs.`);
  }

  if (metrics.avgRating >= 4.5 && metrics.over10mCount >= 3) {
    risks.push(`Strong Incumbents: top apps average ${metrics.avgRating}★ with millions of installs.`);
  }

  return { wins: wins.slice(0, 4), risks: risks.slice(0, 3) };
}

/**
 * Evaluates a single app idea / keyword using live Google Play Store data (Zero AI API Key).
 */
export async function evaluateIdeaNiche(term, { country = 'us', lang = 'en' } = {}) {
  const cleanKeyword = String(term || '').trim();
  if (!cleanKeyword) throw new Error('Keyword / idea is required');

  const cacheKey = `idea:${cleanKeyword.toLowerCase()}:${country}:${lang}`;
  const cached = ideaCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < IDEA_CACHE_TTL_MS) {
    return cached.data;
  }

  const trapInfo = checkDeadNicheTrap(cleanKeyword);

  // Fetch autocomplete suggestions + Top 20 search results concurrently (shared cache!)
  const [suggestions, candidates] = await Promise.all([
    getSuggestCached(cleanKeyword, { country, lang }),
    getSearchCandidates(cleanKeyword, { country, lang, num: 24 }),
  ]);

  const top20Candidates = (candidates || []).slice(0, 20);
  const detailed = await mapLimit(top20Candidates, 8, async (cand) => {
    const full = await getAppDetailCached(cand.appId, { country, lang });
    if (!full) return null;
    return {
      appId: cand.appId,
      title: full.title || cand.title || 'Unknown',
      developer: full.developer || cand.developer || '—',
      icon: full.icon || cand.icon || null,
      score: full.score != null ? parseFloat(Number(full.score).toFixed(2)) : 0,
      ratings: full.ratings || 0,
      reviews: full.reviews || 0,
      minInstalls: full.minInstalls || 0,
      maxInstalls: full.maxInstalls || 0,
      installs: full.installs || (full.minInstalls ? formatInstallsShort(full.minInstalls) : '—'),
      free: full.free != null ? full.free : true,
      offersIAP: Boolean(full.offersIAP),
      adSupported: Boolean(full.adSupported),
      released: full.released || null,
      updated: full.updated || null,
      genre: full.genre || null,
      summary: full.summary || '',
      description: full.description || '',
      url: full.url || cand.url,
    };
  });

  const validApps = detailed.filter(Boolean);
  const now = Date.now();
  const cleanSuggest = Array.isArray(suggestions)
    ? [...new Set(suggestions.map(s => String(s || '').trim()).filter(Boolean))]
    : [];

  if (!validApps.length) {
    const empty = {
      keyword: cleanKeyword,
      ideaTitle: toTitleCase(cleanKeyword),
      country,
      lang,
      countryInfo: COUNTRY_NAMES[country] || { name: country.toUpperCase(), flag: '🌐' },
      organicScore: 10,
      demandScore: 10,
      crackabilityScore: 10,
      weaknessScore: 10,
      verdict: classifyVerdict(10, { isMegaWall: false, isNoDemand: true, isKnownTrap: trapInfo.isTrap }),
      estimatedDaily: { min: 0, max: 2, label: '0 – 2 / day', confidence: 'No Data', note: 'No ranked apps returned by Play Store' },
      signals: { wins: [], risks: ['No apps found in Play Store search results for this market.'] },
      stats: {
        totalAnalyzed: 0,
        medianInstalls: 0,
        maxInstalls: 0,
        under100kCount: 0,
        under500kCount: 0,
        over10mCount: 0,
        lowRatedCount: 0,
        stale180Count: 0,
        newcomerWinners: 0,
        avgRating: 0,
        exactTitleCount: 0,
        suggestCount: cleanSuggest.length,
      },
      competitors: [],
      relatedKeywords: cleanSuggest.slice(0, 8),
      trapInfo,
    };
    return empty;
  }

  // Compute display SERP statistics across ALL returned apps (up to 20)
  const installsArr = validApps.map(a => a.minInstalls || 0).sort((a, b) => a - b);
  const medianInstalls = median(installsArr);
  const maxInstallsAll = installsArr[installsArr.length - 1] || 0;

  const under100kCount = validApps.filter(a => (a.minInstalls || 0) <= 100_000).length;
  const under500kCount = validApps.filter(a => (a.minInstalls || 0) <= 500_000).length;
  const over10mCount = validApps.filter(a => (a.minInstalls || 0) >= 10_000_000).length;

  const ratedApps = validApps.filter(a => (a.score || 0) > 0);
  const avgRating = ratedApps.length
    ? parseFloat((ratedApps.reduce((s, a) => s + a.score, 0) / ratedApps.length).toFixed(2))
    : 0;

  const lowRatedCount = validApps.filter(a => a.score > 0 && a.score < 4.2).length;
  const veryLowRatedCount = validApps.filter(a => a.score > 0 && a.score < 3.8).length;

  const stale180Count = validApps.filter(a => {
    const d = daysBetween(a.updated, now);
    return d != null && d >= 180;
  }).length;

  const newcomerWinners = validApps.filter(a => {
    const age = daysBetween(a.released, now);
    return age != null && age <= 730 && (a.minInstalls || 0) >= 1000;
  }).length;

  // Calibration safeguard: anchor scoring math on coreApps (Top 8) so apps at #9–#20
  // never distort validated organic/crackability/mega-wall verdicts.
  const coreApps = validApps.slice(0, 8);
  const coreInstallsArr = coreApps.map(a => a.minInstalls || 0).sort((a, b) => a - b);
  const coreMedianInstalls = median(coreInstallsArr);
  const maxInstallsInTop8 = coreInstallsArr[coreInstallsArr.length - 1] || 0;
  const totalInstallsTop8 = coreInstallsArr.reduce((s, n) => s + n, 0);

  const top5 = coreApps.slice(0, 5);
  const coreUnder10kCount = coreApps.filter(a => (a.minInstalls || 0) <= 10_000).length;
  const coreUnder100kCount = coreApps.filter(a => (a.minInstalls || 0) <= 100_000).length;
  const coreUnder500kCount = coreApps.filter(a => (a.minInstalls || 0) <= 500_000).length;
  const coreOver10mCount = coreApps.filter(a => (a.minInstalls || 0) >= 10_000_000).length;
  const coreOver50mCount = coreApps.filter(a => (a.minInstalls || 0) >= 50_000_000).length;
  const top5Under100k = top5.filter(a => (a.minInstalls || 0) <= 100_000).length;
  const top5Over10m = top5.filter(a => (a.minInstalls || 0) >= 10_000_000).length;

  const coreRatedApps = coreApps.filter(a => (a.score || 0) > 0);
  const coreAvgRating = coreRatedApps.length
    ? parseFloat((coreRatedApps.reduce((s, a) => s + a.score, 0) / coreRatedApps.length).toFixed(2))
    : 0;
  const coreLowRatedCount = coreApps.filter(a => a.score > 0 && a.score < 4.2).length;
  const coreVeryLowRatedCount = coreApps.filter(a => a.score > 0 && a.score < 3.8).length;
  const coreStale180Count = coreApps.filter(a => {
    const d = daysBetween(a.updated, now);
    return d != null && d >= 180;
  }).length;
  const coreStale365Count = coreApps.filter(a => {
    const d = daysBetween(a.updated, now);
    return d != null && d >= 365;
  }).length;
  const coreNewcomerWinners = coreApps.filter(a => {
    const age = daysBetween(a.released, now);
    return age != null && age <= 730 && (a.minInstalls || 0) >= 1000;
  }).length;

  let exactTitleCount = 0;
  let broadTitleCount = 0;
  let coreExactTitleCount = 0;
  const competitors = validApps.map((a, idx) => {
    const matchType = classifyTitleMatch(a.title, cleanKeyword);
    if (matchType === 'exact') {
      exactTitleCount++;
      if (idx < 8) coreExactTitleCount++;
    } else if (matchType === 'broad') broadTitleCount++;

    const daysSinceUpdate = daysBetween(a.updated, now);
    const ageDays = daysBetween(a.released, now);
    const estDailyVel = (a.minInstalls && ageDays && ageDays >= 14)
      ? Math.round((a.minInstalls * 1.5) / ageDays)
      : null;

    return {
      rank: idx + 1,
      appId: a.appId,
      title: a.title,
      developer: a.developer,
      icon: a.icon,
      score: a.score,
      ratings: a.ratings,
      reviews: a.reviews,
      minInstalls: a.minInstalls,
      installsText: a.installs,
      free: a.free,
      offersIAP: a.offersIAP,
      adSupported: a.adSupported,
      released: a.released ? new Date(a.released).toISOString().slice(0, 10) : null,
      updated: a.updated ? new Date(a.updated).toISOString().slice(0, 10) : null,
      daysSinceUpdate,
      estDailyVel,
      genre: a.genre,
      matchType,
      summary: a.summary || '',
      description: a.description || '',
      url: a.url,
    };
  });

  const nonExactTitleCount = validApps.length - exactTitleCount;
  const coreNonExactTitleCount = coreApps.length - coreExactTitleCount;

  // ── 1. DEMAND SCORE (0–100) ─────────────────────────────────────────────
  const kwLower = cleanKeyword.toLowerCase();
  const hasExactSuggest = cleanSuggest.some(s => s.toLowerCase().includes(kwLower));
  let demandScore = 15;
  if (cleanSuggest.length >= 5) demandScore += 42;
  else if (cleanSuggest.length >= 3) demandScore += 32;
  else if (cleanSuggest.length >= 1) demandScore += 20;
  if (hasExactSuggest) demandScore += 10;

  if (maxInstallsInTop8 >= 10_000_000) demandScore += 28;
  else if (maxInstallsInTop8 >= 1_000_000) demandScore += 25;
  else if (maxInstallsInTop8 >= 500_000) demandScore += 20;
  else if (maxInstallsInTop8 >= 100_000) demandScore += 15;
  else if (maxInstallsInTop8 >= 50_000) demandScore += 8;
  else if (maxInstallsInTop8 < 10_000) demandScore -= 20;

  if (totalInstallsTop8 >= 500_000) demandScore += 5;
  demandScore = Math.max(5, Math.min(98, Math.round(demandScore)));

  // ── 2. CRACKABILITY / INDIE FOOTHOLD SCORE (0–100) ──────────────────────
  let crackabilityScore = 22;
  crackabilityScore += top5Under100k * 16;
  crackabilityScore += coreUnder100kCount * 9;
  crackabilityScore += coreUnder500kCount * 5;
  crackabilityScore += coreUnder10kCount * 5;
  crackabilityScore += coreNewcomerWinners * 11;
  crackabilityScore -= top5Over10m * 14;
  crackabilityScore -= coreOver50mCount * 8;

  if (coreMedianInstalls >= 10_000_000) crackabilityScore -= 24;
  else if (coreMedianInstalls >= 1_000_000 && coreUnder100kCount === 0) crackabilityScore -= 14;
  else if (coreMedianInstalls >= 10_000 && coreMedianInstalls <= 1_000_000) crackabilityScore += 12;

  crackabilityScore = Math.max(0, Math.min(99, Math.round(crackabilityScore)));

  // ── 3. COMPETITOR WEAKNESS / QUALITY GAP SCORE (0–100) ──────────────────
  let weaknessScore = 16;
  weaknessScore += coreLowRatedCount * 11;
  weaknessScore += coreVeryLowRatedCount * 11;
  weaknessScore += coreStale180Count * 8;
  weaknessScore += coreStale365Count * 6;
  weaknessScore += coreNonExactTitleCount * 6;
  if (coreAvgRating > 0 && coreAvgRating < 4.1) weaknessScore += 12;
  else if (coreAvgRating >= 4.6 && coreExactTitleCount >= 5) weaknessScore -= 12;
  weaknessScore = Math.max(5, Math.min(98, Math.round(weaknessScore)));

  // ── 4. RED-OCEAN / DEAD-ZONE GUARDRAILS ─────────────────────────────────
  const isMegaWall = (top5Over10m >= 4 && coreUnder100kCount === 0) ||
    (coreOver10mCount >= 5 && coreUnder100kCount === 0 && coreUnder500kCount <= 1);
  const isNoDemand = maxInstallsInTop8 < 10_000 && cleanSuggest.length < 2;

  // ── 5. COMPOSITE ORGANIC OPPORTUNITY SCORE (0–100) ──────────────────────
  let organicScore = Math.round(
    demandScore * 0.28 +
    crackabilityScore * 0.44 +
    weaknessScore * 0.28
  );

  // Green Ocean Trifecta bonus (real demand + crackable SERP + weak competitors)
  if (demandScore >= 58 && crackabilityScore >= 55 && weaknessScore >= 45) {
    organicScore += 8;
  }

  if (isMegaWall) {
    organicScore = Math.min(organicScore, 22);
  }
  if (isNoDemand) {
    organicScore = Math.min(organicScore, 28);
  }
  if (trapInfo.isTrap && crackabilityScore < 45) {
    organicScore = Math.max(5, organicScore - 22);
  }

  organicScore = Math.max(5, Math.min(99, organicScore));

  const verdict = classifyVerdict(organicScore, {
    isMegaWall,
    isNoDemand,
    isKnownTrap: trapInfo.isTrap,
  });

  const estimatedDaily = estimateIndieDailyDownloads({
    validApps: coreApps,
    demandScore,
    crackabilityScore,
    isMegaWall,
    isNoDemand,
  });

  const signals = buildSignalReasons({
    totalAnalyzed: validApps.length,
    top5Under100k,
    under100kCount,
    coreUnder100kCount,
    under500kCount,
    over10mCount,
    top5Over10m,
    lowRatedCount,
    veryLowRatedCount,
    stale180Count,
    nonExactTitleCount,
    newcomerWinners,
    maxInstallsInTop8: maxInstallsAll,
    avgRating,
    isMegaWall,
    isNoDemand,
    trapInfo,
  });

  // Extract supporting keywords from Top 3 apps' metadata (fast, zero network calls)
  const metaKwMap = new Map();
  for (const app of validApps.slice(0, 3)) {
    for (const item of extractMetadataKeywords(app).slice(0, 8)) {
      if (item.term.toLowerCase() === kwLower) continue;
      metaKwMap.set(item.term, (metaKwMap.get(item.term) || 0) + item.frequency);
    }
  }
  const metadataTerms = [...metaKwMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => t);

  const relatedKeywords = [...new Set([
    ...cleanSuggest.filter(s => s.toLowerCase() !== kwLower),
    ...metadataTerms,
  ])].slice(0, 10);

  const result = {
    keyword: cleanKeyword,
    ideaTitle: toTitleCase(cleanKeyword),
    country,
    lang,
    countryInfo: COUNTRY_NAMES[country] || { name: country.toUpperCase(), flag: '🌐' },
    organicScore,
    demandScore,
    crackabilityScore,
    weaknessScore,
    verdict,
    estimatedDaily,
    signals,
    stats: {
      totalAnalyzed: validApps.length,
      medianInstalls,
      maxInstalls: maxInstallsAll,
      under100kCount,
      under500kCount,
      over10mCount,
      top5Under100k,
      top5Over10m,
      lowRatedCount,
      veryLowRatedCount,
      stale180Count,
      newcomerWinners,
      avgRating,
      exactTitleCount,
      broadTitleCount,
      nonExactTitleCount,
      suggestCount: cleanSuggest.length,
    },
    competitors,
    relatedKeywords,
    trapInfo,
  };

  ideaCache.set(cacheKey, { cachedAt: Date.now(), data: result });
  return result;
}

/**
 * Generates an actionable Build Blueprint by mining real 1–3★ competitor reviews (Zero AI API Key).
 */
export async function generateIdeaBlueprint(term, { country = 'us', lang = 'en' } = {}) {
  const cleanKeyword = String(term || '').trim();
  if (!cleanKeyword) throw new Error('Keyword / idea is required');

  const cacheKey = `bp:${cleanKeyword.toLowerCase()}:${country}:${lang}`;
  const cached = blueprintCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < IDEA_CACHE_TTL_MS) {
    return cached.data;
  }

  const evaluation = await evaluateIdeaNiche(cleanKeyword, { country, lang });
  const topTargets = (evaluation.competitors || []).slice(0, 3);

  // Fetch recent reviews from top 3 competitors concurrently
  const reviewBatches = await mapLimit(topTargets, 3, async (comp) => {
    try {
      const res = await gplay.reviews({
        appId: comp.appId,
        lang,
        country,
        sort: gplay.sort.NEWEST,
        num: 30,
      });
      const list = res && Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []);
      return list.map(r => ({
        appTitle: comp.title,
        appId: comp.appId,
        score: r.score || 0,
        text: String(r.text || '').trim(),
        date: r.date ? new Date(r.date).toISOString().slice(0, 10) : null,
      }));
    } catch {
      return [];
    }
  });

  const allReviews = reviewBatches.flat().filter(Boolean);
  const negativeReviews = allReviews.filter(r => r.score > 0 && r.score <= 3 && r.text.length >= 18);

  // Classify pain points deterministically
  const painBuckets = PAIN_POINT_PATTERNS.map(p => ({
    id: p.id,
    label: p.label,
    icon: p.icon,
    mvpFix: p.mvpFix,
    count: 0,
    quotes: [],
  }));

  for (const rev of negativeReviews) {
    for (let i = 0; i < PAIN_POINT_PATTERNS.length; i++) {
      if (PAIN_POINT_PATTERNS[i].regex.test(rev.text)) {
        painBuckets[i].count++;
        if (painBuckets[i].quotes.length < 2) {
          const clipped = rev.text.length > 180 ? `${rev.text.slice(0, 177)}...` : rev.text;
          painBuckets[i].quotes.push({
            appTitle: rev.appTitle,
            score: rev.score,
            text: clipped,
            date: rev.date,
          });
        }
      }
    }
  }

  const painPoints = painBuckets
    .filter(b => b.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map(b => ({
      ...b,
      sharePct: negativeReviews.length ? Math.round((b.count / negativeReviews.length) * 100) : 0,
    }));

  // Build MVP Differentiators from mined pain points + SERP signals
  const mvpFeatures = painPoints.slice(0, 4).map(p => ({
    title: `Beat "${p.label}"`,
    detail: p.mvpFix,
    source: `${p.count} competitor complaints (${p.sharePct}%)`,
  }));

  if (evaluation.stats.stale180Count >= 2) {
    mvpFeatures.push({
      title: 'Modern Android 14/15 Polish',
      detail: `${evaluation.stats.stale180Count} top competitors haven't been updated in 6+ months. Ship clean Material 3 UI, fast cold start, and Android 15 edge-to-edge support.`,
      source: 'Stale SERP signal',
    });
  }

  if (evaluation.stats.nonExactTitleCount >= 4) {
    mvpFeatures.push({
      title: 'Exact-Match ASO Advantage',
      detail: `${evaluation.stats.nonExactTitleCount} of Top ${evaluation.stats.totalAnalyzed || 20} apps lack the exact keyword in their title. Leading your Play Store title with "${evaluation.ideaTitle}" gives an immediate ranking lift.`,
      source: 'Title match gap',
    });
  }

  if (!mvpFeatures.length) {
    mvpFeatures.push(
      {
        title: '1-Tap Instant Core Utility',
        detail: 'Eliminate onboarding friction and login walls — let users finish their core task in under 10 seconds.',
        source: 'Indie utility best practice',
      },
      {
        title: 'Offline-First & Lightweight APK',
        detail: 'Keep app size under 25 MB and run core logic locally so it works fast on budget Android phones.',
        source: 'Organic conversion best practice',
      }
    );
  }

  // Monetization recommendation derived from competitors + complaints
  const adHeavyCompetitors = (evaluation.competitors || []).filter(c => c.adSupported).length;
  const iapCompetitors = (evaluation.competitors || []).filter(c => c.offersIAP).length;
  const topPainId = painPoints[0]?.id || '';
  let monetization;
  if (topPainId === 'paywall') {
    monetization = 'Freemium + Low One-Time Pro Unlock ($2.99–$4.99). Competitors are getting 1-star reviews for aggressive subscriptions — a fair one-time unlock will win 4.7★ reviews fast.';
  } else if (topPainId === 'ads' || adHeavyCompetitors >= 5) {
    monetization = 'Light Banner Ad + Rewarded Pro Feature / Remove Ads IAP ($1.99–$3.99). Avoid interstitial popups during core actions — users are fleeing ad-heavy incumbents.';
  } else if (iapCompetitors >= 4) {
    monetization = 'Free Core Tool + Pro Batch/Advanced Pack (One-Time or Affordable Yearly). Market already proves willingness to pay for pro features.';
  } else {
    monetization = 'Free with Non-Intrusive Banner + Optional "Remove Ads / Pro" One-Time IAP ($2.99). Focus on 4.6★+ rating first to lock in Top 5 organic rankings.';
  }

  // ASO Launch Kit (Play Store 30-char Title limit & 80-char Short Description limit)
  const baseTitle = evaluation.ideaTitle;
  const secondaryKw = (evaluation.relatedKeywords || [])
    .find(k => k.length <= 16 && !baseTitle.toLowerCase().includes(k.toLowerCase()));
  const rawTitle = baseTitle.length <= 18 && secondaryKw
    ? `${baseTitle}: ${toTitleCase(secondaryKw)}`
    : `${baseTitle} - Fast & Offline`;
  const recommendedTitle = rawTitle.length <= 30 ? rawTitle : baseTitle.slice(0, 30);

  const kw2 = evaluation.relatedKeywords?.[0] || evaluation.keyword;
  const kw3 = evaluation.relatedKeywords?.[1] || 'offline tool';
  const rawShortDesc = `Fast, simple ${evaluation.keyword} with ${kw2} & ${kw3}. Clean, lightweight, no login.`;
  const recommendedShortDesc = rawShortDesc.length <= 80 ? rawShortDesc : rawShortDesc.slice(0, 77) + '...';

  const blueprint = {
    ...evaluation,
    blueprint: {
      reviewsAnalyzed: allReviews.length,
      negativeReviewsAnalyzed: negativeReviews.length,
      painPoints,
      mvpFeatures: mvpFeatures.slice(0, 5),
      monetization,
      asoKit: {
        recommendedTitle,
        titleChars: recommendedTitle.length,
        recommendedShortDesc,
        shortDescChars: recommendedShortDesc.length,
        primaryKeyword: evaluation.keyword,
        secondaryKeywords: (evaluation.relatedKeywords || []).slice(0, 8),
      },
    },
  };

  blueprintCache.set(cacheKey, { cachedAt: Date.now(), data: blueprint });
  return blueprint;
}

/**
 * Discovers real Play Store search keywords by expanding a user seed via Google Play Autocomplete.
 * Zero AI API Key — uses live Play Store user search behavior!
 */
export async function expandSeedToCandidates(seed, { country = 'us', lang = 'en', limit = 10, skipDeadTraps = true } = {}) {
  const cleanSeed = String(seed || '').trim().toLowerCase();
  if (!cleanSeed) throw new Error('Seed topic is required');

  const probes = [
    cleanSeed,
    `${cleanSeed} `,
    `${cleanSeed} app`,
    `${cleanSeed} tool`,
    `${cleanSeed} for`,
    `${cleanSeed} to`,
    `${cleanSeed} a`,
    `${cleanSeed} c`,
    `${cleanSeed} m`,
    `${cleanSeed} p`,
    `${cleanSeed} s`,
    `${cleanSeed} f`,
  ];

  const suggestBatches = await mapLimit(probes, 6, (probe) =>
    getSuggestCached(probe, { country, lang })
  );

  const seen = new Set();
  const discovered = [];
  const skippedTraps = [];

  // Include the seed itself first (unless it's a 1-word giant and we have richer suggestions)
  const rawPool = [cleanSeed, ...suggestBatches.flat()];

  for (const item of rawPool) {
    const term = String(item || '').trim().toLowerCase();
    if (!term || term.length < 4 || term.length > 40 || seen.has(term)) continue;
    // Skip brand-only or noisy queries with numbers like "2020" or "mod apk"
    if (/\b(mod|apk|crack|hack|free fire|pubg|roblox|minecraft)\b/i.test(term)) continue;
    seen.add(term);

    const trap = checkDeadNicheTrap(term);
    if (skipDeadTraps && trap.isTrap) {
      skippedTraps.push({ keyword: term, reason: trap.reason });
      continue;
    }

    // Prefer 2–4 word utility phrases (sweet spot for organic app ideas)
    const words = term.split(/\s+/).length;
    if (words >= 2 && words <= 4) {
      discovered.unshift(term);
    } else {
      discovered.push(term);
    }
  }

  // Re-dedupe while preserving priority order (2-4 word phrases first)
  const ordered = [...new Set(discovered)].slice(0, Math.min(Math.max(limit, 4), 16));

  return {
    seed: cleanSeed,
    country,
    lang,
    candidates: ordered,
    skippedTraps: skippedTraps.slice(0, 10),
  };
}

/* ── Deterministic Daily / Weekly Rotation & Live Fresh Keyword Engine ── */
const ROTATION_MODIFIERS = [
  'offline', 'free', 'pro', 'maker', 'editor', 'viewer', 'reader', 'scanner',
  'for android', 'app', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'l',
  'm', 'n', 'o', 'p', 'r', 's', 't', 'v', 'w',
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(items, seedStr) {
  const arr = [...items];
  let state = hashString(seedStr) || 1;
  const nextRand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getPeriodMetadata(cadence = 'daily') {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');

  if (cadence === 'weekly') {
    // ISO week number (UTC)
    const tmp = new Date(Date.UTC(y, now.getUTCMonth(), now.getUTCDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
    const weekStr = String(weekNo).padStart(2, '0');
    return {
      cadence: 'weekly',
      periodKey: `${tmp.getUTCFullYear()}-W${weekStr}`,
      periodLabel: `Week ${weekStr}, ${tmp.getUTCFullYear()}`,
    };
  }

  return {
    cadence: 'daily',
    periodKey: `${y}-${m}-${d}`,
    periodLabel: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
  };
}

/**
 * Generates a FRESH batch of unseen app idea keywords for a Niche Pack using:
 * 1) Date/week-seeded live Google Play Autocomplete harvesting (different stems & letters each day/week!)
 * 2) Date/week-seeded rotation from the pack's deep keyword pool
 * 3) Strict exclusion of already-seen keywords (excludeKeywords) & dead red-ocean traps
 */
export async function generateFreshPackKeywords({
  pack = 'daily_fresh',
  cadence = 'daily',
  country = 'us',
  lang = 'en',
  limit = 10,
  excludeKeywords = [],
  skipDeadTraps = true,
  nonce = '',
} = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 4), 16);
  const selectedPack = NICHE_PACKS[pack] || NICHE_PACKS.daily_fresh;
  const period = getPeriodMetadata(cadence === 'weekly' ? 'weekly' : 'daily');
  const seedStr = `${selectedPack.id}:${period.periodKey}:${country}:${nonce || ''}`;

  const excludeSet = new Set(
    (Array.isArray(excludeKeywords) ? excludeKeywords : String(excludeKeywords || '').split(','))
      .map(k => String(k || '').trim().toLowerCase())
      .filter(Boolean)
  );

  // 1. Pick rotating live autocomplete probes for TODAY / THIS WEEK
  const stems = selectedPack.liveStems?.length ? selectedPack.liveStems : ['converter', 'tracker', 'meter', 'viewer'];
  const rotatedStems = seededShuffle(stems, `${seedStr}:stems`).slice(0, 4);
  const rotatedMods = seededShuffle(ROTATION_MODIFIERS, `${seedStr}:mods`).slice(0, 3);

  const probes = [];
  for (let i = 0; i < rotatedStems.length; i++) {
    const stem = rotatedStems[i];
    probes.push(`${stem} `);
    probes.push(`${stem} ${rotatedMods[i % rotatedMods.length]}`);
    probes.push(`${stem} ${rotatedMods[(i + 1) % rotatedMods.length]}`);
  }

  const suggestBatches = await mapLimit(probes.slice(0, 10), 6, (probe) =>
    getSuggestCached(probe, { country, lang })
  );

  const liveDiscovered = [];
  const skippedTraps = [];
  const seenLocal = new Set();

  for (const rawTerm of seededShuffle(suggestBatches.flat(), `${seedStr}:live`)) {
    const term = String(rawTerm || '').trim().toLowerCase();
    if (!term || term.length < 5 || term.length > 40) continue;
    if (seenLocal.has(term) || excludeSet.has(term)) continue;
    if (/\b(mod|apk|crack|hack|free fire|pubg|roblox|minecraft|game|games|wallpaper|ringtone|whatsapp|instagram|tiktok|facebook|youtube)\b/i.test(term)) continue;
    seenLocal.add(term);

    const trap = checkDeadNicheTrap(term);
    if (skipDeadTraps && trap.isTrap) {
      skippedTraps.push({ keyword: term, reason: trap.reason });
      continue;
    }

    const words = term.split(/\s+/).length;
    if (words >= 2 && words <= 4) {
      liveDiscovered.push({ keyword: term, origin: 'live' });
    }
  }

  // 2. Pick unseen rotated keywords from the pack's deep curated pool (or all packs for daily_fresh)
  const poolBase = selectedPack.id === 'daily_fresh'
    ? [...new Set(Object.values(NICHE_PACKS).flatMap(p => p.keywords))]
    : selectedPack.keywords;

  const rotatedPool = seededShuffle(poolBase, `${seedStr}:pool`)
    .map(k => k.trim().toLowerCase())
    .filter(k => !seenLocal.has(k) && !excludeSet.has(k))
    .map(keyword => ({ keyword, origin: 'rotated' }));

  // 3. Blend ~65% brand-new live Google Play autocomplete discoveries + ~35% unseen rotated deep-pool picks
  const targetLive = Math.min(liveDiscovered.length, Math.ceil(safeLimit * 0.65));
  const chosen = [
    ...liveDiscovered.slice(0, targetLive),
    ...rotatedPool.slice(0, safeLimit - targetLive),
  ];

  // Fill any remaining slots with extra live discoveries if pool was exhausted
  if (chosen.length < safeLimit) {
    const used = new Set(chosen.map(c => c.keyword));
    for (const item of [...liveDiscovered.slice(targetLive), ...rotatedPool]) {
      if (chosen.length >= safeLimit) break;
      if (!used.has(item.keyword)) {
        used.add(item.keyword);
        chosen.push(item);
      }
    }
  }

  // Final safety fallback if user excluded literally every single keyword ever
  let poolResetHint = false;
  if (chosen.length < Math.min(4, safeLimit)) {
    poolResetHint = true;
    const used = new Set(chosen.map(c => c.keyword));
    for (const kw of seededShuffle(poolBase, `${seedStr}:fallback`)) {
      if (chosen.length >= safeLimit) break;
      const lower = kw.toLowerCase();
      if (!used.has(lower)) {
        used.add(lower);
        chosen.push({ keyword: lower, origin: 'rotated' });
      }
    }
  }

  return {
    packId: selectedPack.id,
    packName: selectedPack.name,
    packIcon: selectedPack.icon,
    cadence: period.cadence,
    periodKey: period.periodKey,
    periodLabel: period.periodLabel,
    country,
    lang,
    liveCount: chosen.filter(c => c.origin === 'live').length,
    rotatedCount: chosen.filter(c => c.origin === 'rotated').length,
    excludedCount: excludeSet.size,
    poolResetHint,
    skippedTraps: skippedTraps.slice(0, 8),
    items: chosen,
    candidates: chosen.map(c => c.keyword),
  };
}

/**
 * Returns metadata for all 14 curated niche packs + current daily/weekly stamps.
 */
export function listNichePacks() {
  const daily = getPeriodMetadata('daily');
  const weekly = getPeriodMetadata('weekly');
  return Object.values(NICHE_PACKS).map(p => ({
    id: p.id,
    name: p.name,
    icon: p.icon,
    description: p.description,
    count: p.keywords.length,
    liveStemsCount: p.liveStems?.length || 0,
    keywords: p.keywords,
    dailyKey: daily.periodKey,
    dailyLabel: daily.periodLabel,
    weeklyKey: weekly.periodKey,
    weeklyLabel: weekly.periodLabel,
  }));
}

/**
 * Runs a full server-side batch discovery (for API callers) across a fresh pack or custom seed.
 */
export async function discoverIdeas({
  pack = 'daily_fresh',
  cadence = 'daily',
  seed = '',
  country = 'us',
  lang = 'en',
  limit = 10,
  skipDeadTraps = true,
  excludeKeywords = [],
} = {}) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 16);
  let candidates = [];
  let skippedTraps = [];
  let sourceLabel = '';
  let periodMeta = getPeriodMetadata(cadence);

  if (seed && seed.trim()) {
    const expanded = await expandSeedToCandidates(seed, { country, lang, limit: safeLimit, skipDeadTraps });
    candidates = expanded.candidates;
    skippedTraps = expanded.skippedTraps;
    sourceLabel = `Expanded from "${seed.trim()}"`;
  } else {
    const fresh = await generateFreshPackKeywords({
      pack,
      cadence,
      country,
      lang,
      limit: safeLimit,
      excludeKeywords,
      skipDeadTraps,
    });
    candidates = fresh.candidates;
    skippedTraps = fresh.skippedTraps;
    sourceLabel = `${fresh.packName} (${fresh.periodLabel})`;
    periodMeta = { cadence: fresh.cadence, periodKey: fresh.periodKey, periodLabel: fresh.periodLabel };
  }

  const evaluated = await mapLimit(candidates, 3, kw =>
    evaluateIdeaNiche(kw, { country, lang }).catch(() => null)
  );

  const ideas = evaluated
    .filter(Boolean)
    .sort((a, b) => b.organicScore - a.organicScore);

  return {
    source: sourceLabel,
    ...periodMeta,
    country,
    lang,
    total: ideas.length,
    skippedTraps,
    ideas,
  };
}
