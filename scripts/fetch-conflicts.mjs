// Fetches wars from Wikidata (CC0) and writes century files under public/data/conflicts/.
// These feed the off-by-default "All recorded wars" layer (PLAN.md M9). Runs in a GitHub
// Action (.github/workflows/refresh-conflicts.yml), not in the browser.
//
// Usage: node scripts/fetch-conflicts.mjs
//
// What is kept: Wikidata items that are a war (Q198 or a subclass), with a start date from
// the year 600 on, an English Wikipedia article and a place. Battles are NOT included (owner
// decision 2026-12-12: wars first, battles later). Other armed conflicts that are not wars (the
// Intifadas, for example) are included when they have MIN_LINKS_OTHER or more language editions.
// The curated wars in data-src/wars.csv are left out here so nothing shows twice.
//
// Places: only a few items have exact coordinates (P625). For the rest the points are the
// centres of the item's locations and countries (P276, P17), one point each, and the record
// says so (kind 1). A war that involves several countries keeps one point per country (up
// to MAX_POINTS) instead of an average, which could land in the middle of nowhere.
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

// Wars (Q198) come in at any size. Other armed conflicts (class Q350604 but not a war and not a
// battle) come in only with this many Wikipedia language editions; the diagnosis Action counted
// 190 of them at 30, 343 at 20 and 881 at 10. The Intifadas have 54 and 50.
// (No # comments inside the query: it is sent on one line, so a comment would swallow the rest.)
export const MIN_LINKS_OTHER = 30;
// Classes that are not wars even when Wikidata files them under "armed conflict" (owner choice
// 2026-12-15, option 3: filter by type): battle, military operation, military campaign, coup
// d'état, protest, terrorist attack.
export const EXCLUDED_CLASSES = ['Q178561', 'Q645883', 'Q831663', 'Q45382', 'Q273120', 'Q2223653'];

// One row per war. Coordinates and place coordinates are joined with "|" so a war with several
// places is still one row. The window keeps each query well inside WDQS's 60-second limit.
// Two queries share this shape: wars (Q198), and other armed conflicts (see MIN_LINKS_OTHER).
// They are kept apart: one query joining both with UNION returned HTTP 500 from WDQS.
const select = (fromYear, toYear, kindPattern) => `
SELECT ?w ?title ?links (MIN(?s) AS ?start) (MAX(?e) AS ?end)
  (GROUP_CONCAT(DISTINCT STR(?co); separator="|") AS ?coords)
  (GROUP_CONCAT(DISTINCT STR(?pc); separator="|") AS ?placeCoords)
WHERE {
  ${kindPattern}
  ?w wdt:P580 ?s . FILTER(YEAR(?s) >= ${fromYear} && YEAR(?s) < ${toYear})
  ?art schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title .
  ?w wikibase:sitelinks ?links .
  OPTIONAL { ?w wdt:P582 ?e }
  OPTIONAL { ?w wdt:P625 ?co }
  OPTIONAL { ?w wdt:P276|wdt:P17 ?pl . ?pl wdt:P625 ?pc }
} GROUP BY ?w ?title ?links`;

export const warsQuery = (fromYear, toYear) => select(fromYear, toYear, '?w wdt:P31 ?t . ?t wdt:P279* wd:Q198 .');

export const otherConflictsQuery = (fromYear, toYear) => select(fromYear, toYear, `?w wdt:P31 ?t . ?t wdt:P279* wd:Q350604 .
  FILTER NOT EXISTS { ?w wdt:P31 ?tw . ?tw wdt:P279* wd:Q198 }
  ${EXCLUDED_CLASSES.map((c, i) => `FILTER NOT EXISTS { ?w wdt:P31 ?x${i} . ?x${i} wdt:P279* wd:${c} }`).join('\n  ')}
  ?w wikibase:sitelinks ?lk . FILTER(?lk >= ${MIN_LINKS_OTHER})`);

// "Point(lon lat)" -> { lat, lon } or null.
export function parsePoint(wkt) {
  const m = /^Point\(\s*(-?[\d.]+(?:e-?\d+)?)\s+(-?[\d.]+(?:e-?\d+)?)\s*\)$/i.exec(String(wkt ?? '').trim());
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export const MAX_POINTS = 8;

// Distinct points (to 2 decimals, about 1 km), in a fixed order, at most MAX_POINTS.
export function uniquePoints(points) {
  const seen = new Map();
  for (const { lat, lon } of points) {
    const p = [Math.round(lat * 100) / 100, Math.round(lon * 100) / 100];
    seen.set(`${p[0]},${p[1]}`, p);
  }
  const all = [...seen.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { points: all.slice(0, MAX_POINTS), dropped: Math.max(0, all.length - MAX_POINTS) };
}

const yearOf = (iso) => {
  const m = /^(-?\d{4,})-/.exec(String(iso ?? ''));
  return m ? Number(m[1]) : null;
};
const round2 = (n) => Math.round(n * 100) / 100;
const splitPoints = (s) => String(s ?? '').split('|').map(parsePoint).filter(Boolean);

// Pure: SPARQL result rows -> { records, report }. A record is
// [qidNumber, title, startYear, endYear|null, points, kind, sitelinks] where points is a list
// of [lat, lon]; kind 0 = the war's own coordinates, 1 = centres of its locations or
// countries (approximate).
export function buildConflicts(rows, { curatedTitles = new Set() } = {}) {
  const report = { noPlace: 0, curated: 0, badEnd: 0, badStart: 0, duplicate: 0, truncated: 0, multi: 0 };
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
    const { points, dropped } = uniquePoints(pts);
    if (dropped) report.truncated++;
    if (points.length > 1) report.multi++;
    const rec = [qid, title, start, end, points, kind, Number(r.links) || 0];
    if (byQid.has(qid)) { report.duplicate++; continue; }
    byQid.set(qid, rec);
  }
  const records = [...byQid.values()].sort((a, b) => a[2] - b[2] || b[6] - a[6] || a[0] - b[0]);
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
        const full = (await res.text()).replace(/\s+/g, ' ');
        const text = full.length > 700 ? `${full.slice(0, 150)} ... ${full.slice(-500)}` : full; // the cause is at the end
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
    for (const [label, make] of [['wars', warsQuery], ['other conflicts', otherConflictsQuery]]) {
      const got = (await sparql(make(from, to))).map(flat);
      console.log(`${from}-${to - 1} ${label}: ${got.length} rows`);
      rows.push(...got);
      await new Promise((r) => setTimeout(r, 3000)); // be polite to WDQS
    }
  }
  const review = JSON.parse(await readFile(join(ROOT, 'data-src/war-review.json'), 'utf8'));
  const ids = Object.keys(review.retain).map((id) => 'wd:Q' + Number(id));
  const extra = await sparql(select(FIRST_YEAR, thisYear + 1, 'VALUES ?w { ' + ids.join(' ') + ' }'));
  const deferred = new Set(Object.values(review.defer).flat());
  const filtered = rows.concat(extra.map(flat)).filter((r) => !deferred.has(Number(r.w?.split('Q').at(-1))));
  const { records, report } = buildConflicts(filtered, { curatedTitles });
  for (const id of Object.keys(review.retain)) {
    if (!records.some((r) => r[0] === Number(id))) throw new Error('Missing reviewed conflict Q' + id);
  }
  console.log(`Kept ${records.length} wars. Dropped: ${report.noPlace} without a place, ${report.curated} already curated, ${report.badStart} without a usable start; ${report.badEnd} end dates before the start were cleared; ${report.duplicate} duplicates. ${report.multi} wars have several places; ${report.truncated} of them were cut to ${MAX_POINTS} points.`);
  if (records.length < 500) throw new Error(`Only ${records.length} wars: far fewer than the ~1,300 the count showed. Not writing files.`);

  await writeConflicts(records);
}

export async function writeConflicts(records) {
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
    note: 'Machine-collected. Places are approximate: one point per location or country of the war, unless kind is 0 (its own coordinates).',
    fields: FIELDS,
    total: records.length,
    centuries,
  };
  await writeFile(join(OUT_DIR, 'index.json'), `${JSON.stringify(index, null, 1)}\n`);
  console.log(`Wrote ${chunks.size} century files.`);
}

export const FIELDS = ['qid', 'title', 'start', 'end', 'points', 'kind', 'links'];

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) await main();
