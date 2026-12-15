// Read-only probe of GDELT's 15-minute bulk files (GKG). It answers: what is in a file, does it
// have page titles, and how many domains can be tied to a country by their country code (ccTLD)?
// Writes nothing into public/. Runs in the probe-gdelt-bulk Action.
import { execFileSync } from 'node:child_process';
import { writeFileSync, appendFileSync } from 'node:fs';

const UA = 'WorldGlobeBot/1.0 (+https://github.com/jonathansewe/World_globe)';
const out = [];
const say = (...s) => { for (const l of s.length ? s : ['']) { out.push(l); console.log(l); } };
const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
};

async function main() {
  const last = (await get('http://data.gdeltproject.org/gdeltv2/lastupdate.txt')).toString();
  say('# GDELT bulk probe', '', '```', last.trim(), '```', '');
  const gkgUrl = last.split('\n').map((l) => l.trim().split(/\s+/)[2]).find((u) => u?.endsWith('.gkg.csv.zip'));
  if (!gkgUrl) throw new Error('no gkg url in lastupdate.txt');
  // The newest file plus the 11 before it (3 hours): one file alone is too small to judge coverage.
  const stamp = /(\d{14})\.gkg/.exec(gkgUrl)[1];
  const t0 = Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8), +stamp.slice(8, 10), +stamp.slice(10, 12));
  const rows = []; let kb = 0; let files = 0;
  for (let i = 0; i < 12; i++) {
    const d = new Date(t0 - i * 15 * 60_000);
    const s = d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
    try {
      const zip = await get(`http://data.gdeltproject.org/gdeltv2/${s}.gkg.csv.zip`);
      writeFileSync('/tmp/gkg.zip', zip);
      const text = execFileSync('unzip', ['-p', '/tmp/gkg.zip'], { maxBuffer: 512 * 1024 * 1024 }).toString('utf8');
      rows.push(...text.split('\n').filter(Boolean).map((l) => l.split('\t')));
      kb += zip.length / 1024; files++;
    } catch (e) { say(`skipped ${s}: ${String(e.message).slice(0, 100)}`); }
  }
  say(`${files} files (3 hours): ${kb.toFixed(0)} KB zipped, ${rows.length} rows, columns per row: ${[...new Set(rows.map((r) => r.length))].join(', ')}`, '');
  const titleOf = (r) => /<PAGE_TITLE>([^<]*)<\/PAGE_TITLE>/.exec(r[26] ?? '')?.[1] ?? '';
  const withTitle = rows.filter((r) => titleOf(r)).length;
  say(`Rows with a PAGE_TITLE in the extras field (column 27): ${withTitle} (${((100 * withTitle) / rows.length).toFixed(0)}%)`, '');
  say('Sample (domain | url | title):');
  for (const r of rows.slice(0, 6)) say(`- ${r[3]} | ${(r[4] ?? '').slice(0, 90)} | ${titleOf(r).slice(0, 80)}`);
  const domains = new Map();
  for (const r of rows) domains.set(r[3], (domains.get(r[3]) ?? 0) + 1);
  const tld = (d) => d.split('.').pop().toLowerCase();
  const generic = new Set(['com', 'org', 'net', 'edu', 'gov', 'info', 'io', 'tv', 'co', 'me', 'news', 'biz', 'int', 'mil', 'app', 'media', 'online', 'xyz', 'site', 'live', 'world', 'top', 'club', 'fm', 'ai']);
  let ccDomains = 0; let ccRows = 0; const byTld = new Map();
  for (const [d, n] of domains) {
    const t = tld(d);
    if (t.length === 2 && !generic.has(t)) { ccDomains++; ccRows += n; byTld.set(t, (byTld.get(t) ?? 0) + n); }
  }
  say('', `Distinct domains: ${domains.size}. With a two-letter country code: ${ccDomains} domains, ${ccRows} of ${rows.length} rows (${((100 * ccRows) / rows.length).toFixed(0)}%).`, `Distinct country codes seen: ${byTld.size}.`, '', 'Top 25 codes by rows:', [...byTld].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t, n]) => `${t}:${n}`).join(' '));
  const titled = rows.filter((r) => titleOf(r) && /^https?:/.test(r[4] ?? ''));
  const tcc = titled.filter((r) => { const t = tld(r[3]); return t.length === 2 && !generic.has(t); });
  say('', `Rows with a title AND a country-code domain: ${tcc.length}; countries covered by those: ${new Set(tcc.map((r) => tld(r[3]))).size}.`);
  const lang = new Map();
  for (const r of rows) { const m = /srclc:(\w+)/.exec(r[25] ?? ''); const k = m ? 'translated' : 'english/original'; lang.set(k, (lang.get(k) ?? 0) + 1); }
  say(`Translation field: ${[...lang].map(([k, n]) => `${k}=${n}`).join(' ')}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
}
main().catch((e) => { console.error(e); process.exit(1); });
