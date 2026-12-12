// Weekly check of the verified live TV entries (PLAN.md M8). Needs internet (GitHub Actions).
// For each entry in public/data/tv-embeds.json: the proof page must answer; a YouTube video
// must still be public and embeddable (YouTube's oEmbed endpoint answers 200 only then);
// a stream URL must answer. Writes tv-embeds-report.md and sets the step output "dead".
// Usage: node scripts/check-tv-embeds.mjs

import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { BOT_USER_AGENT } from '../public/src/config.js';

const headers = { 'User-Agent': BOT_USER_AGENT };
async function status(url) {
  try {
    const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
    return r.status;
  } catch (e) {
    return `error: ${e.message}`;
  }
}

const data = JSON.parse(await readFile('public/data/tv-embeds.json', 'utf8'));
const dead = [];
let n = 0;
for (const [country, list] of Object.entries(data.countries)) {
  for (const e of list) {
    n++;
    const checks = [['proof page', e.proof]];
    if (e.yv) checks.push(['YouTube video (oEmbed)', `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${e.yv}`)}`]);
    if (e.stream) checks.push(['stream', e.stream]);
    for (const [what, url] of checks) {
      const s = await status(url);
      if (s !== 200) dead.push(`- ${country} · ${e.n} (${e.id}): ${what} answered ${s} (${url})`);
    }
  }
}
const report = dead.length
  ? `The weekly live TV check found ${dead.length} problem(s) among ${n} verified entries. Hide or fix each entry in data-src/tv-embeds.json, then rebuild.\n\n${dead.join('\n')}\n`
  : `All ${n} verified live TV entries answered.\n`;
await writeFile('tv-embeds-report.md', report);
console.log(report);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `dead=${dead.length}\n`);
