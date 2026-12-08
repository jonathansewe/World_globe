// Browser smoke test for M1. Starts a local server on public/, opens the page in
// headless Chromium and checks the globe, the panel, the phone layout and the WebGL fallback.
// Usage: node tests/smoke.mjs

import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 8123;
const URL = `http://localhost:${PORT}/`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', 'public'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// The test machine has no GPU, so WebGL runs in software (SwiftShader) and frames are
// slow. The checks below test data and layout, not frame rate, so the render loop is
// paused as soon as the app exposes the globe. Frame rate must be checked on a real phone.
const pauseRenderLoop = () => {
  const iv = setInterval(() => {
    if (window.__worldGlobe) { window.__worldGlobe.globe.pauseAnimation(); clearInterval(iv); }
  }, 20);
};
const newPage = async (opts) => {
  const page = await browser.newPage(opts);
  await page.addInitScript(pauseRenderLoop);
  return page;
};

try {
  // Desktop
  const page = await newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(URL);
  await page.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
  check('Globe loads', true, `${Date.now() - t0} ms (software WebGL, not representative of a real device)`);
  const n = await page.evaluate(() => window.__worldGlobe.features.length);
  check('All 242 Natural Earth features drawn', n === 242, `${n} features`);

  for (const [key, want] of [['FRA', 'FRA'], ['NOR', 'NOR'], ['XKX', 'XKX']]) {
    await page.evaluate((k) => window.__worldGlobe.select(k), key);
    const shown = await page.locator('#panel-codes dd').first().textContent();
    check(`Panel shows ${want}`, shown === want, `ISO cell: ${shown}`);
  }
  // M2: statistics in the panel (only once the refresh Action has created countries.json).
  const hasWb = await page.evaluate(() => Boolean(window.__worldGlobe.wb));
  if (hasWb) {
    await page.evaluate(() => window.__worldGlobe.select('DEU'));
    const statText = await page.locator('#panel-stats').textContent();
    check('M2: panel shows population and birth rate with a year', /Population[\d,]+ \(\d{4}\)/.test(statText) && /Birth rate[\d.]+ per 1,000 people \(\d{4}\)/.test(statText), statText);
    const credit = await page.locator('#panel-credit').textContent();
    check('M2: World Bank CC BY 4.0 credit shown', credit.includes('World Bank') && credit.includes('CC BY 4.0'), credit);
    await page.evaluate(() => window.__worldGlobe.select('TWN'));
    const twn = await page.locator('#panel-stats').textContent();
    check('M2: Taiwan shows "No data", never 0', twn.includes('No data') && !/Population0/.test(twn), twn);
    await page.selectOption('#color-by', 'pop');
    const legend = await page.locator('#legend').textContent();
    check('M2: choropleth legend shows real-value classes and No data', /\d/.test(legend) && legend.includes('No data'), legend.slice(0, 120));
    await page.selectOption('#color-by', 'none');
  } else {
    check('M2: countries.json present', false, 'not created yet by the refresh Action; M2 UI checks skipped');
  }

  // Site name comes from the single config constant.
  const { SITE_NAME } = await import('../public/src/config.js');
  check('Site name comes from config.js', (await page.title()).startsWith(SITE_NAME), await page.title());

  // M4: leaders in the panel (only once the refresh Action has created leaders.json).
  const hasLeaders = await page.evaluate(() => Boolean(window.__worldGlobe.leaders));
  if (hasLeaders) {
    const leadersOf = async (key) => {
      await page.evaluate((k) => window.__worldGlobe.select(k), key);
      return page.evaluate(() => {
        const out = {};
        let cur = null;
        for (const n of document.querySelectorAll('#panel-leaders-list > *')) {
          if (n.tagName === 'DT') { cur = n.textContent; out[cur] = []; } else out[cur].push(n.querySelector('a')?.textContent ?? n.textContent);
        }
        return { visible: !document.querySelector('#panel-leaders').hidden, out };
      });
    };
    const deu = await leadersOf('DEU');
    check('M4: Germany shows a head of state and a head of government', deu.visible && deu.out['Head of state']?.length >= 1 && deu.out['Head of government']?.length >= 1, JSON.stringify(deu.out));
    for (const [k, min] of [['AND', 2], ['SMR', 2], ['CHE', 1]]) {
      const r = await leadersOf(k);
      check(`M4: ${k} lists every head of state (at least ${min})`, (r.out['Head of state'] ?? []).filter((t) => t !== 'Not listed in Wikidata').length >= min, JSON.stringify(r.out['Head of state']));
    }
    const links = await page.locator('#panel-leaders-list a').evaluateAll((as) => as.map((a) => [a.href, a.rel]));
    check('M4: leader links go to Wikipedia or Wikidata and open safely', links.length > 0 && links.every(([h, rel]) => /^https:\/\/(en\.wikipedia\.org|www\.wikidata\.org)\//.test(h) && rel.includes('noopener')), links.map((l) => l[0]).join(' '));
    const panelText = await page.locator('#panel').textContent();
    check('M4: panel never says "elected"', !/\belected\b/i.test(panelText));
  } else {
    check('M4: leaders.json present', false, 'not created yet by the leaders refresh Action; M4 UI checks skipped');
  }

  // M3: historical borders.
  const namesAt = (y) => page.evaluate(async (yr) => {
    await window.__worldGlobe.setYear(yr);
    const c = window.__worldGlobe.current();
    return { mode: c.mode, names: c.features.map((f) => f.properties.NAME || f.properties.name) };
  }, y);
  const at600 = await namesAt(600);
  check('M3: 600 has Eastern Roman and Sasanian empires', at600.mode === 600 && at600.names.includes('Eastern Roman Empire') && at600.names.includes('Sasanian Empire'));
  const at1914 = await namesAt(1914);
  check('M3: 1914 has Austro-Hungarian Empire', at1914.names.includes('Austro-Hungarian Empire'));
  await page.evaluate(() => window.__worldGlobe.select('Austro-Hungarian Empire'));
  check('M3/M4: present-day leaders are hidden on a historical map', await page.locator('#panel-leaders').isHidden());
  const at1945 = await namesAt(1945);
  check('M3: 1945 has Austria and Hungary separately', at1945.names.includes('Austria') && at1945.names.includes('Hungary'));
  const at2010 = await namesAt(2010);
  check('M3: 2010 has Sudan but no South Sudan', at2010.names.includes('Sudan') && !at2010.names.includes('South Sudan'));
  const atNow = await namesAt(new Date().getFullYear());
  check('M3: present day has Sudan and South Sudan', atNow.mode === 'present' && atNow.names.includes('Sudan') && atNow.names.includes('S. Sudan'), atNow.names.filter((n) => /Sudan/.test(n)).join(', '));
  await namesAt(1850);
  const note = await page.locator('#snapshot-note').textContent();
  check('M3: 1850 snaps to the 1815 map and says so', note.includes('Showing borders of 1815'), note);

  // Switching between cached snapshots, timed until the page answers again (the map
  // is actually rebuilt). Software WebGL here, so a real phone should do better.
  await namesAt(1914);
  const tSwitch = await page.evaluate(async () => {
    const idle = () => new Promise((r) => setTimeout(r, 0));
    const t = performance.now();
    await window.__worldGlobe.setYear(600); await idle();
    return performance.now() - t;
  });
  const tRoundTrip = await (async () => { const t = Date.now(); await page.evaluate(() => 1); return Date.now() - t; })();
  check('M3: switching to a cached snapshot takes <= 1 s', tSwitch + tRoundTrip <= 1000, `${Math.round(tSwitch + tRoundTrip)} ms in software WebGL`);

  // Keyboard and ARIA.
  await page.focus('#year');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  const afterRight = await page.inputValue('#year');
  await page.keyboard.press('End');
  const afterEnd = await page.inputValue('#year');
  await page.keyboard.press('Home');
  const afterHome = await page.inputValue('#year');
  check('M3: keyboard Home / ArrowRight / End step snapshots', afterRight === '700' && afterEnd === String(new Date().getFullYear()) && afterHome === '600', `${afterRight}, ${afterEnd}, ${afterHome}`);
  const aria = await page.evaluate(() => [document.querySelector('#year').getAttribute('aria-label'), document.querySelector('#year').getAttribute('aria-valuetext')]);
  check('M3: slider has an ARIA label and the current year', Boolean(aria[0]) && /600/.test(aria[1]), aria.join(' | '));

  // About: GPL notice and links.
  await page.click('#about-link');
  const about = await page.locator('#about').textContent();
  const links = await page.locator('#about a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('M3: About shows GPL-3.0 notice, LICENSE and source links', about.includes('GNU General Public License v3.0') && links.some((h) => h.endsWith('/LICENSE')) && links.includes('https://github.com/aourednik/historical-basemaps') && links.some((h) => h.endsWith('SOURCE.md')), links.join(' '));
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__worldGlobe.setYear(new Date().getFullYear()));

  await page.screenshot({ path: 'test-results/desktop.png' });
  check('No console errors (desktop)', errors.length === 0, errors.join(' | '));

  // Phone (390 px wide)
  const phone = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(URL);
  await phone.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
  await phone.evaluate(() => window.__worldGlobe.select('BFA'));
  const box = await phone.locator('#panel').boundingBox();
  const sideways = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('Phone: panel is a bottom sheet', box && Math.round(box.y + box.height) === 844 && Math.round(box.width) === 390, JSON.stringify(box));
  check('Phone: no sideways scroll', !sideways);
  await phone.screenshot({ path: 'test-results/phone.png' });

  // WebGL disabled
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  const noGl = await ctx.newPage();
  await noGl.goto(URL);
  await noGl.waitForTimeout(1500);
  check('WebGL off: fallback message shown', await noGl.locator('#fallback').isVisible());
} finally {
  await browser.close();
  server.kill();
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  (' + r.detail + ')' : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
