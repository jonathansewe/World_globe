// node scripts/smoke-atlas.mjs [--public] checks the local public/ tree over
// loopback or compares the configured public origin to this checkout. GET only.
// Prints diagnostics to stdout/stderr and exits nonzero on the first discrepancy.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { SITE_URL } from '../public/src/config.js';
import { usableArticles } from '../public/src/news.js';
import { validateTopics } from '../public/src/topics.js';
import { startServer } from '../tests/server.mjs';

export async function smoke(origin, get = fetch) {
  async function load(path, mime, pin = true) {
    const target = path || 'index.html';
    let res, body;
    try {
      const request = { credentials: 'omit', signal: AbortSignal.timeout(15000), redirect: 'error' };
      const teacher = path === 'teacher.html';
      res = await get(new URL(path, origin), teacher ? { ...request, redirect: 'manual' } : request);
      // Static hosts may canonicalize /teacher.html. Never follow an arbitrary Location.
      if (teacher && [301, 302, 307, 308].includes(res.status)) {
        const canonical = new URL('teacher', origin);
        if (new URL(res.headers.get('location') || '', origin).href !== canonical.href) {
          throw Error('unexpected redirect');
        }
        res = await get(canonical, request);
      }
      if (res.status !== 200) throw Error('HTTP ' + res.status);
      if (!mime.test(res.headers.get('content-type') || '')) throw Error('unexpected content type');
      body = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      throw Error('HOST ' + target + ' · ' + err.message);
    }
    if (pin && !body.equals(await readFile('public/' + target))) {
      throw Error('VERSION ' + target + ' differs from this checkout');
    }
    return body.toString();
  }
  async function json(path, pin = true) {
    const body = await load('data/' + path + '.json', /^application\/json\b/i, pin);
    try { return JSON.parse(body); } catch { throw Error('DATA invalid JSON in ' + path); }
  }

  const root = await load('', /^text\/html\b/i);
  if (!root.includes('id="topic"') || !root.includes('src="src/main.js"')) throw Error('VERSION missing atlas entry point');
  for (const file of ['main', 'classroom', 'topics', 'news', 'config', 'player']) {
    await load('src/' + file + '.js', /^(application|text)\/javascript\b/i);
  }
  await load('vendor/globe.gl-2.46.2.min.js', /^(application|text)\/javascript\b/i);
  await load('src/style.css', /^text\/css\b/i);
  if (root.includes('href="teacher.html"')) {
    await load('teacher.html', /^text\/html\b/i);
    await load('src/teacher.js', /^(application|text)\/javascript\b/i);
  }
  const map = await json('countries-50m');
  const indexByCountry = await json('country-index');
  const history = await json('history-index');
  if (!map?.features?.length || !indexByCountry?.countries?.DEU ||
      !/^data\/history\/[a-zA-Z0-9_-]+$/.test(history?.folder) || !history.years?.includes(1914)) {
    throw Error('DATA invalid map index');
  }
  const past = await json(history.folder.slice('data/'.length) + '/world_1914');
  if (!past?.features?.length) throw Error('DATA empty historical map');
  const catalog = await json('topics');
  try { validateTopics(catalog?.topics); } catch { throw Error('DATA invalid topics'); }
  const lessons = (await json('lessons'))?.lessons;
  if (!Array.isArray(lessons) || !lessons.length || lessons.some((l) => !l?.prompt || !l.text)) {
    throw Error('DATA invalid lessons');
  }
  // Scheduled data may be newer than the code. Check one declared file for consistency.
  const index = await json('news/index', false);
  const counts = index?.counts;
  if (!Number.isFinite(Date.parse(index?.fetched)) || !counts || Array.isArray(counts) ||
      !Object.keys(counts).length || Object.entries(counts).some(([key, n]) =>
        !/^[A-Z]{3}$/.test(key) || !Number.isInteger(n) || n < 0 || n > 20)) {
    throw Error('DATA invalid news index');
  }
  for (const [field, entries] of Object.entries({ attempts: index.attempts, emptyAt: index.emptyAt, failed: index.failed })) {
    // Earlier collections did not publish per-country attempt or empty timestamps.
    if (entries === undefined) continue;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) ||
        Object.entries(entries).some(([key, value]) => !/^[A-Z]{3}$/.test(key) ||
          typeof value !== 'string' || !value.trim() ||
          (field !== 'failed' && !Number.isFinite(Date.parse(value))) ||
          (field === 'emptyAt' && counts[key] !== 0))) throw Error('DATA invalid news ' + field);
  }
  const keys = Object.keys(counts).sort();
  const sample = keys.find((key) => counts[key] > 0) || keys[0];
  const file = await json('news/' + sample, false);
  if (file?.key !== sample || !Array.isArray(file.articles) ||
      (index.emptyAt?.[sample] ? 0 : usableArticles(file.articles).length) !== counts[sample]) {
    throw Error('DATA inconsistent news sample ' + sample);
  }
  return { topics: catalog.topics.length, lessons: lessons.length, runStarted: index.fetched,
    files: keys.length, reportedFailures: Object.keys(index.failed || {}).length, sample };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--public')) throw Error('Expected no arguments or --public');
  const server = args.length ? null : await startServer();
  try {
    const origin = server?.url ?? SITE_URL + '/';
    console.log('PASS static sample', origin, await smoke(origin));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    server?.stop();
  }
}
