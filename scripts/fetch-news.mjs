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

import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isUsableArticle, usableArticles } from '../public/src/news.js';
import { GDELT_DOC_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'public/data/country-index.json');
const OUT_DIR = join(ROOT, 'public/data/news');
export const MAX_ARTICLES = 20;
export const MIN_GAP_MS = 5500; // GDELT asks for at most one request every 5 seconds
// The run stops starting new countries after this long and keeps what it has, so a slow GDELT
// can't push the job past its time limit and lose everything (the workflow allows 50 minutes).
export const BUDGET_MS = Number(process.env.NEWS_BUDGET_MIN ?? 35) * 60_000;

// Countries never collected come first, then the oldest files: every run moves the data
// forward, and a run that is cut short still leaves the stalest countries for the next one.
export const stalestFirst = (keys, fetchedAt) => [...keys].sort((a, b) => {
  const fa = fetchedAt[a] ?? '';
  const fb = fetchedAt[b] ?? '';
  return fa < fb ? -1 : fa > fb ? 1 : a < b ? -1 : 1;
});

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
  const iso = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
  return iso && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().replace('.000Z', 'Z') === iso ? iso : null;
};

const normTitle = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function fromGdelt(a) {
  return {
    title: typeof a?.title === 'string' ? a.title.replace(/\s+/g, ' ').trim() : '',
    url: a?.url,
    domain: typeof a?.domain === 'string' ? a.domain.trim() : '',
    lang: a?.language ?? '',
    seen: typeof a?.seendate === 'string' ? parseSeen(a.seendate) : null,
  };
}

// Turns GDELT article lists into what the site shows. Pure function.
// Keeps only usable HTTPS links with a title and a valid date, de-duplicates by URL and by
// title (wire stories are republished under many URLs), newest first, at most 20.
export function cleanArticles(lists) {
  const seenUrl = new Set();
  const seenTitle = new Set();
  const out = [];
  const all = usableArticles(lists.flat().map(fromGdelt));
  all.sort((a, b) => b.seen.localeCompare(a.seen));
  for (const a of all) {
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
      if (res.status === 429 || (!text.trimStart().startsWith('{') && /limit requests/i.test(text))) throw Object.assign(new Error('rate limited'), { rateLimited: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (res.status === 200 && !text.trim()) return []; // GDELT answers an empty body when nothing matched
      let body;
      try { body = JSON.parse(text); } catch { throw new Error(`not JSON: ${text.slice(0, 120)}`); }
      if (!Array.isArray(body?.articles) || body.error) throw new Error('Invalid GDELT article response');
      const valid = body.articles.filter((a) => isUsableArticle(fromGdelt(a)));
      // A nonempty but unusable batch must take the failure path and leave
      // the previous snapshot intact. A real empty array is a successful check.
      if (body.articles.length && !valid.length) throw new Error('Invalid GDELT article response');
      return valid;
    } catch (err) {
      last = err;
      if (attempt < tries) await sleep(err.rateLimited ? 20_000 * attempt : 6_000 * attempt);
    }
  }
  throw last;
}

async function readExisting(key) {
  try {
    return JSON.parse(await readFile(join(OUT_DIR, `${key}.json`), 'utf8'));
  } catch {
    return null;
  }
}

// A confirmed empty window supersedes yesterday's results in the UI. Keep
// yesterday's usable file on disk so an empty response cannot destroy it.
export function shouldRetain(articles, prior) {
  return articles.length === 0 && prior?.articles?.length > 0;
}

async function save(name, value) {
  const path = join(OUT_DIR, name + '.json');
  await writeFile(path + '.tmp', JSON.stringify(value, null, 1) + '\n');
  await rename(path + '.tmp', path);
}

async function main() {
  const startedAt = Date.now();
  const { countries } = JSON.parse(await readFile(INDEX, 'utf8'));
  const only = process.argv.slice(2);
  const keys = Object.keys(countries).sort().filter((k) => !only.length || only.includes(k));
  await mkdir(OUT_DIR, { recursive: true });

  const fetched = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const prior = await readExisting('index');
  const index = {
    ...(only.length ? prior : {}),
    source: 'The GDELT Project, DOC 2.0 API',
    url: 'https://www.gdeltproject.org/',
    terms: 'Free for any use; citation of the GDELT Project and a link to gdeltproject.org required.',
    meaning: 'Recent articles from news outlets based in each country (GDELT sourcecountry), last 24 hours.',
    fetched,
    counts: only.length ? { ...prior?.counts } : {},
    noCode: only.length ? { ...prior?.noCode } : {},
    failed: { ...prior?.failed },
    attempts: { ...prior?.attempts },
    emptyAt: { ...prior?.emptyAt },
  };

  let lastRequest = 0;
  const throttled = async (code) => {
    const wait = lastRequest + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    console.log(`${new Date(lastRequest).toISOString()} sourcecountry:${code}`);
    try { return await gdelt(code); } finally { lastRequest = Date.now(); }
  };

  // Records which sourcecountry form GDELT accepts (PLAN.md M5 check 1): the FIPS code
  // this script uses (GM) against the run-together country name (germany). Only a real
  // answer of "zero articles" for GM stops the run; a rate-limit error says nothing about
  // the format, so the run goes on and the per-country requests will show it.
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
    if (index.sourcecountryCheck.GM === 0) throw new Error('sourcecountry:GM returned no articles; the FIPS form may not be accepted. Not writing files.');
  }

  // Countries GDELT can't tell apart are known up front, so the index is complete even if the
  // run is cut short.
  const withCodes = [];
  for (const key of keys) {
    const c = countries[key];
    if ([c.fips, ...(c.fipsAlt ?? [])].filter(Boolean).length) withCodes.push(key);
    else index.noCode[key] = `GDELT has no separate country code for ${c.name}`;
  }
  const fetchedAt = {};
  for (const key of withCodes) fetchedAt[key] = index.emptyAt[key] ?? (await readExisting(key))?.fetched;
  const queue = stalestFirst(withCodes, fetchedAt);

  let attempted = 0;
  let done = 0;
  for (const key of queue) {
    if (Date.now() - startedAt > BUDGET_MS) {
      console.log(`Time budget reached after ${done} countries; ${queue.length - attempted} left for the next run.`);
      break;
    }
    attempted++;
    const c = countries[key];
    const codes = [c.fips, ...(c.fipsAlt ?? [])].filter(Boolean);
    try {
      const lists = [];
      for (const code of codes) lists.push(await throttled(code));
      const articles = cleanArticles(lists);
      const checkedAt = new Date().toISOString();
      if (shouldRetain(articles, await readExisting(key))) {
        index.emptyAt[key] = checkedAt;
      } else {
        await save(key, { key, codes, fetched: checkedAt, checkedAt, articles });
        delete index.emptyAt[key];
      }
      index.attempts[key] = checkedAt;
      delete index.failed[key];
      done++;
    } catch (err) {
      // Keep the previous file for this country (if any) rather than blanking it.
      index.failed[key] = err.rateLimited ? 'rate limited' : 'fetch failed';
      index.attempts[key] = new Date().toISOString();
      console.error(`  ${key}: ${err.message}`);
    }
  }

  // Nothing worked at all: don't pretend. Anything less is progress and gets saved.
  if (attempted > 0 && done === 0) throw new Error(`All ${attempted} countries failed; writing nothing new.`);

  // The index describes the files on disk (older ones from earlier runs included).
  for (const key of withCodes) {
    const f = await readExisting(key);
    if (f) index.counts[key] = index.emptyAt[key] ? 0 : usableArticles(f.articles).length;
  }
  await save('index', index);
  const withNews = Object.values(index.counts).filter((n) => n > 0).length;
  console.log(`Done: ${done} countries refreshed this run (${Object.keys(index.failed).length} failed), ${Object.keys(index.counts).length} of ${withCodes.length} have a file, ${withNews} have articles, ${Object.keys(index.noCode).length} have no GDELT code.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
