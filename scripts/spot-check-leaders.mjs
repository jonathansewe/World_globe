// M4 acceptance check: compares leaders.json with 10 governments' official websites.
// For each office it downloads the official page and looks for the holder's surname
// (accents and case ignored). Runs in the refresh Action, which has network access.
//
// Usage: node scripts/spot-check-leaders.mjs
// Prints a Markdown table (also appended to $GITHUB_STEP_SUMMARY when set).
// Exit code 1 if any office is a MISMATCH. An UNREACHABLE page (bot protection,
// timeout) is reported as such and is not counted as a pass.

import { readFile, appendFile } from 'node:fs/promises';
import { BOT_USER_AGENT } from '../public/src/config.js';

// Official government pages that name the current office holder. Chosen across
// continents and government types (presidential, parliamentary, monarchy).
const CHECKS = [
  { key: 'DEU', role: 'hos', url: 'https://www.bundespraesident.de/EN/Home/home_node.html' },
  { key: 'FRA', role: 'hos', url: 'https://www.elysee.fr/en/' },
  { key: 'GBR', role: 'hog', url: 'https://www.gov.uk/government/ministers/prime-minister' },
  { key: 'USA', role: 'hos', url: 'https://www.whitehouse.gov/administration/' },
  { key: 'IND', role: 'hog', url: 'https://www.pmindia.gov.in/en/' },
  { key: 'JPN', role: 'hog', url: 'https://japan.kantei.go.jp/' },
  { key: 'CAN', role: 'hog', url: 'https://www.pm.gc.ca/en' },
  { key: 'AUS', role: 'hog', url: 'https://www.pm.gov.au/' },
  { key: 'ZAF', role: 'hos', url: 'https://www.thepresidency.gov.za/' },
  { key: 'KEN', role: 'hos', url: 'https://www.president.go.ke/' },
  { key: 'BRA', role: 'hos', url: 'https://www.gov.br/planalto/pt-br' },
  { key: 'MEX', role: 'hos', url: 'https://www.gob.mx/presidencia' },
];
const NEEDED = 10; // the acceptance check asks for 10 countries

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Surname = last word of the label, e.g. "Frank-Walter Steinmeier" -> "steinmeier".
export const surname = (name) => fold(name).split(/\s+/).filter((w) => w.length > 1).at(-1) ?? '';

const { countries } = JSON.parse(await readFile('public/data/leaders.json', 'utf8'));
const date = new Date().toISOString().slice(0, 10);
const rows = [];
for (const c of CHECKS) {
  const holders = countries[c.key]?.[c.role] ?? [];
  const names = holders.map((h) => h.name).join(', ') || '(none in leaders.json)';
  let result;
  try {
    const res = await fetch(c.url, { headers: { 'User-Agent': BOT_USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30_000), redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const page = fold(await res.text());
    result = holders.length && holders.every((h) => page.includes(surname(h.name))) ? 'MATCH' : 'MISMATCH';
  } catch (err) {
    result = `UNREACHABLE (${err.message})`;
  }
  rows.push({ ...c, names, result });
}

const matched = rows.filter((r) => r.result === 'MATCH').length;
const mismatched = rows.filter((r) => r.result === 'MISMATCH');
const md = [
  `### Leaders spot check, ${date}`,
  '',
  '| Country | Office | leaders.json | Official page | Result |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.key} | ${r.role === 'hos' ? 'Head of state' : 'Head of government'} | ${r.names} | ${r.url} | ${r.result} |`),
  '',
  `**${matched} matched** (need ${NEEDED}), ${mismatched.length} mismatched, ${rows.length - matched - mismatched.length} unreachable.`,
  '',
].join('\n');
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
if (mismatched.length) {
  console.error(`MISMATCH for: ${mismatched.map((r) => r.key).join(', ')}. Check Wikidata before merging.`);
  process.exit(1);
}
if (matched < NEEDED) console.warn(`Only ${matched} of ${NEEDED} required matches could be confirmed automatically.`);
