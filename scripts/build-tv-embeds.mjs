// Builds public/data/tv-embeds.json from data-src/tv-embeds.json (PLAN.md M8).
// Only entries that pass every rule reach the site; the rest are listed and dropped.
// No network. Usage: node scripts/build-tv-embeds.mjs [--check]
//   --check: build in memory and print the result without writing (used by the validator).

import { readFile, writeFile } from 'node:fs/promises';

const SRC = 'data-src/tv-embeds.json';
const OUT = 'public/data/tv-embeds.json';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const isHttps = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

// Returns the list of reasons an entry can't be shown; empty means it's fine.
export function problems(e, countryKeys) {
  const p = [];
  if (!e.id || !/^[a-z0-9-]+$/.test(e.id)) p.push('id missing or not lower-case letters, digits and dashes');
  if (!countryKeys.has(e.country)) p.push(`country "${e.country}" is not a join key in country-index.json`);
  if (!e.name) p.push('name missing');
  if (!isHttps(e.proofUrl)) p.push('proofUrl missing or not https');
  if (!DATE.test(e.verifiedByHand ?? '')) p.push('verifiedByHand missing (only the owner sets it)');
  if (e.tier === 2) {
    if (!VIDEO_ID.test(e.youtubeVideoId ?? '') && !CHANNEL_ID.test(e.youtubeChannelId ?? '')) p.push('tier 2 needs youtubeVideoId (11 chars) or youtubeChannelId (UC + 22 chars)');
    if (e.streamUrl) p.push('tier 2 must not have streamUrl');
  } else if (e.tier === 3) {
    if (!isHttps(e.streamUrl)) p.push('tier 3 needs an https streamUrl');
    if (e.youtubeVideoId || e.youtubeChannelId) p.push('tier 3 must not have YouTube ids');
  } else {
    p.push('tier must be 2 or 3');
  }
  return p;
}

export function build(src, countryKeys) {
  const kept = {};
  const dropped = [];
  const seen = new Set();
  for (const e of src.entries ?? []) {
    const p = problems(e, countryKeys);
    if (seen.has(e.id)) p.push('duplicate id');
    seen.add(e.id);
    if (p.length) { dropped.push({ id: e.id ?? '(no id)', problems: p }); continue; }
    const out = { id: e.id, n: e.name, tier: e.tier, proof: e.proofUrl, verified: e.verifiedByHand };
    if (e.channel) out.channel = e.channel;
    if (e.youtubeVideoId) out.yv = e.youtubeVideoId;
    else if (e.youtubeChannelId) out.yc = e.youtubeChannelId;
    if (e.streamUrl) out.stream = e.streamUrl;
    (kept[e.country] ??= []).push(out);
  }
  const countries = {};
  for (const k of Object.keys(kept).sort()) countries[k] = kept[k];
  return {
    data: {
      source: 'data-src/tv-embeds.json, entries verified by hand by the site owner',
      rule: 'Tier 2: official YouTube live stream. Tier 3: free stream published by the broadcaster itself. Each has a proof page on the broadcaster\'s own site.',
      countries,
    },
    dropped,
  };
}

const main = async () => {
  const src = JSON.parse(await readFile(SRC, 'utf8'));
  const index = JSON.parse(await readFile('public/data/country-index.json', 'utf8'));
  const { data, dropped } = build(src, new Set(Object.keys(index.countries)));
  const text = `${JSON.stringify(data, null, 1)}\n`;
  const n = Object.values(data.countries).reduce((a, l) => a + l.length, 0);
  for (const d of dropped) console.log(`Dropped ${d.id}: ${d.problems.join('; ')}`);
  console.log(`TV embeds: ${n} shown, ${dropped.length} dropped.`);
  if (process.argv.includes('--check')) process.stdout.write(text);
  else await writeFile(OUT, text);
};
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
