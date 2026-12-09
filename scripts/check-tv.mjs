// Checks public/data/tv.json against the iptv-org database and the web (PLAN.md M6).
//
//   node scripts/check-tv.mjs data [folder]   every listed channel is still not NSFW, not
//                                             blocklisted, not closed, and links over https
//                                             (exit 1 if not). [folder] = local CSV copies.
//   node scripts/check-tv.mjs links           requests every link; writes tv-link-report.md
//                                             and exits 0 (dead links go into an issue).

import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './lib/csv.mjs';
import { IPTV_BASE, exclusion } from './fetch-tv.mjs';
import { BOT_USER_AGENT } from '../public/src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const headers = { 'User-Agent': BOT_USER_AGENT };

async function load(dir, name) {
  if (dir) return readFile(join(dir, name), 'utf8');
  const res = await fetch(`${IPTV_BASE}/${name}`, { headers, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.text();
}

// Every entry of tv.json that the current iptv-org data would leave out.
export function dataProblems(tv, channels, blocklist) {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const blocked = new Set(blocklist.map((b) => b.channel));
  const out = [];
  for (const [key, list] of Object.entries(tv.countries)) {
    for (const e of list) {
      const ch = byId.get(e.id);
      if (!ch) { out.push(`${key} ${e.id}: no longer in the iptv-org database`); continue; }
      const why = exclusion({ ...ch, website: e.u }, blocked);
      if (why) out.push(`${key} ${e.id}: ${why}`);
    }
  }
  return out;
}

async function status(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, headers, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      await res.body?.cancel();
      // Some servers refuse HEAD or bots; try GET before calling a link dead.
      if (method === 'HEAD' && res.status >= 400) continue;
      return res.status;
    } catch (err) {
      if (method === 'GET') return `error: ${err.cause?.code ?? err.message}`;
    }
  }
  return 'unreachable';
}

async function checkLinks(tv) {
  const items = Object.entries(tv.countries).flatMap(([key, list]) => list.map((e) => ({ key, ...e })));
  const dead = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const it = items[next++];
      const st = await status(it.u);
      if (!(typeof st === 'number' && st < 400)) dead.push(`- ${it.key} · ${it.n}${it.pub ? ' (public broadcaster)' : ''}: ${it.u} → ${st}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  dead.sort();
  const report = [
    `Checked ${items.length} TV links on ${new Date().toISOString().slice(0, 10)}: ${items.length - dead.length} answered, **${dead.length} did not** (HTTP 400 or above, or no answer).`,
    '',
    'Some sites refuse automated requests, so check a link by hand before removing it. Fix public broadcasters in `data-src/tv-allowlist.json`; other channels come from iptv-org.',
    '',
    ...dead,
    '',
  ].join('\n');
  await writeFile(join(ROOT, 'tv-link-report.md'), report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `## TV link check\n\n${report}\n`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `dead=${dead.length}\n`);
  console.log(report);
}

async function main() {
  const [mode, dir] = process.argv.slice(2);
  const tv = JSON.parse(await readFile(join(ROOT, 'public/data/tv.json'), 'utf8'));
  if (mode === 'data') {
    const [channels, blocklist] = (await Promise.all([load(dir, 'channels.csv'), load(dir, 'blocklist.csv')])).map(parseCsv);
    const { excludeChannels = [] } = JSON.parse(await readFile(join(ROOT, 'data-src/tv-allowlist.json'), 'utf8'));
    const problems = dataProblems(tv, channels, [...blocklist, ...excludeChannels.map((channel) => ({ channel }))]);
    const n = Object.values(tv.countries).flat().length;
    console.log(problems.length ? `${problems.length} of ${n} listed channels should not be listed:\n  ${problems.join('\n  ')}` : `All ${n} listed channels pass: not NSFW, not blocklisted, not closed, https.`);
    if (problems.length) process.exit(1);
  } else if (mode === 'links') {
    await checkLinks(tv);
  } else {
    throw new Error('Usage: node scripts/check-tv.mjs data [folder] | links');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
