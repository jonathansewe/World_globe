// M7 step 1 (PLAN.md): facts about NASA GIBS that this container can't reach.
// Reads the WMTS capabilities file, reports each candidate layer's tile matrix set,
// format and date rule, then fetches one tile per layer with an Origin header to see
// whether GIBS sends CORS headers (WebGL can't draw a cross-origin tile without them).
// Needs internet, so it runs in GitHub Actions. Results are printed as ::notice::
// lines, which GitHub keeps as annotations on the run. Changes no file.
// Usage: node scripts/check-gibs.mjs

import { GIBS_WMTS_ROOT, BOT_USER_AGENT } from '../public/src/config.js';

const CANDIDATES = [
  'MODIS_Terra_CorrectedReflectance_TrueColor',
  'VIIRS_SNPP_CorrectedReflectance_TrueColor',
  'BlueMarble_NextGeneration',
  'BlueMarble_ShadedRelief_Bathymetry',
];
const ORIGIN = 'https://world.jonathansewe.com';
const headers = { 'User-Agent': BOT_USER_AGENT };
const notice = (msg) => console.log(`::notice title=GIBS::${msg.replace(/\n/g, ' ')}`);

// One <Layer>…</Layer> block per layer; pull simple values out with regexes.
export function parseLayer(xml, id) {
  const blocks = xml.split('<Layer>').slice(1).map((b) => b.split('</Layer>')[0]);
  const b = blocks.find((x) => x.includes(`<ows:Identifier>${id}</ows:Identifier>`));
  if (!b) return null;
  const pick = (re) => b.match(re)?.[1] ?? null;
  return {
    id,
    tileMatrixSet: pick(/<TileMatrixSet>([^<]+)<\/TileMatrixSet>/),
    format: pick(/<Format>([^<]+)<\/Format>/),
    hasTime: /<ows:Identifier>Time<\/ows:Identifier>/.test(b),
    timeDefault: pick(/<ows:Identifier>Time<\/ows:Identifier>[\s\S]*?<Default>([^<]+)<\/Default>/),
    template: pick(/<ResourceURL[^>]*template="([^"]+)"/),
  };
}

async function main() {
  const res = await fetch(`${GIBS_WMTS_ROOT}/1.0.0/WMTSCapabilities.xml`, { headers });
  if (!res.ok) throw new Error(`Capabilities: HTTP ${res.status}`);
  const xml = await res.text();
  notice(`Capabilities read: ${(xml.length / 1e6).toFixed(1)} MB`);
  let failures = 0;
  for (const id of CANDIDATES) {
    const l = parseLayer(xml, id);
    if (!l) { notice(`${id}: not in the capabilities file`); failures++; continue; }
    notice(`${id}: TileMatrixSet=${l.tileMatrixSet} Format=${l.format} Time=${l.hasTime ? `yes (default ${l.timeDefault})` : 'no'}`);
    const ext = l.format === 'image/png' ? 'png' : 'jpg';
    const time = l.hasTime ? l.timeDefault : 'default';
    const url = `${GIBS_WMTS_ROOT}/${id}/default/${time}/${l.tileMatrixSet}/2/1/1.${ext}`;
    const t = await fetch(url, { headers: { ...headers, Origin: ORIGIN } });
    const acao = t.headers.get('access-control-allow-origin');
    notice(`${id} tile z2: HTTP ${t.status}, ${t.headers.get('content-type')}, ${t.headers.get('content-length') ?? '?'} bytes, Access-Control-Allow-Origin=${acao ?? 'MISSING'}, Cache-Control=${t.headers.get('cache-control') ?? 'none'}`);
    if (!t.ok || !acao) failures++;
  }
  if (failures) { console.log(`::warning title=GIBS::${failures} candidate(s) failed`); process.exitCode = 1; }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.log(`::error title=GIBS::${err.message}`); process.exit(1); });
}
