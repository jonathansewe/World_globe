// Builds public/data/wars.json from the curated list in data-src/wars.csv (PLAN.md M3b).
// No network: the output depends only on the CSV, so the validator can rebuild it and
// compare. The network checks (links answer, years agree with Wikidata) are in
// scripts/check-wars.mjs, run on main by .github/workflows/check-wars.yml.
//
// Usage: node scripts/build-wars.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SRC = join(ROOT, 'data-src/wars.csv');
export const OUT = join(ROOT, 'public/data/wars.json');
export const COLUMNS = ['id', 'name', 'start', 'end', 'approx', 'lat', 'lon', 'belligerents', 'wikipedia'];

// Parses the CSV. Lines starting with # are comments (the selection rule lives there).
// Fields never contain commas (checked here), so a plain split is safe.
export function parseWars(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const [header, ...rows] = lines;
  if (header !== COLUMNS.join(',')) throw new Error(`wars.csv header must be: ${COLUMNS.join(',')}`);
  return rows.map((line, i) => {
    const f = line.split(',');
    if (f.length !== COLUMNS.length) throw new Error(`wars.csv data row ${i + 1} (${f[0]}): ${f.length} fields, expected ${COLUMNS.length}; no commas inside fields`);
    const r = Object.fromEntries(COLUMNS.map((c, j) => [c, f[j].trim()]));
    const ongoing = r.end === 'ongoing';
    return {
      id: r.id,
      name: r.name,
      start: r.start === '' ? null : Number(r.start),
      end: ongoing || r.end === '' ? null : Number(r.end),
      ongoing,
      approx: r.approx ? r.approx.split(';').map((s) => s.trim()).filter(Boolean) : [],
      lat: r.lat === '' ? null : Number(r.lat),
      lon: r.lon === '' ? null : Number(r.lon),
      belligerents: r.belligerents.split(';').map((s) => s.trim()).filter(Boolean),
      wikipedia: r.wikipedia,
    };
  });
}

// English Wikipedia article URL for a title, in the form Wikipedia itself uses.
export const wikipediaUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;
// Wikidata's own lookup from a Wikipedia title to its item; it redirects to the Q-id page.
export const wikidataUrl = (title) => `https://www.wikidata.org/wiki/Special:ItemByTitle/enwiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

// Turns parsed rows into what the site loads. Pure function; same input, same output.
export function buildWars(rows) {
  return {
    source: 'Curated list (data-src/wars.csv). Facts only; each war links to English Wikipedia (CC BY-SA 4.0) and Wikidata (CC0).',
    selection: 'Wars with their own English Wikipedia article that created, destroyed or moved the border of a large state, empire or dynasty, spread across periods and continents. No casualty threshold.',
    point: 'Each marker is one representative point where fighting centred, not the area of the war.',
    wars: rows.map(({ wikipedia, ...w }) => ({
      ...w,
      sources: [
        { label: 'Wikipedia', url: wikipediaUrl(wikipedia) },
        { label: 'Wikidata', url: wikidataUrl(wikipedia) },
      ],
    })),
  };
}

export const serialize = (data) => `${JSON.stringify(data, null, 1)}\n`;

async function main() {
  const data = buildWars(parseWars(await readFile(SRC, 'utf8')));
  await writeFile(OUT, serialize(data));
  console.log(`Wrote ${OUT}: ${data.wars.length} wars.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
