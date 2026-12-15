// Fetches wars from Wikidata (CC0) and writes century files under public/data/conflicts/.
// These feed the off-by-default "All recorded wars" layer (PLAN.md M9). Runs in a GitHub
// Action (.github/workflows/refresh-conflicts.yml), not in the browser.
//
// Usage: node scripts/fetch-conflicts.mjs
//
// What is kept: Wikidata items that are a war (Q198 or a subclass), with a start date from
// the year 600 on, an English Wikipedia article and a place. Battles and other armed
// conflicts are NOT included (owner decision 2026-12-12: wars first, battles later).
// The curated wars in data-src/wars.csv are left out here so nothing shows twice.
//
// Places: only a few items have exact coordinates (P625). For the rest the point is the
// centre of the item's location or country (P276, P17), and the record says so (kind 1).
// The output has no fetch timestamp on purpose, so an unchanged Wikidata gives an identical
// file and the Action opens no pull request.

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WDQS_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';
import { parseWars } from './build-wars.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public/data/conflicts');
export const FIRST_YEAR = 600;
export const CENTURY = 100;

// One row per war. Coordinates and place coordinates are joined with "|" so a war with several
// places is still one row. The window keeps each query well inside WDQS's 60-second limit.
export const warsQuery = (fromYear, toYear) => `
SELECT ?w ?title ?links (MIN(?s) AS ?start) (MAX(?e) AS ?end)
  (GROUP_CONCAT(DISTINCT STR(?co); separator="|") AS ?coords)
  (GROUP_CONCAT(DISTINCT STR(?pc); separator="|") AS ?placeCoords)
WHERE {
  ?w wdt:P31 ?t . ?t wdt:P279* wd:Q198 .
  ?w wdt:P580 ?s . FILTER(YEAR(?s) >= ${fromYear} && YEAR(?s) < ${toYear})
  ?art schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
  ?w wikibase:sitelinks ?links .
  OPTIONAL { ?w wdt:P582 ?e }
  OPTIONAL { ?w wdt:P625 ?co }
  OPTIONAL { ?w wdt:P276|wdt:P17 ?pl . ?pl wdt:P625 ?pc }
} GROUP BY ?w ?title ?links`;

// "Point(lon lat)" -> { lat, lon } or null.
export function parsePoint(wkt) {
  const m = /^Point\(\s*(-?[\d.]+(?:e-?\d+)?)\s+(-?[\d.]+(?:e-?\d+)?)\s*\)$/i.exec(String(wkt ?? '').trim());
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

// The centre of several points, computed on the sphere so 179°E and 179°W don't average to 0°.
export function sphericalMean(points) {
  if (points.length === 1) return points[0];
  let x = 0, y = 0, z = 0;
  for (const { lat, lon } of points) {
    const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
    x += Math.cos(la) * Math.cos(lo); y += Math.cos(la) * Math.sin(lo); z += Math.sin(la);
  }
  const n = points.length;
  x /= n; y /= n; z /= n;
  return { lat: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI, lon: (Math.atan2(y, x) * 180) / Math.PI };
}

const yearOf = (iso) => {
  const m = /^(-?\d{4,})-/.exec(String(iso ?? ''));
  return m ? Number(m[1]) : null;
};
const round2 = (n) => Math.round(n * 100) / 100;
const splitPoints = (s) => String(s ?? '').split('|').map(parsePoint).filter(Boolean);

// Pure: SPARQL result rows -> { records, report }. A record is
// [qidNumber, title, startYear, endYear|null, lat, lon, kind, sitelinks]; kind 0 = the war's own
// coordinates, 1 = centre of its location or country (approximate).
export function buildConflicts(rows, { curatedTitles = new Set() } = {}) {
  const report = { noPlace: 0, curated: 0, badEnd: 0, badStart: 0, duplicate: 0 };
  const byQid = new Map();
  for (const r of rows) {
    const qid = Number(/Q(\d+)$/.exec(r.w)?.[1]);
    const title = String(r.title ?? '').trim();
    const start = yearOf(r.start);
    if (!qid || !title) continue;
    if (start === null || start < FIRST_YEAR) { report.badStart++; continue; }
    if (curatedTitles.has(title)) { report.curated++; continue; }
    let end = yearOf(r.end);
    if (end !== null && end < start) { report.badEnd++; end = null; }
    const own = splitPoints(r.coords);
    const near = splitPoints(r.placeCoords);
    const kind = own.length ? 0 : 1;
    const pts = own.length ? own : near;
    if (!pts.length) { report.noPlace++; continue; }
    const c = sphericalMean(pts);
    const rec = [qid, title, start, end, round2(c.lat), round2(c.lon), kind, Number(r.links) || 0];
    if (byQid.has(qid)) { report.duplicate++; continue; }
    byQid.set(qid, rec);
  }
  const records = [...byQid.values()].sort((a, b) => a[2] - b[2] || b[7] - a[7] || a[0] - b[0]);
  return { records, report };
}

// A war belongs to every century it overlaps; an unknown end counts as the start year.
export function splitByCentury(records) {
  const out = new Map();
  for (const rec of records) {
    const last = rec[3] ?? rec[2];
    for (let c = Math.floor(rec[2] / CENTURY) * CENTURY; c <= Math.floor(last / CENTURY) * CENTURY; c += CENTURY) {
      if (!out.has(c)) out.set(c, []);
      out.get(c).push(rec);
    }
  }
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}

async function sparql(query) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(WDQS_ENDPOINT, {
        method: 'POST',
        headers: { 'User-Agent': BOT_USER_AGENT, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) {
        const text = (await res.text()).replace(/\s+/g, ' ').slice(0, 400);
        throw Object.assign(new Error(`HTTP ${res.status}: ${text}`), { retry: res.status === 429 || res.status >= 500, wait: Number(res.headers.get('retry-after')) || 10 * attempt });
      }
      return (await res.json()).results.bindings;
    } catch (err) {
      console.error(`  attempt ${attempt}: ${err.message}`);
      if (attempt >= 4 || err.retry === false) throw new Error(`${WDQS_ENDPOINT}: ${err.message}`);
      await new Promise((r) => setTimeout(r, (err.wait ?? 5 * attempt) * 1000));
    }
  }
}

const flat = (b) => ({ w: b.w?.value, title: b.title?.value, links: b.links?.value, start: b.start?.value, end: b.end?.value, coords: b.coords?.value, placeCoords: b.placeCoords?.value });

async function main() {
  const curated = parseWars(await readFile(join(ROOT, 'data-src/wars.csv'), 'utf8'));
  const curatedTitles = new Set(curated.map((w) => w.wikipedia));
  const thisYear = new Date().getUTCFullYear();
  const rows = [];
  for (let from = FIRST_YEAR; from <= thisYear; from += CENTURY) {
    const to = Math.min(from + CENTURY, thisYear + 1);
    const got = (await sparql(warsQuery(from, to))).map(flat);
    console.log(`${from}-${to - 1}: ${got.length} rows`);
    rows.push(...got);
    await new Promise((r) => setTimeout(r, 3000)); // be polite to WDQS
  }
  const { records, report } = buildConflicts(rows, { curatedTitles });
  console.log(`Kept ${records.length} wars. Dropped: ${report.noPlace} without a place, ${report.curated} already curated, ${report.badStart} without a usable start; ${report.badEnd} end dates before the start were cleared; ${report.duplicate} duplicates.`);
  if (records.length < 500) throw new Error(`Only ${records.length} wars: far fewer than the ~1,300 the count showed. Not writing files.`);

  const chunks = splitByCentury(records);
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });
  const centuries = {};
  for (const [c, recs] of chunks) {
    await writeFile(join(OUT_DIR, `${c}.json`), `${JSON.stringify({ century: c, fields: FIELDS, wars: recs })}\n`);
    centuries[c] = recs.length;
  }
  const index = {
    source: 'Wikidata (wars with a start date, an English Wikipedia article and a place; no battles)',
    url: 'https://www.wikidata.org/',
    license: 'CC0-1.0',
    note: 'Machine-collected. Places are approximate: the centre of the war\'s location or country, unless kind is 0.',
    fields: FIELDS,
    total: records.length,
    centuries,
  };
  await writeFile(join(OUT_DIR, 'index.json'), `${JSON.stringify(index, null, 1)}\n`);
  console.log(`Wrote ${chunks.size} century files.`);
}

export const FIELDS = ['qid', 'title', 'start', 'end', 'lat', 'lon', 'kind', 'links'];

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) await main();
