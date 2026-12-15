// Read-only diagnosis: why do some well-known conflicts fail the wars-layer rule?
// Looks up conflicts by English label and prints, for each: classes, dates, places, article,
// and whether the current rule (Q198 subtree, start >= 600, place, English article) takes it.
// Also counts what a wider rule would add, per sitelink threshold. Writes nothing to public/.
// Usage: node scripts/diagnose-conflicts.mjs   (needs network; runs in the diagnose-conflicts Action)
import { appendFile } from 'node:fs/promises';
import { WDQS_ENDPOINT, BOT_USER_AGENT } from '../public/src/config.js';

export const NAMES = ['Gaza war', 'Gaza–Israel conflict', '2023 Israel–Hamas war', 'Gaza War 2008', 'Operation Cast Lead', 'First Intifada', 'Second Intifada', 'Israeli–Palestinian conflict', 'Russo-Ukrainian War', 'Syrian civil war', 'Yemeni civil war', 'Sudanese civil war (2023–present)'];

async function sparql(query) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(WDQS_ENDPOINT, {
        method: 'POST',
        headers: { 'User-Agent': BOT_USER_AGENT, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).replace(/\s+/g, ' ').slice(0, 200)}`);
      return (await res.json()).results.bindings;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 10000 * attempt));
    }
  }
}
const v = (row, k) => row[k]?.value ?? '';
const out = [];
const say = (...s) => { for (const l of s) { out.push(l); console.log(l); } };

async function main() {
  say('# Conflict rule diagnosis', '');
  for (const name of NAMES) {
    try {
      // Step 1: find candidate items by name. Step 2: describe them (kept apart: one query with both timed out).
      const found = await sparql(`SELECT ?item WHERE { SERVICE wikibase:mwapi { bd:serviceParam wikibase:api "EntitySearch" ; wikibase:endpoint "www.wikidata.org" ; mwapi:search "${name}" ; mwapi:language "en" . ?item wikibase:apiOutputItem mwapi:item . } } LIMIT 5`);
      const ids = found.map((r) => r.item.value.split('/').pop());
      if (!ids.length) { say(`## ${name}`, 'no item found by that name', ''); continue; }
      const rows = await sparql(`SELECT ?w (SAMPLE(?cl) AS ?class) (MIN(?s) AS ?start) (MAX(?e) AS ?end) (COUNT(DISTINCT ?co) AS ?coords) (COUNT(DISTINCT ?pl) AS ?places) (SAMPLE(?links) AS ?links) (SAMPLE(?art) AS ?art) (MAX(?isWar) AS ?isWar) (MAX(?isAC) AS ?isAC) WHERE {
        VALUES ?w { ${ids.map((i) => `wd:${i}`).join(" ")} }
        OPTIONAL { ?w wdt:P31 ?t . ?t rdfs:label ?cl FILTER(LANG(?cl)="en") }
        OPTIONAL { ?w wdt:P580 ?s } OPTIONAL { ?w wdt:P582 ?e } OPTIONAL { ?w wdt:P625 ?co } OPTIONAL { ?w wdt:P276|wdt:P17 ?pl }
        OPTIONAL { ?w wikibase:sitelinks ?links }
        OPTIONAL { ?art schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> }
        BIND(EXISTS { ?w wdt:P31/wdt:P279* wd:Q198 } AS ?isWar)
        BIND(EXISTS { ?w wdt:P31/wdt:P279* wd:Q350604 } AS ?isAC)
      } GROUP BY ?w`);
      say(`## ${name}`, rows.length ? '' : 'no item with that English label', '');
      for (const r of rows) say(`- ${v(r, 'w').split('/').pop()} class=${v(r, 'class')} start=${v(r, 'start').slice(0, 10)} end=${v(r, 'end').slice(0, 10) || 'none'} coords=${v(r, 'coords')} places=${v(r, 'places')} links=${v(r, 'links')} enwiki=${v(r, 'art') ? 'yes' : 'NO'} inWarClass=${v(r, 'isWar')} inArmedConflictClass=${v(r, 'isAC')}`);
    } catch (err) { say(`## ${name}`, `failed: ${String(err.message).slice(0, 200)}`); }
    say();
    await new Promise((r) => setTimeout(r, 2000));
  }
  // What would a wider rule add? Armed conflicts (not battles, not already wars) by sitelink threshold.
  say('## Wider rule: armed conflicts that are not wars and not battles', '', '| Min sitelinks | Items (start >= 600, English article, a place) |', '|---|---|');
  for (const min of [10, 20, 30, 50]) {
    try {
      const rows = await sparql(`SELECT (COUNT(DISTINCT ?w) AS ?n) WHERE {
        ?w wdt:P31 ?t . ?t wdt:P279* wd:Q350604 .
        FILTER NOT EXISTS { ?w wdt:P31 ?t2 . ?t2 wdt:P279* wd:Q198 }
        FILTER NOT EXISTS { ?w wdt:P31 ?t3 . ?t3 wdt:P279* wd:Q178561 }
        ?w wdt:P580 ?s . FILTER(YEAR(?s) >= 600)
        ?w wikibase:sitelinks ?links . FILTER(?links >= ${min})
        { ?w wdt:P625 ?c } UNION { ?w wdt:P276 ?c } UNION { ?w wdt:P17 ?c }
        ?art schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> . }`);
      say(`| ${min} | ${v(rows[0], 'n')} |`);
    } catch (err) { say(`| ${min} | failed: ${String(err.message).slice(0, 120).replace(/\|/g, '/')} |`); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
