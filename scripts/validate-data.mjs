// Checks the generated data. Exits with code 1 on any failure.
// Usage: node scripts/validate-data.mjs

import { readFile, readdir } from 'node:fs/promises';
import { usableArticles } from '../public/src/news.js';
import { validateTopics } from '../public/src/topics.js';
import { gzipSync } from 'node:zlib';
import { isInverted } from './lib/rewind.mjs';
import { UN_MEMBERS } from './lib/un-members.mjs';
import { parseWars, buildWars, serialize } from './build-wars.mjs';

const geo = JSON.parse(await readFile('public/data/countries-50m.json', 'utf8'));
const { countries } = JSON.parse(await readFile('public/data/country-index.json', 'utf8'));
const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); };

const atlas = JSON.parse(await readFile('public/data/topics.json', 'utf8'));
const input = JSON.parse(await readFile('data-src/topics.json', 'utf8'));
check(JSON.stringify(validateTopics(atlas.topics)) === JSON.stringify(input),
  'Topic data differs from source. Run node scripts/build-topics.mjs');
console.log('Atlas: ' + atlas.topics.length + ' case studies, ' +
  atlas.topics.filter((r) => r.age).length + ' deep-time readings included.');

// Every feature has a non-empty, unique key that exists in the index.
const seen = new Set();
const unmatched = [];
for (const f of geo.features) {
  const k = f.properties.key;
  check(k, `Feature without key: ${f.properties.name}`);
  check(!seen.has(k), `Duplicate key on map: ${k}`);
  seen.add(k);
  if (!countries[k]) unmatched.push(`${k} (${f.properties.name})`);
}
const invPresent = geo.features.filter(isInverted).map((f) => f.properties.name);
check(invPresent.length === 0, `Inverted present-day polygons (would paint the whole globe): ${invPresent.slice(0, 10).join(', ')}`);
check(unmatched.length === 0, `Features missing from index: ${unmatched.join(', ')}`);
check(geo.features.length === Object.keys(countries).length, 'Map and index have different counts');

// The Natural Earth traps named in PLAN.md M1.
const expect = { FRA: 'France', NOR: 'Norway', XKX: 'Kosovo' };
for (const [k, name] of Object.entries(expect)) check(countries[k]?.name === name, `${k} should be ${name}`);
check(countries.DEU?.fips === 'GM', 'Germany FIPS should be GM');
check(countries.DEU?.qid === 'Q183', 'Germany Q-id should be Q183');
check(!('-99' in countries), 'A -99 key leaked through');

// List, never hide, the entries that lack a code.
for (const field of ['iso3', 'fips', 'qid']) {
  const missing = Object.entries(countries).filter(([, c]) => !c[field]).map(([k, c]) => `${k} ${c.name}`);
  console.log(`No ${field} (${missing.length}): ${missing.join('; ') || 'none'}`);
}

// M2: World Bank statistics. The file only exists once the refresh Action has run.
const WB_AGGREGATES = 'AFE AFW ARB CEB CSS EAP EAR EAS ECA ECS EMU EUU FCS HIC HPC IBD IBT IDA IDB IDX INX LAC LCN LDC LIC LMC LMY LTE MEA MIC MNA NAC OED OSS PRE PSS PST SAS SSA SSF SST TEA TEC TLA TMN TSA TSS UMC WLD'.split(' ');
let wb = null;
try { wb = JSON.parse(await readFile('public/data/countries.json', 'utf8')); } catch { console.log('countries.json not present yet (created by the World Bank refresh Action).'); }
if (wb) {
  const keys = Object.keys(wb.countries);
  const agg = keys.filter((k) => WB_AGGREGATES.includes(k));
  check(agg.length === 0, `Aggregates in countries.json: ${agg.join(', ')}`);
  check(keys.length >= 180, `Only ${keys.length} countries in countries.json`);
  for (const [k, c] of Object.entries(wb.countries)) {
    for (const [ind, v] of Object.entries(c)) {
      check(typeof v.value === 'number' && v.value > 0, `${k} ${ind}: value must be a positive number, got ${v.value}`);
      check(Number.isInteger(v.year) && v.year >= 1960 && v.year <= new Date().getFullYear(), `${k} ${ind}: bad year ${v.year}`);
    }
  }
  check(wb.license === 'CC BY 4.0', 'countries.json must carry the CC BY 4.0 license');
  // Map features whose code has no World Bank values. Listed, never hidden.
  const noData = Object.entries(countries).filter(([, c]) => !c.iso3 || !wb.countries[c.iso3]?.pop).map(([k, c]) => `${k} ${c.name}`);
  console.log(`No World Bank population (${noData.length}): ${noData.join('; ')}`);
}

// M4: heads of state and government. The file only exists once the refresh Action has run.
let leaders = null;
try { leaders = JSON.parse(await readFile('public/data/leaders.json', 'utf8')); } catch { console.log('leaders.json not present yet (created by the leaders refresh Action).'); }
if (leaders) {
  const L = leaders.countries;
  const today = new Date().toISOString().slice(0, 10);
  const holdersOf = (k) => [...(L[k]?.hos ?? []), ...(L[k]?.hog ?? [])];
  const missingUn = UN_MEMBERS.filter((k) => holdersOf(k).length === 0);
  console.log(`UN members with no current leader (${missingUn.length}): ${missingUn.map((k) => `${k} ${countries[k]?.name}`).join('; ') || 'none'}`);
  check(UN_MEMBERS.length - missingUn.length >= 190, `Only ${UN_MEMBERS.length - missingUn.length} of 193 UN members have a current leader (need 190)`);
  for (const [k, min, label] of [['AND', 2, 'co-princes'], ['SMR', 2, 'Captains Regent'], ['CHE', 1, 'Federal Council']]) {
    const hos = L[k]?.hos ?? [];
    console.log(`${k} heads of state (${label}): ${hos.map((h) => h.name).join(', ') || 'none'}`);
    check(hos.length >= min, `${k} should have at least ${min} heads of state (${label}), has ${hos.length}`);
  }
  for (const [k, c] of Object.entries(L)) {
    check(countries[k], `leaders.json key ${k} is not in the country index`);
    for (const h of [...c.hos, ...c.hog]) {
      check(/^Q\d+$/.test(h.qid) && h.name, `${k}: holder without Q-id or name`);
      check(!h.end || h.end > today, `${k}: ${h.name} has end date ${h.end}, so is no longer in office`);
    }
  }
  check(leaders.license === 'CC0-1.0', 'leaders.json must carry the CC0 license');
}

// M4: the UI never says "elected" (monarchs and appointed leaders are included), checked
// in the page code and in every text the leaders panel can display.
const uiFiles = ['public/index.html', ...(await readdir('public/src')).map((f) => `public/src/${f}`)];
const electedHits = [];
for (const f of uiFiles) if (/\belected\b/i.test(await readFile(f, 'utf8'))) electedHits.push(f);
if (leaders) for (const [k, c] of Object.entries(leaders.countries)) {
  for (const t of [c.hosOffice, c.hogOffice, ...c.hos.map((h) => h.name), ...c.hog.map((h) => h.name)]) {
    if (t && /\belected\b/i.test(t)) electedHits.push(`leaders.json ${k}: "${t}"`);
  }
}
check(electedHits.length === 0, `The word "elected" appears in UI text: ${electedHits.join(', ')}`);

// M4: the Wikidata endpoint lives in exactly one place, so an endpoint move is a one-line fix.
// (This validator is skipped: it has to contain the URL to search for it.)
const codeFiles = [...uiFiles, ...(await readdir('scripts')).filter((f) => f.endsWith('.mjs') && f !== 'validate-data.mjs').map((f) => `scripts/${f}`)];
const wdqsFiles = [];
for (const f of codeFiles) if ((await readFile(f, 'utf8')).includes('query.wikidata.org')) wdqsFiles.push(f);
check(wdqsFiles.length === 1 && wdqsFiles[0] === 'public/src/config.js', `The WDQS URL must appear only in public/src/config.js, found in: ${wdqsFiles.join(', ')}`);

// M5: news headlines. The folder only exists once the news refresh Action has run.
let newsIndex = null;
try { newsIndex = JSON.parse(await readFile('public/data/news/index.json', 'utf8')); } catch { console.log('news/index.json not present yet (created by the news refresh Action).'); }
if (newsIndex) {
  check(/GDELT/.test(newsIndex.source) && newsIndex.url === 'https://www.gdeltproject.org/', 'news/index.json must name GDELT and link to gdeltproject.org');
  const ageH = (Date.now() - Date.parse(newsIndex.fetched)) / 3.6e6;
  console.log(`News: fetched ${newsIndex.fetched} (${ageH.toFixed(1)} h ago), ${Object.keys(newsIndex.counts).length} countries, ${Object.keys(newsIndex.noCode).length} without a GDELT code, ${Object.keys(newsIndex.failed).length} failed.`);
  if (ageH > 48) console.warn(`WARNING: headlines are ${ageH.toFixed(0)} hours old; check the news refresh Action.`);
  for (const key of Object.keys(newsIndex.counts)) {
    check(countries[key], `news for unknown country key ${key}`);
    let f;
    try { f = JSON.parse(await readFile(`public/data/news/${key}.json`, 'utf8')); } catch { check(false, `news/${key}.json missing`); continue; }
    if (!Array.isArray(f?.articles) || f.key !== key) {
      check(false, `news/${key}.json: invalid snapshot`);
      continue;
    }
    const usable = usableArticles(f.articles);
    check(f.articles.length <= 20, `news/${key}.json has ${f.articles.length} articles (max 20)`);
    check(newsIndex.counts[key] === (newsIndex.emptyAt?.[key] ? 0 : usable.length),
      `news/${key}.json: count disagrees with usable headlines`);
    if (f.checkedAt) check(usable.length === f.articles.length, `news/${key}.json: unusable article in new snapshot`);
    else if (usable.length !== f.articles.length) {
      // Preserve the old archive integrity checks. Only pre-checkedAt files
      // may keep historical HTTP rows, which never count or render.
      for (const a of f.articles) {
        if (usable.includes(a)) continue;
        check(typeof a?.title === 'string' && a.title.trim() && /^http:\/\//i.test(a.url) &&
          Number.isFinite(Date.parse(a.seen)), `news/${key}.json: malformed legacy row`);
      }
      console.warn(`Legacy news/${key}.json: skipped ${f.articles.length - usable.length} unusable row(s)`);
    }
    check(new Set(f.articles.map((a) => a?.url)).size === f.articles.length, `news/${key}.json has duplicate URLs`);
  }
}

// M3: historical border snapshots.
const hist = JSON.parse(await readFile('public/data/history-index.json', 'utf8'));
check(hist.years.length === 32 && hist.years[0] === 600 && hist.years.at(-1) === 2010, 'history-index.json must list the 32 snapshots 600..2010');
let biggest = 0;
for (const y of hist.years) {
  const file = `public/${hist.folder}/world_${y}.json`;
  const buf = await readFile(file);
  const gz = gzipSync(buf).length;
  biggest = Math.max(biggest, gz);
  check(gz <= 400 * 1024, `${file} is ${(gz / 1024).toFixed(0)} KB gzipped (limit 400)`);
  const g = JSON.parse(buf);
  const bad = g.features.filter((f) => !f.geometry || !f.geometry.coordinates?.length).length;
  check(bad === 0, `${file}: ${bad} features without geometry`);
  const inv = g.features.filter(isInverted).length;
  check(inv === 0, `${file}: ${inv} inverted polygons (would paint the whole globe)`);
}
const sourceMd = await readFile(`public/${hist.folder}/SOURCE.md`, 'utf8');
check(sourceMd.includes(hist.commit), 'SOURCE.md must name the pinned upstream commit');
check(hist.folder.includes(hist.commit.slice(0, 7)), 'History folder name must contain the pinned commit (immutable cache)');
console.log(`History: ${hist.years.length} snapshots, largest ${(biggest / 1024).toFixed(0)} KB gzipped (limit 400).`);

// M3b: wars layer. wars.json must be exactly what the CSV builds (run build-wars.mjs).
{
  const csv = await readFile('data-src/wars.csv', 'utf8');
  check(/^# Selection rule:/m.test(csv), 'data-src/wars.csv must state its selection rule in a comment at the top');
  let rows = [];
  try { rows = parseWars(csv); } catch (err) { check(false, `data-src/wars.csv: ${err.message}`); }
  const builtText = await readFile('public/data/wars.json', 'utf8');
  check(builtText === serialize(buildWars(rows)), 'public/data/wars.json is out of date: run node scripts/build-wars.mjs');
  const { wars } = JSON.parse(builtText);
  const ids = new Set();
  const isYear = (y) => Number.isInteger(y) && y >= 600 && y <= new Date().getFullYear();
  for (const w of wars) {
    const at = `wars.json ${w.id || '(no id)'}`;
    check(/^[a-z0-9_]+$/.test(w.id) && !ids.has(w.id), `${at}: id must be unique, lower case`);
    ids.add(w.id);
    check(w.name, `${at}: no name`);
    check(isYear(w.start), `${at}: no valid start year (${w.start})`);
    check(w.ongoing ? w.end === null : isYear(w.end), `${at}: no end year (use "ongoing" for wars not over)`);
    check(w.ongoing || w.end >= w.start, `${at}: ends (${w.end}) before it starts (${w.start})`);
    check(w.approx.every((a) => a === 'start' || a === 'end'), `${at}: approx may only hold "start" and "end"`);
    check(Number.isFinite(w.lat) && w.lat >= -90 && w.lat <= 90 && Number.isFinite(w.lon) && w.lon >= -180 && w.lon <= 180, `${at}: point outside valid lat/lon (${w.lat}, ${w.lon})`);
    check(w.belligerents.length >= 2, `${at}: list at least two sides`);
    const urls = new Set(w.sources.map((s) => s.url));
    check(urls.size >= 2 && [...urls].every((u) => /^https:\/\/.+[^/]$/.test(u)), `${at}: needs at least two distinct https source URLs (is the wikipedia title empty?)`);
  }
  const gz = gzipSync(Buffer.from(builtText)).length;
  check(gz <= 100 * 1024, `wars.json is ${(gz / 1024).toFixed(1)} KB gzipped (limit 100)`);
  console.log(`Wars: ${wars.length} wars, ${(gz / 1024).toFixed(1)} KB gzipped (limit 100).`);
}

// M9: all recorded wars from Wikidata, in century files. Optional until the first refresh
// has run; once the folder exists, every rule below applies.
{
  const dir = 'public/data/conflicts';
  let names = null;
  try { names = await readdir(dir); } catch { /* no data yet */ }
  if (names) {
    const index = JSON.parse(await readFile(`${dir}/index.json`, 'utf8'));
    check(index.license === 'CC0-1.0', 'conflicts/index.json: license must be CC0-1.0 (Wikidata)');
    check(Array.isArray(index.fields) && index.fields.join() === 'qid,title,start,end,points,kind,links', 'conflicts/index.json: unexpected field list');
    const ids = new Set();
    let gzTotal = 0;
    let maxGz = 0;
    for (const [c, n] of Object.entries(index.centuries)) {
      const text = await readFile(`${dir}/${c}.json`, 'utf8');
      const file = JSON.parse(text);
      const gz = gzipSync(text).length;
      gzTotal += gz;
      maxGz = Math.max(maxGz, gz);
      check(file.century === Number(c), `conflicts/${c}.json: century mismatch`);
      check(file.wars.length === n, `conflicts/${c}.json: ${file.wars.length} wars, index says ${n}`);
      check(gz <= 40 * 1024, `conflicts/${c}.json is ${(gz / 1024).toFixed(1)} KB gzipped (limit 40)`);
      for (const [qid, title, start, end, points, kind, links] of file.wars) {
        const at = `conflicts/${c}.json Q${qid}`;
        check(Number.isInteger(qid) && qid > 0 && typeof title === 'string' && title.length > 0, `${at}: bad id or title`);
        check(Number.isInteger(start) && start >= 600 && start <= new Date().getUTCFullYear() + 1, `${at}: bad start year ${start}`);
        check(end === null || (Number.isInteger(end) && end >= start), `${at}: end ${end} before start ${start}`);
        check(Array.isArray(points) && points.length >= 1 && points.length <= 8, `${at}: needs 1 to 8 points`);
        for (const pt of Array.isArray(points) ? points : []) check(Array.isArray(pt) && pt.length === 2 && Math.abs(pt[0]) <= 90 && Math.abs(pt[1]) <= 180, `${at}: point outside valid range`);
        check(kind === 0 || kind === 1, `${at}: kind must be 0 or 1`);
        check(Number.isInteger(links) && links >= 0, `${at}: bad sitelink count`);
        const last = end ?? start;
        check(Math.floor(start / 100) * 100 <= Number(c) && Number(c) <= Math.floor(last / 100) * 100, `${at}: sits in the wrong century file`);
      }
      for (const w of file.wars) ids.add(w[0]);
    }
    check(ids.size === index.total, `conflicts: ${ids.size} distinct wars, index says ${index.total}`);
    check(gzTotal <= 400 * 1024, `conflicts: ${(gzTotal / 1024).toFixed(0)} KB gzipped in all (limit 400)`);
    console.log(`Conflicts: ${index.total} wars in ${Object.keys(index.centuries).length} century files, ${(gzTotal / 1024).toFixed(0)} KB gzipped in all, largest file ${(maxGz / 1024).toFixed(1)} KB.`);
  }
}

// M6: TV channels. Links only; the site never plays video.
{
  const tv = JSON.parse(await readFile('public/data/tv.json', 'utf8'));
  const allow = JSON.parse(await readFile('data-src/tv-allowlist.json', 'utf8')).entries;
  const bytes = (await readFile('public/data/tv.json')).length;
  check(bytes <= 300 * 1024, `tv.json is ${(bytes / 1024).toFixed(0)} KB (limit 300)`);
  check(/iptv-org/.test(tv.source) && /Unlicense/.test(tv.license), 'tv.json must name iptv-org and its license');
  const allowUrls = new Set(allow.map((a) => a.url));
  let entries = 0;
  for (const [key, list] of Object.entries(tv.countries)) {
    check(countries[key], `tv.json: unknown country key ${key}`);
    check(list.filter((e) => !e.pub).length <= 10, `tv.json ${key}: more than 10 non-allowlisted channels`);
    for (const e of list) {
      entries++;
      check(e.id && e.n, `tv.json ${key}: entry without id or name`);
      check(/^https:\/\/[^\s"'<>]+$/.test(e.u ?? ''), `tv.json ${key} ${e.id}: link must be https (${e.u})`);
      if (e.pub) check(allowUrls.has(e.u), `tv.json ${key} ${e.id}: marked public broadcaster but not in the allowlist`);
    }
  }
  for (const a of allow) {
    check(/^https:\/\//.test(a.url), `tv-allowlist ${a.channel}: url must be https`);
    check(a.verifiedByHand === null || /^\d{4}-\d{2}-\d{2}$/.test(a.verifiedByHand), `tv-allowlist ${a.channel}: verifiedByHand must be null or YYYY-MM-DD`);
  }
  const verified = new Set(allow.filter((a) => a.verifiedByHand).map((a) => a.country));
  console.log(`TV: ${entries} channels in ${Object.keys(tv.countries).length} countries, ${(bytes / 1024).toFixed(0)} KB; public broadcasters in ${new Set(allow.map((a) => a.country)).size} countries, verified by hand in ${verified.size} (PLAN M6 asks for 50).`);
}

// M6/M8: players exist only in public/src/player.js, and only for verified entries.
// (Changed 2026-12-12 for M8, was: "no video player anywhere in the site or the scripts".)
{
  const files = [...uiFiles, ...codeFiles].filter((f) => f !== 'public/src/player.js');
  const playerHits = [];
  for (const f of new Set(files)) {
    const t = await readFile(f, 'utf8');
    if (/<\s*(video|iframe)\b|createElement\(\s*['"](video|iframe)['"]|\bhls(\.min)?\.js\b|\bHls\s*\(|\.m3u8\b/i.test(t)) playerHits.push(f);
  }
  check(playerHits.length === 0, `A video/iframe/HLS player appears outside public/src/player.js: ${playerHits.join(', ')}`);
  const player = await readFile('public/src/player.js', 'utf8');
  const iframeOrigins = [...player.matchAll(/https:\/\/[a-z0-9.-]+\/[a-z]*/gi)].map((m) => m[0]);
  check(iframeOrigins.every((u) => u === 'https://www.youtube-nocookie.com/embed'), `player.js may only embed https://www.youtube-nocookie.com/embed/, found: ${iframeOrigins.join(', ')}`);
  check(!/\bhls(\.min)?\.js\b|\bHls\s*\(|<script/i.test(player), 'player.js must not load a player library (PLAN M8: pin, vendor and license-check one first)');
  check(!/autoplay/i.test(player), 'player.js must not autoplay');
}

// M8: tv-embeds.json is exactly a fresh build of data-src/tv-embeds.json, and every entry
// on the site has a proof page and an owner verification date.
{
  const { build } = await import('./build-tv-embeds.mjs');
  const src = JSON.parse(await readFile('data-src/tv-embeds.json', 'utf8'));
  const idx = JSON.parse(await readFile('public/data/country-index.json', 'utf8'));
  const { data, dropped } = build(src, new Set(Object.keys(idx.countries)));
  const shipped = await readFile('public/data/tv-embeds.json', 'utf8');
  check(shipped === `${JSON.stringify(data, null, 1)}\n`, 'public/data/tv-embeds.json does not match a fresh build: run node scripts/build-tv-embeds.mjs');
  const all = Object.values(JSON.parse(shipped).countries).flat();
  check(all.every((e) => /^https:/.test(e.proof) && /^\d{4}-\d{2}-\d{2}$/.test(e.verified)), 'tv-embeds.json has an entry without a proof page or verification date');
  const t2 = all.filter((e) => e.tier === 2).length;
  console.log(`Live TV: ${all.length} verified entries (${t2} YouTube, ${all.length - t2} streams), ${dropped.length} dropped as unverified or invalid (PLAN M8 asks for 10 YouTube).`);
}

// Cloudflare _headers: "*" matches "/" too, and overlapping rules join Cache-Control values
// with a comma. Every deployed data file must match exactly one Cache-Control rule.
{
  const rules = [];
  let cur = null;
  for (const line of (await readFile('public/_headers', 'utf8')).split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { path: line.trim(), cache: false }; rules.push(cur); } else if (/^\s+Cache-Control:/i.test(line) && cur) cur.cache = true;
  }
  const toRe = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  const cacheRules = rules.filter((r) => r.cache).map((r) => ({ ...r, re: toRe(r.path) }));
  const samples = ['/data/topics.json', '/data/lessons.json', '/data/conflicts/1900.json', '/data/tv-embeds.json', '/data/countries.json', '/data/country-index.json', '/data/countries-50m.json', '/data/history-index.json', '/data/leaders.json', '/data/wars.json', '/data/tv.json',
    `/${hist.folder.replace(/^\/?/, '')}/world_600.json`, '/data/news/index.json', '/data/news/DEU.json', '/vendor/globe.gl-2.46.2.min.js'];
  for (const s of samples) {
    const hits = cacheRules.filter((r) => r.re.test(s)).map((r) => r.path);
    check(hits.length === 1, `_headers: ${s} matches ${hits.length} Cache-Control rules (${hits.join(', ')}); must be exactly 1`);
  }
}

const size = (p) => readFile(p).then((b) => gzipSync(b).length);
const total = (await Promise.all([
  'public/index.html', ...uiFiles.filter((f) => f.startsWith('public/src/') && !f.endsWith('player.js')),
  'public/data/countries.json', 'public/data/leaders.json', 'public/data/wars.json',
  'public/vendor/globe.gl-2.46.2.min.js', 'public/data/countries-50m.json', 'public/data/country-index.json', 'public/data/history-index.json',
].map(size))).reduce((a, b) => a + b, 0);
console.log(`Initial page weight: ${(total / 1024 / 1024).toFixed(2)} MB gzipped (limit 1.5)`);
check(total <= 1.5 * 1024 * 1024, 'Initial page weight over 1.5 MB gzipped');

console.log(`${geo.features.length} features checked.`);
if (errors.length) { console.error('FAILED:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('All data checks passed.');
