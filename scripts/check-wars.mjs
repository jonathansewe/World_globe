// Network checks for the wars layer (PLAN.md M3b). Needs internet, so it runs in GitHub
// Actions: weekly on main (.github/workflows/check-wars.yml) and, without failing the
// run, in pull-request CI so a PR shows the result.
//
// For every war in data-src/wars.csv it:
//   1. resolves the Wikipedia title (following redirects) to the article and its
//      Wikidata item; a missing article or a title that is only a redirect is an error,
//   2. compares the curated years with Wikidata's start (P580) and end (P582) years and
//      lists differences (a report, not an error: the CSV stays the authority),
//   3. requests every source URL in public/data/wars.json and lists any that doesn't
//      end in HTTP 200 (dead links are listed, never dropped).
// Exit code 1 if any article is missing or any link is dead.
//
// Usage: node scripts/check-wars.mjs

import { readFile, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BOT_USER_AGENT } from '../public/src/config.js';
import { SRC, OUT, parseWars } from './build-wars.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { 'User-Agent': BOT_USER_AGENT };

async function getJSON(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 3) throw new Error(`${url}: ${err.message}`);
      await sleep(3000 * attempt);
    }
  }
}

// Wikidata time like "+1337-05-24T00:00:00Z" -> 1337 (negative for BC).
export const yearOf = (time) => {
  const m = /^([+-])(\d+)-/.exec(time ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * Number(m[2]) : null;
};

// Picks the claim to compare: preferred rank first, never deprecated.
export function claimYear(claims) {
  const usable = (claims ?? []).filter((c) => c.rank !== 'deprecated' && c.mainsnak?.datavalue);
  const best = usable.find((c) => c.rank === 'preferred') ?? usable[0];
  return yearOf(best?.mainsnak.datavalue.value.time);
}

// Status of one URL after redirects; GET because some servers refuse HEAD.
async function status(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
      await res.body?.cancel();
      if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(5000 * attempt); continue; }
      return res.status;
    } catch (err) {
      if (attempt >= 3) return `error: ${err.message}`;
      await sleep(3000 * attempt);
    }
  }
}

async function main() {
  const wars = parseWars(await readFile(SRC, 'utf8'));
  const built = JSON.parse(await readFile(OUT, 'utf8'));
  const problems = [];
  const differences = [];

  // 1. Titles -> canonical article + Wikidata item, 50 per request.
  const resolved = new Map();
  for (let i = 0; i < wars.length; i += 50) {
    const titles = wars.slice(i, i + 50).map((w) => w.wikipedia);
    const q = new URLSearchParams({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: titles.join('|'), format: 'json', formatversion: '2' });
    const body = await getJSON(`https://en.wikipedia.org/w/api.php?${q}`);
    const alias = new Map();
    for (const n of body.query.normalized ?? []) alias.set(n.from, n.to);
    const redirected = new Map((body.query.redirects ?? []).map((r) => [r.from, r.to]));
    const pages = new Map(body.query.pages.map((p) => [p.title, p]));
    for (const t of titles) {
      const norm = alias.get(t) ?? t;
      const target = redirected.get(norm) ?? norm;
      const p = pages.get(target);
      resolved.set(t, p && !p.missing ? { title: p.title, qid: p.pageprops?.wikibase_item ?? null, redirectedFrom: redirected.has(norm) ? norm : null } : null);
    }
    await sleep(1000);
  }

  // 2. Wikidata years, 50 items per request.
  const qids = [...new Set([...resolved.values()].map((r) => r?.qid).filter(Boolean))];
  const years = new Map();
  for (let i = 0; i < qids.length; i += 50) {
    const q = new URLSearchParams({ action: 'wbgetentities', ids: qids.slice(i, i + 50).join('|'), props: 'claims', format: 'json' });
    const body = await getJSON(`https://www.wikidata.org/w/api.php?${q}`);
    for (const [id, e] of Object.entries(body.entities)) years.set(id, { start: claimYear(e.claims?.P580), end: claimYear(e.claims?.P582) });
    await sleep(1000);
  }

  const rows = [];
  for (const w of wars) {
    const r = resolved.get(w.wikipedia);
    if (!r) { problems.push(`${w.id}: Wikipedia article "${w.wikipedia}" not found`); continue; }
    if (r.redirectedFrom) problems.push(`${w.id}: "${w.wikipedia}" is a redirect to "${r.title}"; use the article title in data-src/wars.csv`);
    if (!r.qid) { problems.push(`${w.id}: "${r.title}" has no Wikidata item`); continue; }
    const wd = years.get(r.qid) ?? {};
    const note = [];
    if (wd.start !== null && wd.start !== undefined && wd.start !== w.start) note.push(`start ${w.start} here, ${wd.start} on Wikidata`);
    if (w.ongoing && wd.end) note.push(`ongoing here, ended ${wd.end} on Wikidata`);
    else if (!w.ongoing && wd.end !== null && wd.end !== undefined && wd.end !== w.end) note.push(`end ${w.end} here, ${wd.end} on Wikidata`);
    if (!w.ongoing && (wd.end === null || wd.end === undefined)) note.push('no end year on Wikidata');
    if (note.length) differences.push(`${w.id} (${r.qid}): ${note.join('; ')}`);
    rows.push([w.id, r.qid, wd.start ?? '—', wd.end ?? '—']);
  }

  // 3. Every source URL in the built file, one request per second.
  const dead = [];
  let checked = 0;
  for (const w of built.wars) {
    for (const s of w.sources) {
      const st = await status(s.url);
      checked++;
      if (st !== 200) dead.push(`${w.id}: ${s.label} ${s.url} -> ${st}`);
      await sleep(1000);
    }
  }

  const report = [
    '## Wars layer check',
    '',
    `Checked ${checked} source links for ${built.wars.length} wars on ${new Date().toISOString().slice(0, 10)}: **${checked - dead.length} answered HTTP 200**, ${dead.length} did not.`,
    '',
    ...(dead.length ? ['### Dead links', '', ...dead.map((d) => `- ${d}`), ''] : []),
    ...(problems.length ? ['### Problems', '', ...problems.map((d) => `- ${d}`), ''] : []),
    `### Year differences with Wikidata (${differences.length}; review only, the CSV stays the authority)`,
    '',
    ...differences.map((d) => `- ${d}`),
    '',
  ].join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  if (dead.length || problems.length) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
