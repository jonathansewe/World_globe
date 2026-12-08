// Fetches current heads of state and government from Wikidata and writes
// public/data/leaders.json. Runs in a GitHub Action (.github/workflows/refresh-leaders.yml),
// not in the browser: browsers can't set the User-Agent that Wikidata asks for.
//
// Usage: node scripts/fetch-leaders.mjs
//
// The output has no fetch timestamp on purpose: if nobody changed office, the file is
// byte-for-byte identical and the Action opens no pull request.

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WDQS_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'public/data/country-index.json');
const OUT = join(ROOT, 'public/data/leaders.json');
const WD = 'http://www.wikidata.org/entity/';
const PREFERRED = 'http://wikiba.se/ontology#PreferredRank';

// One row per (country, role, holder statement). Both roles in one query via UNION.
// Deprecated statements are excluded here; end dates, deaths and ranks are judged in
// pickCurrent() so the rules can be unit-tested.
// hint:optimizer "None" makes Blazegraph run the patterns in the written order (countries
// first). Without it, it may start from "?st wikibase:rank ?rank" across all of Wikidata
// and hit the 60-second limit (HTTP 500), which is what the first Action runs did.
export const holdersQuery = (qids) => `
SELECT ?country ?role ?person ?personLabel ?start ?end ?died ?rank ?human WHERE {
  hint:Query hint:optimizer "None" .
  VALUES ?country { ${qids.map((q) => `wd:${q}`).join(' ')} }
  {
    ?country p:P35 ?st . ?st ps:P35 ?person ; wikibase:rank ?rank . BIND("hos" AS ?role)
  } UNION {
    ?country p:P6 ?st . ?st ps:P6 ?person ; wikibase:rank ?rank . BIND("hog" AS ?role)
  }
  FILTER(?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?st pq:P580 ?start }
  OPTIONAL { ?st pq:P582 ?end }
  OPTIONAL { ?person wdt:P570 ?died }
  OPTIONAL { ?person wdt:P31 wd:Q5 . BIND(true AS ?human) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}`;

// English Wikipedia articles of the holders. Kept out of holdersQuery: that join is the
// expensive part, and WDQS answers HTTP 500 when a query runs past its time limit.
export const articlesQuery = (personQids) => `
SELECT ?person ?article WHERE {
  hint:Query hint:optimizer "None" .
  VALUES ?person { ${personQids.map((q) => `wd:${q}`).join(' ')} }
  ?article schema:about ?person ; schema:isPartOf <https://en.wikipedia.org/> .
}`;

// The office titles, e.g. "Federal President of Germany" (P1906) and "Chancellor of Germany" (P1313).
export const officesQuery = (qids) => `
SELECT ?country ?role ?officeLabel WHERE {
  hint:Query hint:optimizer "None" .
  VALUES ?country { ${qids.map((q) => `wd:${q}`).join(' ')} }
  { ?country wdt:P1906 ?office . BIND("hos" AS ?role) }
  UNION
  { ?country wdt:P1313 ?office . BIND("hog" AS ?role) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}`;

const v = (b, k) => b[k]?.value;
const day = (iso) => (iso ? iso.slice(0, 10) : null);

// Decides who currently holds each office, from raw SPARQL bindings. Pure function.
//   bindings: results.bindings of holdersQuery
//   today:    'YYYY-MM-DD'
// Rules, in order:
//   1. A statement whose end date (P582) is today or earlier is a former holder: dropped.
//   2. A holder with a date of death (P570) is dropped and reported: a dead person can't
//      hold office, so the Wikidata entry is stale.
//   3. If any remaining statement for that office has preferred rank, only preferred ones
//      are kept. Wikidata editors mark the current holder this way when former holders
//      are still listed without end dates.
//   4. Several holders are kept (Andorra's co-princes, San Marino's Captains Regent).
// Returns { byQid: { Q183: { hos: [...], hog: [...] } }, dropped: [...] }.
export function pickCurrent(bindings, today) {
  const groups = new Map(); // `${qid}|${role}` -> Map(personQid -> holder)
  const dropped = [];
  for (const b of bindings) {
    const country = v(b, 'country')?.replace(WD, '');
    const role = v(b, 'role');
    const person = v(b, 'person');
    if (!country || !role || !person?.startsWith(WD)) continue; // skips "unknown value" blank nodes
    const qid = person.replace(WD, '');
    const name = v(b, 'personLabel') || qid;
    const end = day(v(b, 'end'));
    if (end && end <= today) continue; // rule 1: former holder (normal, not reported)
    if (v(b, 'died')) { // rule 2
      dropped.push({ country, role, qid, name, reason: `died ${day(v(b, 'died'))}` });
      continue;
    }
    const key = `${country}|${role}`;
    if (!groups.has(key)) groups.set(key, new Map());
    const holders = groups.get(key);
    const prev = holders.get(qid);
    const start = day(v(b, 'start'));
    const holder = {
      qid,
      name,
      start: start && (!prev?.start || start > prev.start) ? start : prev?.start ?? null, // latest term
      ...(end ? { end } : {}),
      preferred: Boolean(prev?.preferred) || v(b, 'rank') === PREFERRED,
      human: Boolean(prev?.human) || v(b, 'human') === 'true',
      wiki: v(b, 'article') || prev?.wiki || null,
    };
    holders.set(qid, holder);
  }

  const byQid = {};
  for (const [key, holders] of groups) {
    const [country, role] = key.split('|');
    let list = [...holders.values()];
    if (list.some((h) => h.preferred)) { // rule 3
      for (const h of list.filter((x) => !x.preferred)) dropped.push({ country, role, qid: h.qid, name: h.name, reason: 'not preferred rank' });
      list = list.filter((h) => h.preferred);
    }
    list.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.name.localeCompare(b.name));
    (byQid[country] ??= {})[role] = list.map(({ preferred, ...h }) => {
      if (!h.wiki) delete h.wiki;
      if (!h.start) delete h.start;
      return h;
    });
  }
  dropped.sort((a, b) => `${a.country}${a.role}${a.qid}`.localeCompare(`${b.country}${b.role}${b.qid}`));
  return { byQid, dropped };
}

// Builds the file the site reads, keyed by the country-index key (ISO3 or ADM0 code).
export function buildLeaders(index, picked, officeBindings) {
  const offices = {};
  for (const b of officeBindings) {
    const q = v(b, 'country')?.replace(WD, '');
    const label = v(b, 'officeLabel');
    if (!q || !label || /^Q\d+$/.test(label)) continue;
    const role = v(b, 'role');
    // Keep one title per office, picked alphabetically so the output is stable.
    const cur = offices[q]?.[role];
    if (!cur || label < cur) (offices[q] ??= {})[role] = label;
  }
  const countries = {};
  for (const key of Object.keys(index.countries).sort()) {
    const qid = index.countries[key].qid;
    if (!qid) continue;
    const p = picked.byQid[qid] ?? {};
    const o = offices[qid] ?? {};
    if (!p.hos?.length && !p.hog?.length) continue;
    countries[key] = {
      qid,
      ...(o.hos ? { hosOffice: o.hos } : {}),
      ...(o.hog ? { hogOffice: o.hog } : {}),
      hos: p.hos ?? [],
      hog: p.hog ?? [],
    };
  }
  return {
    source: 'Wikidata',
    license: 'CC0-1.0',
    url: 'https://www.wikidata.org/',
    note: 'Current holders of the offices of head of state (P35) and head of government (P6). Holders include monarchs and appointed leaders.',
    countries,
  };
}

async function sparql(query) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(WDQS_ENDPOINT, {
        method: 'POST',
        headers: {
          'User-Agent': BOT_USER_AGENT,
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) {
        // WDQS explains most failures in the body (timeout, syntax error, throttling).
        const text = (await res.text()).replace(/\s+/g, ' ');
        const body = text.length > 700 ? `${text.slice(0, 200)} … ${text.slice(-500)}` : text;
        const wait = Number(res.headers.get('retry-after')) || 10 * attempt;
        throw Object.assign(new Error(`HTTP ${res.status}: ${body}`), { wait, retry: res.status === 429 || res.status >= 500 });
      }
      const json = await res.json();
      return json.results?.bindings ?? json; // ASK queries answer { boolean }
    } catch (err) {
      console.error(`  attempt ${attempt}: ${err.message}`);
      if (attempt >= 4 || err.retry === false) throw new Error(`${WDQS_ENDPOINT}: ${err.message}`);
      await new Promise((r) => setTimeout(r, (err.wait ?? 5 * attempt) * 1000));
    }
  }
}

async function main() {
  const index = JSON.parse(await readFile(INDEX, 'utf8'));
  const qids = [...new Set(Object.values(index.countries).map((c) => c.qid).filter(Boolean))].sort();
  const today = new Date().toISOString().slice(0, 10);
  // Connectivity check first, so a blocked or broken endpoint is told apart from a slow query.
  const t0 = Date.now();
  await sparql('ASK { wd:Q183 wdt:P35 ?x }');
  console.log(`WDQS reachable (${Date.now() - t0} ms).`);
  // Batches of 60 countries keep each query well inside WDQS's 60-second limit.
  const holders = [];
  const offices = [];
  for (let i = 0; i < qids.length; i += 60) {
    const batch = qids.slice(i, i + 60);
    holders.push(...(await sparql(holdersQuery(batch))));
    offices.push(...(await sparql(officesQuery(batch))));
    console.log(`Batch ${i / 60 + 1}: ${batch.length} countries, ${holders.length} statements so far`);
  }
  // Attach Wikipedia articles (as an extra binding on each holder row) for the link in the panel.
  const persons = [...new Set(holders.map((b) => v(b, 'person')).filter((u) => u?.startsWith(WD)).map((u) => u.replace(WD, '')))].sort();
  const article = new Map();
  for (let i = 0; i < persons.length; i += 200) {
    for (const b of await sparql(articlesQuery(persons.slice(i, i + 200)))) article.set(v(b, 'person'), v(b, 'article'));
  }
  for (const b of holders) {
    const a = article.get(v(b, 'person'));
    if (a) b.article = { type: 'uri', value: a };
  }
  const picked = pickCurrent(holders, today);
  const out = buildLeaders(index, picked, offices);
  const n = Object.keys(out.countries).length;
  if (n < 180) throw new Error(`Only ${n} countries have a current leader; refusing to overwrite the file`);
  await writeFile(OUT, JSON.stringify(out, null, 1) + '\n');
  console.log(`Wrote ${OUT}: ${n} countries with at least one current holder (${holders.length} statements read).`);
  console.log(`Dropped as stale or superseded (${picked.dropped.length}):`);
  for (const d of picked.dropped) console.log(`  ${d.country} ${d.role} ${d.qid} ${d.name}: ${d.reason}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
