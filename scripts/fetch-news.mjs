// Fetches recent headlines per country from the GDELT DOC 2.0 API and writes
// public/data/news/<KEY>.json plus public/data/news/index.json.
// Runs in a scheduled GitHub Action (.github/workflows/refresh-news.yml), not in the
// browser: whether GDELT allows browser requests (CORS) is still untested (PLAN.md M5).
//
// Usage: node scripts/fetch-news.mjs [KEY ...]   (no keys = every country)
//
// "From a country" means the outlet is based there (GDELT's sourcecountry operator),
// not that the story is about it. GDELT uses FIPS 10-4 codes, taken from the
// country index (with the M1 overrides for Norway, Israel, Palestine, South Sudan).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GDELT_DOC_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'public/data/country-index.json');
const OUT_DIR = join(ROOT, 'public/data/news');
export const MAX_ARTICLES = 20;
export const MIN_GAP_MS = 5500; // GDELT asks for at most one request every 5 seconds

export const queryUrl = (code) => `${GDELT_DOC_ENDPOINT}?${new URLSearchParams({
  query: `sourcecountry:${code}`,
  mode: 'artlist',
  format: 'json',
  maxrecords: String(MAX_ARTICLES),
  timespan: '24h',
  sort: 'datedesc',
})}`;

// GDELT's seendate looks like 20261208T101500Z.
export const parseSeen = (s) => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
};

const normTitle = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Turns GDELT article lists into what the site shows. Pure function.
// Keeps only http(s) links with a title and a valid date, de-duplicates by URL and by
// title (wire stories are republished under many URLs), newest first, at most 20.
export function cleanArticles(lists) {
  const seenUrl = new Set();
  const seenTitle = new Set();
  const out = [];
  const all = lists.flat().map((a) => ({
    title: String(a?.title ?? '').replace(/\s+/g, ' ').trim(),
    url: String(a?.url ?? ''),
    domain: String(a?.domain ?? ''),
    lang: String(a?.language ?? ''),
    seen: parseSeen(a?.seendate),
  }));
  all.sort((a, b) => (b.seen ?? '').localeCompare(a.seen ?? ''));
  for (const a of all) {
    if (!a.title || !a.seen || !/^https?:\/\//i.test(a.url)) continue;
    const t = normTitle(a.title);
    if (seenUrl.has(a.url) || seenTitle.has(t)) continue;
    seenUrl.add(a.url);
    seenTitle.add(t);
    out.push(a);
    if (out.length >= MAX_ARTICLES) break;
  }
  return out;
}

// One GDELT request with retries. GDELT reports throttling and bad queries as plain
// text, sometimes with HTTP 200, so the body is checked, not just the status.
// fetchImpl and sleep are injectable for tests/news.test.mjs.
export async function gdelt(code, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 3 } = {}) {
  let last;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetchImpl(queryUrl(code), { headers: { 'User-Agent': BOT_USER_AGENT }, signal: AbortSignal.timeout(60_000) });
      const text = await res.text();
      if (res.status === 429 || /limit requests/i.test(text)) throw Object.assign(new Error('rate limited'), { rateLimited: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!text.trim()) return []; // GDELT answers an empty body when nothing matched
      let body;
      try { body = JSON.parse(text); } catch { throw new Error(`not JSON: ${text.slice(0, 120)}`); }
      return Array.isArray(body.articles) ? body.articles : [];
    } catch (err) {
      last = err;
      if (attempt < tries) await sleep(err.rateLimited ? 20_000 * attempt : 6_000 * attempt);
    }
  }
  throw last;
}

async function main() {
  const { countries } = JSON.parse(await readFile(INDEX, 'utf8'));
  const only = process.argv.slice(2);
  const keys = Object.keys(countries).sort().filter((k) => !only.length || only.includes(k));
  await mkdir(OUT_DIR, { recursive: true });

  const fetched = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const index = {
    source: 'The GDELT Project, DOC 2.0 API',
    url: 'https://www.gdeltproject.org/',
    terms: 'Free for any use; citation of the GDELT Project and a link to gdeltproject.org required.',
    meaning: 'Recent articles from news outlets based in each country (GDELT sourcecountry), last 24 hours.',
    fetched,
    counts: {},
    noCode: {},
    failed: {},
  };

  let lastRequest = 0;
  const throttled = async (code) => {
    const wait = lastRequest + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    console.log(`${new Date(lastRequest).toISOString()} sourcecountry:${code}`);
    return gdelt(code);
  };

  // Records which sourcecountry form GDELT accepts (PLAN.md M5 check 1): the FIPS code
  // this script uses (GM) against the run-together country name (germany).
  if (!only.length) {
    index.sourcecountryCheck = {};
    for (const form of ['GM', 'germany']) {
      try {
        index.sourcecountryCheck[form] = (await throttled(form)).length;
      } catch (err) {
        index.sourcecountryCheck[form] = `error: ${err.message}`;
      }
    }
    console.log(`sourcecountry check: ${JSON.stringify(index.sourcecountryCheck)}`);
    if (!(index.sourcecountryCheck.GM > 0)) throw new Error('sourcecountry:GM returned no articles; the FIPS form may not be accepted. Not writing files.');
  }

  for (const key of keys) {
    const c = countries[key];
    const codes = [c.fips, ...(c.fipsAlt ?? [])].filter(Boolean);
    if (!codes.length) {
      index.noCode[key] = `GDELT has no separate country code for ${c.name}`;
      continue;
    }
    try {
      const lists = [];
      for (const code of codes) lists.push(await throttled(code));
      const articles = cleanArticles(lists);
      index.counts[key] = articles.length;
      await writeFile(join(OUT_DIR, `${key}.json`), JSON.stringify({ key, codes, fetched, articles }, null, 1) + '\n');
    } catch (err) {
      // Keep the previous file for this country (if any) rather than blanking it.
      index.failed[key] = err.message;
      console.error(`  ${key}: ${err.message}`);
    }
  }

  const attempted = keys.length - Object.keys(index.noCode).length;
  const failed = Object.keys(index.failed).length;
  if (failed > attempted * 0.3) throw new Error(`${failed} of ${attempted} countries failed; not writing index.json`);
  if (!only.length) await writeFile(join(OUT_DIR, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  const withNews = Object.values(index.counts).filter((n) => n > 0).length;
  console.log(`Done: ${withNews} of ${attempted} countries have articles, ${failed} failed, ${Object.keys(index.noCode).length} have no GDELT code.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
