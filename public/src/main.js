import { setupClassroom } from './classroom.js';
import { setupTopics } from './topics.js';
import { newsStatus, usableArticles } from './news.js';
// Entry point: the globe, the country panel (M1), World Bank statistics (M2),
// the historical borders time slider (M3), current leaders (M4) and news headlines (M5).
// The deferred renderer and this module download together. Start the map
// requests here, then wait for both scripts before using window.Globe.

import { SITE_NAME, GIBS_WMTS_ROOT, GIBS_LAYER, GIBS_TILE_MATRIX_SET, GIBS_MAX_LEVEL } from './config.js';

const COLORS = {
  ocean: '#0b2545',
  land: 'rgba(123, 171, 155, 0.93)',
  hover: 'rgba(255, 200, 90, 0.95)',
  selected: 'rgba(255, 140, 60, 0.95)',
  side: 'rgba(30, 60, 50, 0.6)',
  stroke: 'rgba(20, 30, 30, 0.8)',
  noData: 'rgba(90, 90, 90, 0.85)',
  unnamed: 'rgba(110, 110, 110, 0.7)',
};
// Satellite style: the NASA image shows through, so fills are faint or empty and the
// outlines carry the borders.
const SAT = {
  land: 'rgba(0, 0, 0, 0)',
  hover: 'rgba(255, 200, 90, 0.45)',
  selected: 'rgba(255, 140, 60, 0.5)',
  side: 'rgba(0, 0, 0, 0)',
  stroke: 'rgba(255, 255, 255, 0.55)',
  noData: 'rgba(90, 90, 90, 0.5)',
  fillAlpha: 0.55,
};
// Phones get the 2048 px image (about 0.3 MB), wider screens the 4096 px one (about 1.1 MB).
// M7: one GIBS tile URL. globe.gl's tile engine asks for (x, y, level) in Web Mercator.
const gibsTile = (x, y, level) => `${GIBS_WMTS_ROOT}/${GIBS_LAYER}/default/default/${GIBS_TILE_MATRIX_SET}/${level}/${y}/${x}.jpg`;
// Loads one tile the way WebGL will (cross-origin), to learn whether GIBS can be used at all.
function probeGibs(timeoutMs = 15000) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => { img.src = ''; resolve(false); }, timeoutMs);
    img.onload = () => { clearTimeout(timer); resolve(true); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.src = gibsTile(0, 0, 0);
  });
}
const textureUrl = () => (Math.min(screen.width, screen.height) <= 600
  ? 'textures/earth-blue-marble-2048.jpg' : 'textures/earth-blue-marble-4096.jpg');
// '#rrggbb' or 'hsla(h, s, l, a)' with a new alpha.
function withAlpha(color, a) {
  if (color.startsWith('#')) {
    const n = parseInt(color.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  return color.replace(/,\s*[\d.]+\)$/, `, ${a})`);
}
// Viridis, 5 classes: readable with the common forms of colour blindness.
const SCALE = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];
const PRESENT = new Date().getFullYear();
const PRECISION = { 1: 'Approximate', 2: 'Moderately precise', 3: 'Set by international law' };

const $ = (id) => document.getElementById(id);
const status = (msg) => { $('status').textContent = msg; $('status').hidden = !msg; };
const fmtInt = new Intl.NumberFormat('en-US');
const fmtShort = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const fmtDate = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
// Wikidata dates are 'YYYY-MM-DD'; "-01-01" usually means only the year is known.
const fmtRel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
// "3 hours ago", "yesterday"; whole units only.
function timeAgo(iso, now = Date.now()) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(s) >= size) return fmtRel.format(Math.round(s / size), unit);
  }
  return 'just now';
}
const sinceText = (d) => (d.endsWith('-01-01') ? `since ${d.slice(0, 4)}` : `since ${fmtDate.format(new Date(`${d}T00:00:00Z`))}`);

// "1337–1453", "c. 1450–1453", "2014–present". Uncertain years get "c.", never a fake precision.
function warYears(w) {
  const y = (n, approx) => (n < 0 ? `${approx ? 'c. ' : ''}${-n} BC` : `${approx ? 'c. ' : ''}${n}`);
  const a = y(w.start, w.approx.includes('start'));
  if (w.ongoing) return `${a}–present`;
  return w.start === w.end && !w.approx.length ? a : `${a}–${y(w.end, w.approx.includes('end'))}`;
}

// Lower case without accents, for search: "Côte d'Ivoire" matches "cote d'ivoire".
const fold = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Is a point (lon, lat) inside a GeoJSON Polygon or MultiPolygon? Even-odd ray casting
// on plain lon/lat, which is fine for a label point well inside a country.
function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointInFeature(f, lon, lat) {
  const g = f.geometry;
  if (!g) return false;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some((rings) => rings.reduce((acc, ring) => (inRing(ring, lon, lat) ? !acc : acc), false));
}

function applySiteName() {
  document.title = `${SITE_NAME} · Interactive world globe`;
  $('about-title').textContent = `About ${SITE_NAME}`;
  for (const node of document.querySelectorAll('.site-name')) node.textContent = SITE_NAME;
}

function globeCanvas() {
  try {
    const c = document.createElement('canvas');
    // Keep the context we probe, with the same attributes as globe.gl.
    return c.getContext('webgl2', { alpha: true, antialias: true }) ? c : null;
  } catch {
    return null;
  }
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}
const getOptionalJSON = (url) => getJSON(url).catch(() => null);

// Fills a <dl> with label/value rows using textContent only (never innerHTML),
// so data can't inject markup. A value can be a { text, href } link.
function fillRows(dl, rows) {
  dl.replaceChildren();
  for (const [label, value] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    if (value && typeof value === 'object') {
      const a = document.createElement('a');
      a.href = value.href;
      a.textContent = value.text;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      dd.append(a);
    } else {
      dd.textContent = value || 'None';
    }
    dl.append(dt, dd);
  }
}

// Same string, same colour: polities ruled by one power share its colour.
function colorFor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `hsla(${h % 360}, 45%, 52%, 0.9)`;
}

// Quintile breaks from the real values, so every class has about as many countries.
function quintiles(values) {
  const v = [...values].sort((a, b) => a - b);
  return [1, 2, 3, 4].map((i) => v[Math.floor((i * v.length) / 5)]);
}
const classOf = (value, breaks) => breaks.filter((b) => value >= b).length;

// Leaders section of the panel (M4). One row per office; several holders are all listed.
function renderLeaders(entry) {
  const list = $('panel-leaders-list');
  list.replaceChildren();
  for (const [role, label, office] of [['hos', 'Head of state', entry?.hosOffice], ['hog', 'Head of government', entry?.hogOffice]]) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    list.append(dt);
    const holders = entry?.[role] ?? [];
    if (!holders.length) {
      const dd = document.createElement('dd');
      dd.className = 'muted';
      dd.textContent = 'Not listed in Wikidata';
      list.append(dd);
    }
    for (const h of holders) {
      const dd = document.createElement('dd');
      const a = document.createElement('a');
      a.href = h.wiki || `https://www.wikidata.org/wiki/${encodeURIComponent(h.qid)}`;
      a.textContent = h.name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      const meta = document.createElement('span');
      meta.className = 'muted small';
      // Office titles only next to people: Switzerland's head of state is a council, and
      // a person's title ("President of the Confederation") would mislabel it.
      const title = h.human && office ? office[0].toUpperCase() + office.slice(1) : '';
      meta.textContent = [title, h.start && sinceText(h.start)].filter(Boolean).join(' · ');
      dd.append(a);
      if (meta.textContent) dd.append(document.createElement('br'), meta);
      list.append(dd);
    }
  }
}

// News section of the panel (M5). Headlines are collected at build time from GDELT
// (scripts/fetch-news.mjs), one file per country, fetched only when a panel opens and
// kept in memory, so reopening a country sends no request.
const newsCache = new Map(); // key -> Promise of the file (or null when there is none)
let newsIndex; // Promise of data/news/index.json
let newsTicket = 0;

function newsState(text, cls = '') {
  const st = $('panel-news-state');
  st.textContent = text;
  st.className = `small ${cls}`;
  st.hidden = !text;
}

// A failed attempt changes freshness, not the last confirmed 24-hour result.
function emptyNews(warning) {
  const result = 'No recent articles in the 24 hours before the last successful check.';
  newsState(warning ? warning + ' ' + result : result, warning ? 'warn' : '');
}

async function renderNews(key, name) {
  const ticket = ++newsTicket;
  const list = $('panel-news-list');
  list.replaceChildren();
  $('panel-news-meta').textContent = '';
  $('panel-news').hidden = false;
  newsState('Loading headlines…');
  newsIndex ??= getJSON('data/news/index.json').catch(() => null);
  const index = await newsIndex;
  if (ticket !== newsTicket) return;
  // No news index at all (the refresh Action hasn't produced data yet, or can't be reached):
  // hide the whole block instead of showing an error on every country.
  if (!index) { $('panel-news').hidden = true; return; }
  if (index.noCode?.[key]) return newsState(`No headlines: ${index.noCode[key]}, so its outlets can't be told apart from its neighbours'.`);
  // The index lists every country that has a file. Asking for one that isn't listed only earns a 404.
  const outlet = 'From outlets based in ' + name;
  $('panel-news-meta').textContent = outlet;
  if (index.emptyAt?.[key]) {
    const { when, warning } = newsStatus(index, key, { checkedAt: index.emptyAt[key] });
    $('panel-news-meta').textContent = outlet + ' · ' + when;
    return emptyNews(warning);
  }
  if (index.counts && !(key in index.counts)) return newsState(newsStatus(index, key).warning);
  if (!newsCache.has(key)) {
    newsCache.set(key, fetch(`data/news/${encodeURIComponent(key)}.json`).then((r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
  }
  let file;
  try {
    file = await newsCache.get(key);
  } catch {
    newsCache.delete(key); // try again next time
    if (ticket === newsTicket) newsState('Headlines are unavailable right now. Try again later.', 'warn');
    return;
  }
  if (ticket !== newsTicket) return;
  const { when, warning } = newsStatus(index, key, file);
  if (!file) return newsState(warning);
  if (file.key !== key || !Array.isArray(file.articles)) return newsState('Headlines unavailable. Try again later.');
  $('panel-news-meta').textContent = outlet + ' · ' + when;
  if (!file.articles.length) return emptyNews(warning);
  const articles = usableArticles(file.articles);
  if (!articles.length) {
    return newsState([warning, 'This saved snapshot has no usable HTTPS headlines.'].filter(Boolean).join(' '), 'warn');
  }
  for (const a of articles) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = a.url;
    link.textContent = a.title; // textContent, never innerHTML: titles are untrusted
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const meta = document.createElement('span');
    meta.className = 'muted small';
    meta.textContent = [a.domain, timeAgo(a.seen), a.lang].filter(Boolean).join(' · ');
    li.append(link, document.createElement('br'), meta);
    list.append(li);
  }
  newsState(warning, 'warn');
}

async function start() {
  applySiteName();
  $('about-link').inert = false;
  $('about-link').addEventListener('click', (e) => {
    e.preventDefault();
    $('about').showModal();
  });
  function showFallback(reason) {
    if (reason) {
      $('fallback-reason').textContent = reason;
      $('webgl-tip').hidden = true;
    }
    for (const id of ['controls', 'layers', 'zoom', 'globe']) $(id).hidden = true;
    document.querySelector('header').hidden = true;
    status('');
    $('fallback').hidden = false;
  }
  if (!window.WebGL2RenderingContext) return showFallback();

  const narrow = () => window.innerWidth <= 600;
  const compact = matchMedia('(max-width: 600px), (max-height: 500px)');
  $('layers').open = !compact.matches;
  compact.addEventListener('change', () => { $('layers').open = !compact.matches; });
  const [geo, index, wb, history, leaders, warsData] = await Promise.all([
    getJSON('data/countries-50m.json'),
    getJSON('data/country-index.json'),
    getOptionalJSON('data/countries.json'), // created by the World Bank refresh Action
    getOptionalJSON('data/history-index.json'),
    getOptionalJSON('data/leaders.json'), // created by the leaders refresh Action
    getOptionalJSON('data/wars.json'), // built from data-src/wars.csv (M3b)
    // DOMContentLoaded waits for the deferred renderer, even on a cold cache.
    new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true })),
  ]);
  if (typeof window.Globe !== 'function') return showFallback('The map renderer did not load. Try reloading the page.');
  const canvas = globeCanvas();
  if (!canvas) return showFallback();
  const countries = index.countries;
  const presentFeatures = geo.features;
  const years = history?.years ?? [];
  const snapshotCache = new Map(); // year -> features, filled lazily

  let mode = 'present'; // or a snapshot year (number)
  let colorBy = 'none';
  let view = 'flat'; // 'satellite' (one NASA image) or 'gibs' (NASA GIBS tiles, M7)
  let viewTicket = 0;
  let breaks = null;
  let hovered = null;
  let selected = null;
  let openWar = null; // the war whose panel is open (M3b)
  let legendReady = false; // renderLegend() needs the wars list, set up further down
  let focusedKey = null; // present-day country in the address bar (M6 deep links)

  const statsFor = (f) => wb?.countries?.[countries[f.properties.key]?.iso3] ?? null;
  const flatColor = (f) => {
    if (mode !== 'present') {
      const p = f.properties;
      const owner = p.SUBJECTO || p.NAME;
      return owner ? colorFor(owner) : COLORS.unnamed;
    }
    if (colorBy === 'none' || !breaks) return COLORS.land;
    const v = statsFor(f)?.[colorBy]?.value;
    return v === undefined ? COLORS.noData : SCALE[classOf(v, breaks)];
  };
  const baseColor = (f) => {
    const c = flatColor(f);
    if (view === 'flat') return c;
    if (c === COLORS.land) return SAT.land;
    if (c === COLORS.noData) return SAT.noData;
    return withAlpha(c, SAT.fillAlpha);
  };
  const pal = () => (view === 'flat' ? COLORS : SAT);
  const capColor = (f) => (f === selected ? pal().selected : f === hovered ? pal().hover : baseColor(f));
  const altitude = (f) => (f === selected || f === hovered ? 0.012 : 0.006);
  // Approximate historical borders get a fainter edge than borders set by treaty.
  const strokeColor = (f) => {
    if (mode === 'present') return pal().stroke;
    const p = f.properties.BORDERPRECISION;
    return p === 3 ? 'rgba(10, 15, 15, 0.9)' : p === 2 ? 'rgba(10, 15, 15, 0.55)' : 'rgba(10, 15, 15, 0.25)';
  };
  const refresh = () => globe.polygonCapColor(capColor).polygonAltitude(altitude).polygonStrokeColor(strokeColor)
    .polygonSideColor(() => pal().side);

  const historyName = (p) => p.NAME || 'Unnamed / unknown polity';
  const labelFor = (f) => {
    if (mode === 'present') return countries[f.properties.key]?.name || f.properties.name;
    const p = f.properties;
    return p.SUBJECTO && p.SUBJECTO !== p.NAME ? `${historyName(p)} · under ${p.SUBJECTO}` : historyName(p);
  };

  // ---- Hover card: name plus the key facts, next to the pointer --------------------------
  // Built with textContent only. Touch screens have no hover, so a tap opens the panel instead.
  const holderNames = (list) => (list?.length ? list.map((h) => h.name).join(', ') : 'Not listed');
  function hoverRows(f) {
    if (mode !== 'present') {
      const p = f.properties;
      return [
        ['Controlled by', p.SUBJECTO || 'Unknown'],
        ['Border precision', PRECISION[p.BORDERPRECISION] || 'Unknown'],
        ['Map year', String(mode)],
      ];
    }
    const s = statsFor(f);
    const rows = [];
    if (wb) {
      rows.push(['Population', s?.pop ? `${fmtInt.format(s.pop.value)} (${s.pop.year})` : 'No data']);
      rows.push(['Birth rate', s?.cbr ? `${s.cbr.value.toFixed(1)} per 1,000 (${s.cbr.year})` : 'No data']);
    }
    const l = leaders?.countries?.[f.properties.key];
    if (leaders) {
      rows.push(['Head of state', holderNames(l?.hos)]);
      rows.push(['Head of government', holderNames(l?.hog)]);
    }
    const iso = countries[f.properties.key]?.iso3;
    if (iso) rows.push(['ISO code', iso]);
    return rows;
  }
  let pointer = { x: 0, y: 0, touch: false };
  function placeHover() {
    const card = $('hover-label');
    if (card.hidden || window.innerWidth <= 600) return; // phones: fixed at the top (CSS)
    const pad = 16;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    let x = pointer.x + pad;
    let y = pointer.y + pad;
    if (x + w > window.innerWidth - 8) x = pointer.x - w - pad;
    if (y + h > window.innerHeight - 8) y = pointer.y - h - pad;
    card.style.left = `${Math.max(8, x)}px`;
    card.style.top = `${Math.max(8, y)}px`;
  }
  function showHover(f) {
    const card = $('hover-label');
    if (!f || pointer.touch) { card.hidden = true; return; }
    $('hover-name').textContent = labelFor(f);
    fillRows($('hover-rows'), hoverRows(f));
    $('hover-hint').textContent = mode === 'present'
      ? 'Click for leaders, news and TV channels'
      : 'Click for details · present-day data is hidden on historical maps';
    card.hidden = false;
    placeHover();
  }

  let tvTicket = 0;
  const guide = $('guide');
  const guideButtons = [...guide.querySelectorAll('button')];
  function resetGuide(present = false) {
    $('panel').scrollTop = 0;
    guide.hidden = !present;
    $('source-wdi').hidden = !present || !wb;
    $('panel-tv-live').replaceChildren();
    tvTicket++;
  }
  for (const button of guideButtons) {
    const section = $(button.getAttribute('aria-controls'));
    section.tabIndex = -1;
    button.onclick = () => {
      section.focus({ preventScroll: true });
      if (section.id === 'panel-stats') $('panel').scrollTop = 0;
      else section.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    const sync = () => { button.hidden = section.hidden; };
    new MutationObserver(sync).observe(section, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }

  function showPresentPanel(f) {
    resetGuide(true);
    const key = f.properties.key;
    const info = countries[key] || { name: f.properties.name };
    $('panel-name').textContent = info.name;
    $('panel-name-fr').textContent = info.nameFr && info.nameFr !== info.name ? `French: ${info.nameFr}` : '';
    const s = statsFor(f);
    const show = (stat, fmt) => (stat ? `${fmt(stat.value)} (${stat.year})` : 'No data');
    if (wb) {
      fillRows($('panel-stats'), [
        ['Population', show(s?.pop, (v) => fmtInt.format(v))],
        ['Birth rate', show(s?.cbr, (v) => `${v.toFixed(1)} per 1,000 people`)],
      ]);
    } else {
      fillRows($('panel-stats'), [['Statistics', 'Not loaded yet']]);
    }
    if (leaders) renderLeaders(leaders.countries[key]);
    renderNews(key, info.name);
    renderTv(key, info.name);
    $('panel-leaders').hidden = !leaders;
    fillRows($('panel-codes'), [
      ['ISO 3166 code', info.iso3 || 'None (not an ISO country)'],
      ['FIPS 10-4 code', info.fips || 'None'],
      ['Wikidata', info.qid ? { text: info.qid, href: `https://www.wikidata.org/wiki/${encodeURIComponent(info.qid)}` } : 'None'],
      ['Type', info.type],
      ['Join key', key],
    ]);
    $('panel-credit').textContent = wb
      ? 'Statistics: World Bank, World Development Indicators (CC BY 4.0). Borders and codes: Natural Earth (public domain).'
      : 'Borders and codes: Natural Earth (public domain).';
    $('panel').hidden = false;
  }

  function showHistoryPanel(f) {
    resetGuide();
    const p = f.properties;
    $('panel-name').textContent = historyName(p);
    $('panel-name-fr').textContent = `Borders of ${mode}`;
    $('panel-stats').replaceChildren();
    $('panel-leaders').hidden = true; // present-day data only
    $('panel-news').hidden = true;
    $('panel-tv').hidden = true;
    newsTicket++; // drop any headline request still in flight
    fillRows($('panel-codes'), [
      ['Controlled by', p.SUBJECTO || 'Unknown'],
      ['Part of', p.PARTOF || 'Unknown'],
      ['Border precision', PRECISION[p.BORDERPRECISION] || 'Unknown'],
      ['Map year', String(mode)],
    ]);
    $('panel-credit').textContent = `${history.credit}. Present-day statistics, leaders and news are hidden on historical maps.`;
    $('panel').hidden = false;
  }

  // Kept as a named function: globe.gl's onPolygonClick() is a setter only, so the
  // smoke test and select() call this directly instead of reading it back.
  function handleClick(f) {
    if (narrow()) $('layers').open = false;
    selected = f;
    openWar = null;
    focusedKey = mode === 'present' ? f.properties.key : null; // focusCountry() sets it after
    refresh();
    if (mode === 'present') showPresentPanel(f);
    else showHistoryPanel(f);
    writeHash();
  }

  const el = $('globe');
  const globe = window.Globe({ rendererConfig: { canvas }, animateIn: false })(el)
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true)
    .atmosphereColor('#68bbd4')
    .atmosphereAltitude(0.13)
    .polygonsData(presentFeatures)
    .polygonCapColor(capColor)
    .polygonSideColor(() => COLORS.side)
    .polygonStrokeColor(strokeColor)
    .polygonAltitude(altitude)
    // No animated transitions: map switches and hovers apply at once.
    // (Don't raise polygonCapCurvatureResolution above the default 5°: at 10° large
    // shapes like the Russian Empire render with holes.)
    .polygonsTransitionDuration(0)
    .onPolygonHover((f) => {
      hovered = f;
      el.style.cursor = f ? 'pointer' : 'grab';
      showHover(f);
      refresh();
    })
    .onPolygonClick((f) => handleClick(f));

  // Three normally draws transparent double-sided materials twice. The thin
  // country shells can draw both faces in one pass. globe.gl creates new
  // meshes asynchronously on map changes, so include them at render time.
  const scene = globe.scene();
  const beforeRender = scene.onBeforeRender;
  const drawShellOnce = (mesh) => {
    if (mesh.geometry?.type !== 'ConicPolygonGeometry' || !Array.isArray(mesh.material)) return;
    for (const material of mesh.material) {
      if (material.forceSinglePass === false) material.forceSinglePass = true;
    }
  };
  scene.onBeforeRender = function (...args) {
    beforeRender.apply(this, args);
    scene.traverse(drawShellOnce);
  };
  globe.globeMaterial().color.set(COLORS.ocean);
  el.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
    placeHover();
  });
  el.addEventListener('pointerdown', (e) => { pointer.touch = e.pointerType === 'touch'; });
  el.addEventListener('pointerleave', () => { $('hover-label').hidden = true; });
  globe.controls().autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  globe.controls().autoRotateSpeed = 0.3;
  el.addEventListener('pointerdown', () => { globe.controls().autoRotate = false; }, { once: true });

  // On a phone the controls and the panel (a bottom sheet) cover the lower screen, so the
  // globe gets only the space above them and stays centred in what can be seen.
  const resize = () => {
    let h = Math.max(220, window.innerHeight - 82);
    let top = 0;
    if (narrow()) {
      const cover = [$('panel'), $('controls')].filter((x) => !x.hidden).map((x) => x.getBoundingClientRect().top);
      if (cover.length) h = Math.max(220, Math.round(Math.min(...cover)) - 8);
      // The two-row header can cover the north edge on short portrait screens.
      if (h < 510) {
        top = 68;
        h = Math.max(150, h - top - ($('panel').hidden ? 32 : 0));
      }
    }
    el.style.top = top + 'px';
    if (globe.width() !== window.innerWidth || globe.height() !== h) globe.width(window.innerWidth).height(h);
  };
  window.addEventListener('resize', resize);
  const ro = new ResizeObserver(resize);
  ro.observe($('panel'));
  ro.observe($('controls'));
  resize();

  const homeView = () => ({ lat: 21, lng: 23, altitude: narrow() ? 3.1 : 2.48 });
  globe.pointOfView(homeView(), 0);
  function navigate(pov) {
    globe.controls().autoRotate = false;
    globe.pointOfView(pov, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400);
  }
  $('home').onclick = () => navigate(homeView());
  $('closer').onclick = () => navigate({ altitude: Math.max(0.15, globe.pointOfView().altitude / 1.4) });
  $('farther').onclick = () => navigate({ altitude: Math.min(8, globe.pointOfView().altitude * 1.4) });

  const closePanel = () => {
    $('panel').hidden = true;
    resetGuide();
    newsTicket++;
    selected = null;
    openWar = null;
    focusedKey = null;
    refresh();
    writeHash();
  };
  $('panel-close').addEventListener('click', (event) => {
    closePanel();
    // Pointer users should not get a software keyboard just for closing a sheet.
    if (event.detail === 0) $('search-input').focus();
  });
  // Tab can move from the open mobile overlay to a control hidden behind it.
  $('layers').addEventListener('focusout', (event) => {
    if (compact.matches && event.relatedTarget?.closest?.('#controls, #zoom, footer')) {
      $('layers').open = false;
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    // Leave native dialog dismissal, search clearing and picker cancellation to the browser.
    if (document.querySelector('dialog[open]') || event.target.matches?.('select, textarea, input[type="number"]') ||
        (event.target === $('search-input') && event.target.value)) return;
    if (!$('panel').hidden) {
      closePanel();
      $('search-input').focus();
    } else if ($('layers').open) {
      $('layers').open = false;
      $('layers').querySelector('summary').focus();
    }
  });
  $('layers').addEventListener('toggle', () => {
    if (narrow() && $('layers').open && !$('panel').hidden) closePanel();
  });

  // ---- M2: colour countries by a statistic -------------------------------------------
  // The legend explains every colour on screen, in every mode, so it is always shown.
  function legendText(cls, text) {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    return p;
  }
  function legendRow(text, swatchStyle) {
    const row = document.createElement('div');
    row.className = 'legend-row small';
    const sw = document.createElement('span');
    sw.className = 'swatch';
    Object.assign(sw.style, swatchStyle);
    const t = document.createElement('span');
    t.textContent = text;
    row.append(sw, t);
    return row;
  }
  function renderLegend() {
    const legend = $('legend');
    const sat = view !== 'flat';
    const parts = [];
    if (globe.pointsData().length) parts.push(legendRow('Case study · approximate point', { background: '#67fff2' }));
    if (mode !== 'present') {
      parts.push(legendText('small', `Borders of ${mode}`));
      parts.push(legendText('small muted', 'Each colour is one ruling power. Land it controls, colonies included, shares its colour. Colours are picked from the ruler\'s name: they mean "same ruler", nothing else.'));
      parts.push(legendRow('Unnamed or unknown polity', { background: COLORS.unnamed }));
      parts.push(legendRow('Solid edge: border set by international law', { background: 'transparent', border: '2px solid rgba(230, 235, 240, 0.95)' }));
      parts.push(legendRow('Lighter edge: moderately precise border', { background: 'transparent', border: '2px solid rgba(230, 235, 240, 0.55)' }));
      parts.push(legendRow('Faint edge: approximate border', { background: 'transparent', border: '2px dashed rgba(230, 235, 240, 0.3)' }));
    } else if (colorBy === 'none' || !breaks) {
      parts.push(sat
        ? legendRow('Country: outline only, over the satellite image', { background: 'transparent', border: `2px solid ${SAT.stroke}` })
        : legendRow('Country (same colour for all: no statistic chosen)', { background: COLORS.land }));
      if (!sat) parts.push(legendRow('Ocean', { background: COLORS.ocean, border: '1px solid #34465c' }));
      parts.push(legendText('small muted', 'Pick "Colour by" to shade countries by population or birth rate.'));
    } else {
      const values = Object.values(wb.countries).map((c) => c[colorBy]?.value).filter((v) => v !== undefined);
      const fmt = colorBy === 'pop' ? (v) => fmtShort.format(v) : (v) => v.toFixed(1);
      const bounds = [Math.min(...values), ...breaks, Math.max(...values)];
      parts.push(legendText('small', colorBy === 'pop' ? 'Population' : 'Births per 1,000 people'));
      SCALE.forEach((c, i) => parts.push(legendRow(`${fmt(bounds[i])} – ${fmt(bounds[i + 1])}`, { background: sat ? withAlpha(c, SAT.fillAlpha) : c })));
      parts.push(legendRow('No data', { background: sat ? SAT.noData : COLORS.noData }));
      parts.push(legendText('small muted', 'Five groups with about the same number of countries each. World Bank, WDI (CC BY 4.0). Most recent year per country.'));
    }
    parts.push(legendRow('Country under your pointer', { background: pal().hover }));
    parts.push(legendRow('Selected country', { background: pal().selected }));
    if (wars.length && toggle.checked) {
      parts.push(legendRow('Red dot: a major war in the chosen year', { background: '#ff6b5a', border: '2px solid #fff', borderRadius: '50%' }));
    }
    if (wikiActive.length) {
      parts.push(legendRow('Purple dot: a war recorded in Wikidata, approximate place (nearby dots may be combined)', { background: '#b48cff', border: '2px solid #fff', borderRadius: '50%' }));
    }
    if (view === 'satellite') parts.push(legendText('small muted', 'Satellite image: NASA Blue Marble (credit: NASA). A still image, not a live view.'));
    if (view === 'gibs') parts.push(legendText('small muted', 'Zoomable imagery: NASA GIBS, "Blue Marble, shaded relief and bathymetry". A fixed mosaic, not a single day and not live. Zoom in for more detail (up to about 600 m per pixel).'));
    legend.replaceChildren(...parts);
    legend.hidden = false;
  }

  function setColorBy(value) {
    colorBy = value;
    writeHash();
    if (value === 'none' || !wb) {
      breaks = null;
    } else {
      const values = Object.values(wb.countries).map((c) => c[value]?.value).filter((v) => v !== undefined);
      breaks = quintiles(values);
    }
    renderLegend();
    refresh();
  }

  // ---- Map style: flat colours or the NASA satellite image ----------------------------
  // The image is fetched only when the satellite style is first picked.
  function setView(value, note = '') {
    const want = ['satellite', 'gibs'].includes(value) ? value : 'flat';
    const ticket = ++viewTicket;
    const mat = globe.globeMaterial();
    // globe.gl swaps the texture and the material colour asynchronously (it sets
    // mat.color to null while an image is shown), so wait a few frames for its result.
    const waitFor = (test, done, frames = 600) => {
      if (ticket !== viewTicket) return;
      if (test()) done();
      else if (frames > 0) requestAnimationFrame(() => waitFor(test, done, frames - 1));
      else done(true);
    };
    // Leaving the tile view: stop the tile engine so no more GIBS requests are made.
    if (view === 'gibs' && want !== 'gibs') {
      globe.globeTileEngineUrl(null);
      globe.globeTileEngineClearCache();
    }
    view = want;
    $('view').value = view;
    if (view === 'gibs') {
      status('Checking NASA GIBS…');
      probeGibs().then((ok) => {
        if (ticket !== viewTicket) return;
        if (!ok) {
          setView('satellite', 'NASA GIBS can\'t be reached right now, so the single satellite image is shown instead.');
          return;
        }
        status('');
        globe.globeTileEngineMaxLevel(GIBS_MAX_LEVEL).globeTileEngineUrl(gibsTile);
      });
    } else if (view === 'satellite') {
      if (globe.globeImageUrl() === textureUrl() && mat.map) {
        status(note); // already loaded earlier in this visit
      } else {
        status('Loading the satellite image…');
        const before = mat.map;
        globe.globeImageUrl(textureUrl());
        waitFor(() => mat.map && mat.map !== before, (timedOut) => status(timedOut ? 'The satellite image is taking long to load…' : note));
      }
    } else {
      status('');
      globe.globeImageUrl(null);
      if (mat.map) { mat.map.dispose(); mat.map = null; mat.needsUpdate = true; }
      waitFor(() => mat.color, () => mat.color?.set(COLORS.ocean));
    }
    renderLegend();
    refresh();
    writeHash();
  }
  $('view').addEventListener('change', () => setView($('view').value));
  const colorSelect = $('color-by');
  colorSelect.disabled = !wb;
  if (!wb) colorSelect.title = 'Statistics are not loaded yet';
  colorSelect.addEventListener('change', () => setColorBy(colorSelect.value));

  // ---- M3: historical borders time slider ---------------------------------------------
  const slider = $('year');
  slider.min = String(years[0] ?? PRESENT);
  slider.max = String(PRESENT);
  slider.value = String(PRESENT);
  if (!years.length) $('timebar').hidden = true;

  // The latest snapshot at or before the chosen year; the slider's end means "present".
  const snapshotFor = (year) => (year >= PRESENT ? 'present' : [...years].reverse().find((y) => y <= year) ?? years[0]);
  const stops = () => [...years, PRESENT];

  async function loadSnapshot(year) {
    if (!snapshotCache.has(year)) {
      snapshotCache.set(year, getJSON(`${history.folder}/world_${year}.json`).then((g) => g.features));
    }
    return snapshotCache.get(year);
  }

  let pending = 0;
  let displayed = PRESENT;
  let playbackSession = null;
  const play = $('play');
  const interval = 2400;
  const loadingMap = 'Loading map…';
  function pause() {
    if (!playbackSession) return;
    clearTimeout(playbackSession.timer);
    playbackSession = null;
    ++pending; // Ignore the in-flight map even if no new year is requested.
    if ($('status').textContent === loadingMap) status('');
    play.textContent = 'Play';
    play.setAttribute('aria-pressed', 'false');
  }
  async function advance(session) {
    if (session !== playbackSession) return;
    const next = stops().find((year) => year > displayed) ?? years[0];
    await setYear(next, true);
    // A restart may be awaiting the very same cached snapshot promise.
    if (session !== playbackSession) return;
    if (displayed < PRESENT) session.timer = setTimeout(() => advance(session), interval);
    else pause();
  }
  play.disabled = !years.length;
  play.onclick = () => {
    if (playbackSession) return pause();
    playbackSession = {};
    play.textContent = 'Pause';
    play.setAttribute('aria-pressed', 'true');
    advance(playbackSession);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  $('era').onchange = ({ target }) => {
    if (['drift', 'ice', 'ozone'].includes(target.value)) {
      pause();
      $('layers').open = true;
      topics.choose(target.value);
    } else if (target.value) setYear(target.value === 'present' ? PRESENT : Number(target.value));
    target.value = '';
  };

  // A failed request must never pair another year's map with the new date.
  async function setYear(year, playback = false) {
    if (!playback) pause();
    const ticket = ++pending;
    const y = Math.max(Number(slider.min), Math.min(PRESENT, Math.round(year)));
    // During playback the slider and manual step buttons follow the visible map.
    slider.value = String(playback ? displayed : y);
    const target = snapshotFor(y);
    if (target !== mode) {
      status(loadingMap);
      let features;
      try {
        features = target === 'present' ? presentFeatures : await loadSnapshot(target);
      } catch {
        snapshotCache.delete(target);
        if (ticket !== pending) return;
        pause();
        slider.value = $('year-input').value = String(displayed);
        status('Map unavailable for ' + y + '. Still showing ' + displayed + '.');
        return;
      }
      if (ticket !== pending) return;
      mode = target;
      hovered = null;
      $('hover-label').hidden = true;
      closePanel();
      colorSelect.disabled = mode !== 'present' || !wb;
      $('availability').hidden = mode === 'present';
      globe.polygonsData(features);
      refresh();
    }
    status('');
    slider.value = String(y);
    displayed = y;
    topics.sync();
    $('year-label').textContent = target === 'present' ? 'Present day' : String(y);
    $('year-input').value = String(y);
    slider.setAttribute('aria-valuetext', target === 'present' ? 'Present day' : `Year ${y}, showing borders of ${target}`);
    $('snapshot-note').textContent = target === 'present'
      ? 'Borders: Natural Earth (2022)'
      : `Showing borders of ${target}${target !== y ? ` (nearest earlier map to ${y})` : ''}`;
    showWarsAt(y);
    writeHash();
  }

  slider.addEventListener('input', () => setYear(Number(slider.value)));
  // Keys: arrows step one year, Shift+arrow and PageUp/PageDown ten years, Home/End jump to
  // the first map and the present. The "Map" buttons jump to the previous or next border map.
  const clampYear = (y) => Math.max(Number(slider.min), Math.min(PRESENT, y));
  slider.addEventListener('keydown', (e) => {
    const cur = Number(slider.value);
    const step = e.shiftKey ? 10 : 1;
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = cur + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = cur - step;
    else if (e.key === 'PageUp') next = cur + 10;
    else if (e.key === 'PageDown') next = cur - 10;
    else if (e.key === 'Home') next = Number(slider.min);
    else if (e.key === 'End') next = PRESENT;
    if (next === null) return;
    e.preventDefault();
    setYear(clampYear(next));
  });
  const jumpMap = (dir) => {
    const cur = Number(slider.value);
    const s = stops();
    setYear(dir > 0 ? (s.find((y) => y > cur) ?? PRESENT) : ([...s].reverse().find((y) => y < cur) ?? s[0]));
  };
  $('prev-map').addEventListener('click', () => jumpMap(-1));
  $('next-map').addEventListener('click', () => jumpMap(1));
  $('year-minus').addEventListener('click', () => setYear(clampYear(Number(slider.value) - 1)));
  $('year-plus').addEventListener('click', () => setYear(clampYear(Number(slider.value) + 1)));
  const yearInput = $('year-input');
  yearInput.min = slider.min;
  yearInput.max = String(PRESENT);
  const goToTypedYear = () => {
    const n = Math.round(Number(yearInput.value));
    if (!yearInput.value || !Number.isFinite(n)) { yearInput.value = slider.value; return; }
    setYear(clampYear(n));
  };
  yearInput.addEventListener('change', goToTypedYear);
  yearInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); goToTypedYear(); } });

  // ---- M3b: major wars as markers at the slider year ----------------------------------
  // A war shows while the slider's year (not the snapshot's) is within its years.
  // Markers are buttons, so they can be reached by keyboard and have a text label.
  const wars = warsData?.wars ?? [];
  const warEls = new Map(); // id -> button, built once
  const toggle = $('wars-toggle');
  let warYear = PRESENT;
  const activeAt = (y) => wars.filter((w) => w.start <= y && (w.ongoing || w.end >= y));

  // ---- M9: all recorded wars (Wikidata), off by default ---------------------------------
  // Century files load only when the toggle is on. A record is
  // [qid, title, start, end|null, points, kind, sitelinks]; every point becomes a marker, so a
  // war in several countries is marked in each. An unknown end counts as the start year, without assuming it continues.
  const ALL_MAX = 60; // wars shown at once, most widely documented first
  const allToggle = $('allwars-toggle');
  let conflictsIndex; // Promise of data/conflicts/index.json
  const conflictChunks = new Map(); // century -> Promise of that century's wars (null on failure)
  let allTicket = 0;
  let wikiActive = []; // records shown now
  let curatedActive = [];
  const lastYear = (r) => r[3] ?? r[2];
  function recYears(r) {
    if (r[3] === null) return `${r[2]} (end year not recorded)`;
    return r[2] === r[3] ? String(r[2]) : `${r[2]}–${r[3]}`;
  }
  async function loadConflicts(y) {
    conflictsIndex ??= getJSON('data/conflicts/index.json').catch(() => { conflictsIndex = null; return null; });
    const idx = await conflictsIndex;
    if (!idx) return null;
    const c = Math.floor(Math.min(y, PRESENT) / 100) * 100;
    if (!idx.centuries?.[c]) return [];
    if (!conflictChunks.has(c)) {
      conflictChunks.set(c, getJSON(`data/conflicts/${c}.json`).then((f) => f.wars).catch(() => { conflictChunks.delete(c); return null; }));
    }
    return conflictChunks.get(c);
  }
  const wikiItems = () => wikiActive.flatMap((r) => r[4].map(([lat, lon], i) => ({ id: `q${r[0]}-${i}`, lat, lon, rec: r, first: i === 0 })));
  const stillShown = (x) => curatedActive.includes(x) || wikiActive.includes(x);
  function renderMarkers() {
    // Coincident markers obscure one another. Keep a keyboard list for every active
    // record, even when the globe reaches its marker budget or points overlap.
    const seen = new Set();
    const markers = [];
    for (const item of [...curatedActive, ...wikiItems()]) {
      const cell = [Math.round(item.lat / 3), Math.round(item.lon / 3)].join(',');
      if (item.rec && (seen.has(cell) || markers.length >= ALL_MAX)) continue;
      seen.add(cell);
      markers.push(item);
    }
    globe.htmlElementsData(markers);
    const options = [...curatedActive, ...wikiActive];
    $('war-directory').hidden = !options.length;
    $('war-options').replaceChildren(...options.map((record) => {
      const button = document.createElement('button');
      button.textContent = record.name ?? record[1];
      button.onclick = () => {
        if (narrow()) $('layers').open = false;
        if (record.name) showWarPanel(record);
        else showRecordedWarPanel(record);
        $('panel-close').focus();
      };
      return button;
    }));
    if (openWar && !stillShown(openWar)) closePanel();
    if (legendReady) renderLegend();
  }
  async function updateWiki(y) {
    const ticket = ++allTicket;
    const note = $('allwars-note');
    if (!allToggle.checked) {
      wikiActive = [];
      note.textContent = '';
      renderMarkers();
      return;
    }
    note.textContent = 'Loading…';
    const list = await loadConflicts(y);
    if (ticket !== allTicket) return; // a newer slider move won
    if (list === null) {
      wikiActive = [];
      note.textContent = 'Recorded wars are unavailable right now.';
      renderMarkers();
      return;
    }
    const active = list.filter((r) => r[2] <= y && lastYear(r) >= y).sort((a, b) => b[6] - a[6] || a[0] - b[0]);
    wikiActive = active;
    const label = y >= PRESENT ? 'today' : `in ${y}`;
    note.textContent = active.length
      ? `${active.length} recorded wars ${label}, most widely documented first. Approximate places. Nearby markers may overlap. Use Find a marker for the full list.`
      : `No recorded war ${label}.`;
    renderMarkers();
  }

  function warEl(w) {
    if (!warEls.has(w.id)) {
      const b = document.createElement('button');
      b.type = 'button';
      if (w.rec) {
        // A recorded (Wikidata) war: one marker per point; only the first is in the tab order.
        b.className = 'war-marker wiki';
        b.setAttribute('aria-label', `Recorded war: ${w.rec[1]}, ${recYears(w.rec)}`);
        b.title = `${w.rec[1]} (${recYears(w.rec)}), from Wikidata, approximate place`;
        if (!w.first) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); }
      } else {
        b.className = 'war-marker';
        b.setAttribute('aria-label', `War: ${w.name}, ${warYears(w)}`);
        b.title = `${w.name} (${warYears(w)})`;
      }
      // globe.gl picks countries on pointerup; keep marker presses from reaching it.
      for (const t of ['pointerdown', 'pointerup']) b.addEventListener(t, (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); (w.rec ? showRecordedWarPanel(w.rec) : showWarPanel(w)); });
      warEls.set(w.id, b);
    }
    return warEls.get(w.id);
  }

  function showWarsAt(y) {
    warYear = y;
    wikiActive = [];
    const on = toggle.checked;
    curatedActive = on ? activeAt(y) : [];
    const label = y >= PRESENT ? 'today' : `in ${y}`;
    $('wars-note').textContent = !on ? 'Wars hidden'
      : curatedActive.length ? `Wars ${label}: ${curatedActive.map((w) => w.name).join(', ')}` : `No listed war ${label}`;
    renderMarkers();
    if (allToggle.checked) updateWiki(y);
  }

  function showRecordedWarPanel(r) {
    resetGuide();
    selected = null;
    openWar = r;
    refresh();
    const [qid, title, , , points, kind] = r;
    $('panel-name').textContent = title;
    $('panel-name-fr').textContent = `War · ${recYears(r)} · from Wikidata`;
    fillRows($('panel-stats'), [
      ['Years', recYears(r)],
      ['Place', kind === 0 ? 'Coordinates from Wikidata' : `Approximate: ${points.length === 1 ? 'the centre of its location or country' : `${points.length} representative locations or countries`}`],
    ]);
    $('panel-leaders').hidden = true;
    $('panel-news').hidden = true;
    $('panel-tv').hidden = true;
    newsTicket++;
    fillRows($('panel-codes'), [
      ['Wikipedia', { text: 'English Wikipedia article', href: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}` }],
      ['Wikidata', { text: 'Wikidata item', href: `https://www.wikidata.org/wiki/Q${qid}` }],
    ]);
    $('panel-credit').textContent = 'Machine-collected from Wikidata (CC0), not checked by hand: names, years and places can be wrong or missing, and the markers are approximate. No casualty figures. Wikipedia text is CC BY-SA 4.0.';
    $('panel').hidden = false;
  }

  function showWarPanel(w) {
    resetGuide();
    selected = null;
    openWar = w;
    refresh();
    $('panel-name').textContent = w.name;
    $('panel-name-fr').textContent = `War · ${warYears(w)}`;
    fillRows($('panel-stats'), [
      ['Years', warYears(w)],
      ...w.belligerents.map((side, i) => [i === 0 ? 'Sides' : '', side]),
    ]);
    $('panel-leaders').hidden = true;
    $('panel-news').hidden = true;
    $('panel-tv').hidden = true;
    newsTicket++;
    fillRows($('panel-codes'), w.sources.map((src) => [src.label, { text: src.label === 'Wikidata' ? 'Wikidata item' : `${src.label} article`, href: src.url }]));
    $('panel-credit').textContent = 'War list curated for this site from public facts; no casualty figures. The marker is one representative point, not the area of the war. Links: English Wikipedia (CC BY-SA 4.0) and Wikidata (CC0).';
    $('panel').hidden = false;
  }

  if (wars.length) {
    globe
      .htmlLat('lat')
      .htmlLng('lon')
      .htmlAltitude(0.015)
      .htmlTransitionDuration(0)
      .htmlElement(warEl)
      // Markers on the far side of the globe are hidden and taken out of the tab order.
      .htmlElementVisibilityModifier((elm, visible) => {
        elm.style.display = visible ? '' : 'none';
      });
    toggle.addEventListener('change', () => { showWarsAt(warYear); writeHash(); });
    allToggle.addEventListener('change', () => { updateWiki(warYear); writeHash(); });
    showWarsAt(PRESENT);
  } else {
    $('warsbar').hidden = true;
  }

  // ---- M6: TV channels, links only ------------------------------------------------
  let tvData; // Promise of data/tv.json, loaded the first time a panel opens
  let liveData; // Promise of data/tv-embeds.json (M8), loaded with it

  async function renderTv(key, name) {
    const ticket = ++tvTicket;
    const list = $('panel-tv-list');
    const note = $('panel-tv-state');
    list.replaceChildren();
    $('panel-tv').hidden = false;
    note.textContent = 'Loading channels…';
    tvData ??= getJSON('data/tv.json').catch(() => null);
    liveData ??= getJSON('data/tv-embeds.json').catch(() => null); // M8, verified live TV
    const [tv, live] = await Promise.all([tvData, liveData]);
    if (ticket !== tvTicket) return;
    // M8: verified live channels first. The player module loads only if there are any.
    const liveList = $('panel-tv-live');
    liveList.replaceChildren();
    const lives = live?.countries?.[key] ?? [];
    liveList.hidden = !lives.length;
    if (lives.length) {
      const { liveControls } = await import('./player.js');
      if (ticket !== tvTicket) return;
      for (const e of lives) {
        const li = document.createElement('li');
        const strong = document.createElement('strong');
        strong.textContent = e.n;
        li.append(strong, liveControls(e));
        liveList.append(li);
      }
    }
    const channels = tv?.countries?.[key] ?? [];
    if (!tv) { note.textContent = 'The channel list is unavailable right now.'; return; }
    if (!channels.length) { note.textContent = `No channel with an https website is listed for ${name}.`; return; }
    note.textContent = '';
    for (const c of channels) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = c.u;
      a.textContent = c.n;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.append(a);
      const tag = c.pub ? 'Public broadcaster' : c.c;
      if (tag) {
        const t = document.createElement('span');
        t.className = c.pub ? 'tag pub' : 'tag';
        t.textContent = tag;
        li.append(' ', t);
      }
      list.append(li);
    }
  }

  $('topic').addEventListener('change', pause);
  setupClassroom(getJSON, pause);
  const topics = setupTopics({ globe, read: getJSON, navigate, changeYear: setYear, year: () => displayed, refreshLegend: renderLegend, changed: writeHash });
  // ---- M6: country search and deep links (#country=DEU&year=1914) -------------------
  const searchTerms = Object.entries(countries).map(([key, c]) => ({
    key, name: fold(c.name), codes: [c.iso3, c.iso2, key].filter(Boolean).map(fold), alt: fold(c.nameFr),
  }));
  function findCountry(q) {
    const t = fold(q);
    if (!t) return null;
    return (searchTerms.find((s) => s.name === t || s.codes.includes(t) || s.alt === t)
      ?? searchTerms.find((s) => s.name.startsWith(t))
      ?? searchTerms.find((s) => s.name.includes(t) || s.alt.includes(t)))?.key ?? null;
  }
  const names = $('country-names');
  for (const c of Object.values(countries).map((x) => x.name).sort((a, b) => a.localeCompare(b, 'en'))) {
    const o = document.createElement('option');
    o.value = c;
    names.append(o);
  }

  // Opens a present-day country, or on a historical map the polity at its label point.
  function focusCountry(key, fly = true) {
    const c = countries[key];
    if (!c) return false;
    const [lat, lng] = c.label ?? [0, 0];
    if (mode === 'present') {
      const f = presentFeatures.find((x) => x.properties.key === key);
      if (f) handleClick(f);
    } else {
      const f = globe.polygonsData().find((x) => pointInFeature(x, lng, lat));
      if (f) handleClick(f);
      else { closePanel(); status(`The ${mode} map has no border data where ${c.name} is today.`); }
    }
    focusedKey = key;
    writeHash();
    if (fly) {
      globe.controls().autoRotate = false;
      globe.pointOfView({ lat, lng, altitude: 2 }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 800);
    }
    return true;
  }

  $('search').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('search-input');
    const key = findCountry(input.value);
    $('search-msg').textContent = key ? '' : `No country matches "${input.value}".`;
    if (key) {
      focusCountry(key);
      input.value = '';
      if (!$('panel').hidden) $('panel-close').focus({ preventScroll: true });
    }
  });

  // The address bar mirrors the open country and the year, so a view can be shared.
  let applyingHash = false;
  let hashSequence = 0;
  $('share-map').onclick = async () => {
    writeHash();
    try {
      await navigator.clipboard.writeText(location.href);
      $('share-state').textContent = 'Link copied.';
    } catch {
      $('share-state').textContent = 'Copy the link from the address bar.';
    }
  };
  function writeHash() {
    if (applyingHash) return;
    const p = new URLSearchParams();
    if (focusedKey && !$('panel').hidden) p.set('country', focusedKey);
    const y = displayed;
    if (topics.id()) p.set('topic', topics.id());
    if (!toggle.checked) p.set('major', 'off');
    if (allToggle.checked) p.set('recorded', 'on');
    if (colorBy !== 'none') p.set('color', colorBy);
    if (y < PRESENT) p.set('year', String(y));
    if (view !== 'flat') p.set('view', view);
    const h = p.toString();
    // window.history: inside start(), "history" is the borders index.
    if (h !== location.hash.slice(1)) $('share-state').textContent = '';
    if (h !== location.hash.slice(1)) window.history.replaceState(null, '', h ? `#${h}` : `${location.pathname}${location.search}`);
  }
  async function applyHash() {
    const ticket = ++hashSequence;
    const p = new URLSearchParams(location.hash.slice(1));
    applyingHash = true;
    try {
      // Cancel even a still-loading selection before waiting for the new map.
      topics.clear();
      const v = p.get('view');
      const style = ['satellite', 'gibs'].includes(v) ? v : 'flat';
      if (view !== style) setView(style);
      const color = p.get('color');
      colorSelect.value = wb && ['cbr', 'pop'].includes(color) ? color : 'none';
      if (colorBy !== colorSelect.value) setColorBy(colorSelect.value);
      toggle.checked = p.get('major') !== 'off';
      allToggle.checked = p.get('recorded') === 'on';
      const y = Number(p.get('year'));
      const requested = Number.isInteger(y) && y >= Number(slider.min) && y <= PRESENT ? y : PRESENT;
      await setYear(requested);
      if (ticket !== hashSequence || requested !== displayed) return;
      const topic = p.get('topic');
      const id = [...$('topic').options].find((option) => option.value === topic)?.value ?? '';
      if (id) await topics.choose(id, false);
      if (ticket !== hashSequence) return;
      const key = p.get('country') ? findCountry(p.get('country')) : null;
      if (key) focusCountry(key);
      else if (!$('panel').hidden) closePanel();
    } finally {
      if (ticket === hashSequence) {
        applyingHash = false;
        writeHash();
      }
    }
  }
  window.addEventListener('hashchange', applyHash);

  // Only enable map controls after their event handlers are registered.
  if (history) $('about-history-source').href = `${history.folder}/SOURCE.md`;
  for (const id of ['search', 'controls', 'layers', 'zoom']) $(id).inert = false;

  // Exposed for the smoke test and for debugging in the console.
  window.__worldGlobe = {
    globe, countries, features: presentFeatures, wb, years, leaders, wars,
    topics,
    activeWars: () => (toggle.checked ? activeAt(warYear) : []),
    select: (key) => {
      const f = (mode === 'present' ? presentFeatures : globe.polygonsData()).find((x) => (x.properties.key ?? x.properties.NAME) === key);
      if (f) handleClick(f);
      return Boolean(f);
    },
    setYear,
    focusCountry,
    findCountry,
    current: () => ({ mode, view, features: globe.polygonsData() }),
    setView,
    // Runs the same code as a real pointer hover, for the smoke test.
    hover: (key) => {
      const f = key ? globe.polygonsData().find((x) => (x.properties.key ?? x.properties.NAME) === key) : null;
      hovered = f;
      showHover(f);
      refresh();
      return Boolean(f);
    },
  };

  // Small screens: the legend starts folded so the globe keeps its space; one tap opens it.
  if (window.innerWidth <= 600 || window.innerHeight < 900) $('legend-box').open = false;
  legendReady = true;
  renderLegend();
  status('');
  await applyHash();
}

start().catch((err) => {
  console.error(err);
  status(`Could not load the globe: ${err.message}`);
});
