// Counts how many wars and armed conflicts Wikidata holds, and how many have the fields the
// wars layer would need (a start date, a place, an English Wikipedia article). It only
// COUNTS: it writes no data into public/ and changes nothing on the site. The numbers
// decide whether a bigger "all recorded conflicts" layer is realistic (PLAN.md M3b notes).
//
// Usage: node scripts/count-conflicts.mjs   (needs network; runs in the count-conflicts Action)
// Output: a Markdown report on stdout, also appended to $GITHUB_STEP_SUMMARY when set.
//
// Each count is its own query so one timeout can't hide the rest. A failed count is shown
// as "failed: <reason>", never as 0.

import { appendFile } from 'node:fs/promises';
import { WDQS_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';

// Wikidata classes. Subclasses are included through wdt:P279*.
export const CLASSES = { war: 'Q198', 'armed conflict': 'Q350604' };

const isConflict = (cls) => `?w wdt:P31 ?t . ?t wdt:P279* wd:${cls} .`;
const hasStart = '?w wdt:P580 ?s . FILTER(YEAR(?s) >= 600)'; // the slider starts in 600
const hasPlace = '{ ?w wdt:P625 ?c } UNION { ?w wdt:P276 ?c } UNION { ?w wdt:P17 ?c }';
const hasEnwiki = '?art schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> .';
const count = (body) => `SELECT (COUNT(DISTINCT ?w) AS ?n) WHERE { ${body} }`;

// Pure: the list of { label, query } for one class. Unit-tested without network.
export function queriesFor(cls) {
  const c = isConflict(cls);
  return [
    { label: 'all items', query: count(c) },
    { label: 'with a start date from 600 on', query: count(`${c} ${hasStart}`) },
    { label: 'with a start date and exact coordinates (P625)', query: count(`${c} ${hasStart} ?w wdt:P625 ?co .`) },
    { label: 'with a start date and any place (P625, P276 or P17)', query: count(`${c} ${hasStart} ${hasPlace}`) },
    { label: 'with a start date and an English Wikipedia article', query: count(`${c} ${hasStart} ${hasEnwiki}`) },
    { label: 'with a start date, a place and an English Wikipedia article', query: count(`${c} ${hasStart} ${hasPlace} ${hasEnwiki}`) },
  ];
}

// Pure: wars with a start date and an English article, grouped by century of the start year.
export const centuryQuery = (cls) => `SELECT ?century (COUNT(DISTINCT ?w) AS ?n) WHERE { ${isConflict(cls)} ${hasStart} ${hasEnwiki} BIND(FLOOR(YEAR(?s) / 100) AS ?century) } GROUP BY ?century ORDER BY ?century`;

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
        const text = (await res.text()).replace(/\s+/g, ' ').slice(0, 300);
        throw Object.assign(new Error(`HTTP ${res.status}: ${text}`), { retry: res.status === 429 || res.status >= 500, wait: Number(res.headers.get('retry-after')) || 10 * attempt });
      }
      return (await res.json()).results.bindings;
    } catch (err) {
      if (attempt >= 3 || err.retry === false) throw err;
      await new Promise((r) => setTimeout(r, (err.wait ?? 5 * attempt) * 1000));
    }
  }
}

const fmt = (n) => Number(n).toLocaleString('en-US');

async function main() {
  const lines = [`# Wikidata conflict counts (${new Date().toISOString().slice(0, 10)})`, '', 'Counts only. Nothing here changes the site.', ''];
  for (const [name, cls] of Object.entries(CLASSES)) {
    lines.push(`## ${name} (${cls} and its subclasses)`, '', '| Filter | Items |', '|---|---|');
    for (const { label, query } of queriesFor(cls)) {
      try {
        const rows = await sparql(query);
        lines.push(`| ${label} | ${fmt(rows[0].n.value)} |`);
      } catch (err) {
        lines.push(`| ${label} | failed: ${String(err.message).slice(0, 120).replace(/\|/g, '/')} |`);
      }
      await new Promise((r) => setTimeout(r, 2000)); // be polite to WDQS
    }
    lines.push('', `By century of the start year (start date and English article only):`, '', '| Century | Items |', '|---|---|');
    try {
      for (const row of await sparql(centuryQuery(cls))) lines.push(`| ${Number(row.century.value) * 100}s | ${fmt(row.n.value)} |`);
    } catch (err) {
      lines.push(`| all | failed: ${String(err.message).slice(0, 120).replace(/\|/g, '/')} |`);
    }
    lines.push('');
  }
  const report = lines.join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) await main();
