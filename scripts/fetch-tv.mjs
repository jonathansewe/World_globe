// Builds public/data/tv.json: TV channels per country, linking out to each channel's
// website (PLAN.md M6). The site never plays video; it only links.
//
// Source: the iptv-org database (public domain, Unlicense), read from its CSV files.
// Kept: not NSFW, not on the iptv-org blocklist, not closed, website over https.
// Public broadcasters from data-src/tv-allowlist.json come first in each country; its
// excludeChannels list removes channels the site owner doesn't want to link to.
// At most MAX_PER_COUNTRY channels per country, so the file stays small.
//
// Usage: node scripts/fetch-tv.mjs [folder with channels.csv, blocklist.csv and feeds.csv]
// Without a folder, the CSVs are downloaded from the iptv-org/database repository.

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './lib/csv.mjs';
import { BOT_USER_AGENT } from '../public/src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const IPTV_BASE = 'https://raw.githubusercontent.com/iptv-org/database/master/data';
const OUT = join(ROOT, 'public/data/tv.json');
export const MAX_PER_COUNTRY = 10; // including public broadcasters
export const MAX_BYTES = 300 * 1024;

// iptv-org uses ISO 3166-1 alpha-2 codes, except UK for the United Kingdom. French and
// Dutch overseas regions are part of France and the Netherlands on Natural Earth's map.
export const CODE_ALIASES = { UK: 'GB', GF: 'FR', GP: 'FR', MQ: 'FR', RE: 'FR', YT: 'FR', BQ: 'NL' };

// Category order inside a country: main national channels, then news; shopping and the like never.
export const CATEGORY_RANK = ['public', 'general', 'news', 'legislative', 'culture', 'education', 'documentary', 'kids', 'science', 'business', 'weather', 'sports', 'entertainment', 'series', 'movies', 'music'];

// Why a channel is left out, or null if it may be listed.
export function exclusion(ch, blocked) {
  if (ch.is_nsfw === 'TRUE') return 'nsfw';
  if (blocked.has(ch.id)) return 'blocklist';
  if (ch.closed) return 'closed';
  if (!/^https:\/\//.test(ch.website)) return ch.website ? 'not https' : 'no website';
  return null;
}

const rankOf = (cats) => {
  const r = cats.split(';').map((c) => CATEGORY_RANK.indexOf(c)).filter((i) => i >= 0);
  return r.length ? Math.min(...r) : -1;
};

// Pure: channels + blocklist + allowlist + country index -> tv.json content and a report.
export function buildTv({ channels, blocklist, allowlist, countries, exclude = [], feeds = [] }) {
  // The site owner's own exclusions (data-src/tv-allowlist.json) count as blocklisted.
  const blocked = new Set([...blocklist.map((b) => b.channel), ...exclude]);
  const byIso2 = new Map(Object.entries(countries).filter(([, c]) => c.iso2).map(([k, c]) => [c.iso2, k]));
  const keyFor = (code) => byIso2.get(CODE_ALIASES[code] ?? code) ?? null;
  const report = { excluded: {}, unmappedCountries: new Set(), allowlistProblems: [] };
  const lists = {};
  const add = (key, item) => {
    lists[key] ??= [];
    if (!lists[key].some((x) => x.u === item.u || x.id === item.id)) lists[key].push(item);
  };

  const byId = new Map(channels.map((c) => [c.id, c]));
  for (const a of allowlist) {
    const ch = byId.get(a.channel);
    const key = keyFor(a.country);
    if (!ch) { report.allowlistProblems.push(`${a.channel}: not in the iptv-org database`); continue; }
    if (!key) { report.allowlistProblems.push(`${a.channel}: country ${a.country} not on the map`); continue; }
    const why = exclusion({ ...ch, website: a.url }, blocked);
    if (why) { report.allowlistProblems.push(`${a.channel}: ${why}`); continue; }
    add(key, { id: ch.id, n: ch.name, u: a.url, pub: 1 });
  }

  // Tie-break inside a category: channels with more feeds (HD, regional or time-shifted
  // versions) are usually the big national ones; iptv-org has no popularity field.
  const feedCount = new Map();
  for (const f of feeds) feedCount.set(f.channel, (feedCount.get(f.channel) ?? 0) + 1);
  const candidates = [];
  for (const ch of channels) {
    const why = exclusion(ch, blocked);
    if (why) { report.excluded[why] = (report.excluded[why] ?? 0) + 1; continue; }
    const rank = rankOf(ch.categories);
    if (rank < 0) { report.excluded['other category'] = (report.excluded['other category'] ?? 0) + 1; continue; }
    const key = keyFor(ch.country);
    if (!key) { report.unmappedCountries.add(ch.country); continue; }
    candidates.push({ key, rank, ch });
  }
  const feedsOf = (ch) => feedCount.get(ch.id) ?? 0;
  candidates.sort((a, b) => a.rank - b.rank || feedsOf(b.ch) - feedsOf(a.ch) || a.ch.name.localeCompare(b.ch.name, 'en') || a.ch.id.localeCompare(b.ch.id));
  for (const { key, rank, ch } of candidates) {
    if ((lists[key]?.length ?? 0) >= MAX_PER_COUNTRY) continue;
    add(key, { id: ch.id, n: ch.name, u: ch.website, c: CATEGORY_RANK[rank] });
  }

  const sorted = Object.fromEntries(Object.keys(lists).sort().map((k) => [k, lists[k]]));
  return {
    data: {
      source: 'iptv-org database',
      url: 'https://github.com/iptv-org/database',
      license: 'Unlicense (public domain)',
      rule: `Not NSFW, not blocklisted, not closed, https website only; public broadcasters first; at most ${MAX_PER_COUNTRY} per country. Links only: no video is played on this site.`,
      countries: sorted,
    },
    report: { ...report, unmappedCountries: [...report.unmappedCountries].sort() },
  };
}

async function load(dir, name) {
  if (dir) return readFile(join(dir, name), 'utf8');
  const res = await fetch(`${IPTV_BASE}/${name}`, { headers: { 'User-Agent': BOT_USER_AGENT }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const dir = process.argv[2];
  const [channels, blocklist, feeds] = (await Promise.all(['channels.csv', 'blocklist.csv', 'feeds.csv'].map((n) => load(dir, n)))).map(parseCsv);
  if (channels.length < 10000 || !('is_nsfw' in channels[0]) || !('website' in channels[0])) throw new Error(`channels.csv looks wrong (${channels.length} rows); not writing.`);
  if (blocklist.length < 100) throw new Error(`blocklist.csv looks wrong (${blocklist.length} rows); not writing.`);
  const { entries: allowlist, excludeChannels: exclude = [] } = JSON.parse(await readFile(join(ROOT, 'data-src/tv-allowlist.json'), 'utf8'));
  const { countries } = JSON.parse(await readFile(join(ROOT, 'public/data/country-index.json'), 'utf8'));
  const { data, report } = buildTv({ channels, blocklist, allowlist, countries, exclude, feeds });
  const text = `${JSON.stringify(data)}\n`;
  console.log(`Channels: ${channels.length} in iptv-org, blocklist ${blocklist.length}. Left out: ${JSON.stringify(report.excluded)}`);
  console.log(`Countries with channels: ${Object.keys(data.countries).length}; with a public broadcaster: ${Object.values(data.countries).filter((l) => l.some((x) => x.pub)).length}`);
  if (report.unmappedCountries.length) console.log(`iptv-org countries not on the map (skipped): ${report.unmappedCountries.join(', ')}`);
  if (report.allowlistProblems.length) console.log(`Allowlist problems:\n  ${report.allowlistProblems.join('\n  ')}`);
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error(`tv.json would be ${Buffer.byteLength(text)} bytes (limit ${MAX_BYTES}); not writing.`);
  await writeFile(OUT, text);
  console.log(`Wrote ${OUT}: ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
