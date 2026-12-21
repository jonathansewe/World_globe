import { checkStartup } from './startup.mjs';
import { checkTeacher } from './teacher.mjs';
import { checkTopicNavigation } from './topic-navigation.mjs';
import { checkRelease } from './release.mjs';
// Browser smoke test (M1 onwards). Starts a local server on public/, opens the page in
// headless Chromium and checks the globe, the panel, the phone layout and the WebGL fallback.
// Usage: node tests/smoke.mjs

import { startServer } from './server.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { checkNewsPanel } from './news-panel.mjs';
import { chromium } from 'playwright';
import { checkAtlas } from './atlas.mjs';
import { checkPlayback } from './playback.mjs';

const server = await startServer();
const URL = server.url;

const results = [];
// Include failed expectations in the check annotations, so the cause is
// visible even when GitHub's separate log download host is inaccessible.
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  if (!ok && process.env.GITHUB_ACTIONS) {
    const message = (name + ' ' + detail).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    console.error('::error file=tests/smoke.mjs::' + message);
  }
};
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
  // Until the news Action has run on main, data/news/ doesn't exist and its 404s are expected.
  const newsMissing = !existsSync('public/data/news/index.json');
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (newsMissing && /\/data\/news\//.test(m.location()?.url ?? '')) return;
    errors.push(`${m.text()} ${m.location()?.url ?? ''}`);
  });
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
    // Hover card: name plus population, birth rate and leaders, built as text.
    await page.evaluate(() => window.__worldGlobe.hover('DEU'));
    const card = await page.locator('#hover-label').innerText();
    check('Hover card shows name, population and birth rate', !(await page.locator('#hover-label').isHidden())
      && card.includes('Germany') && /Population\s+\d{1,3}(,\d{3})+ \(\d{4}\)/.test(card) && card.includes('Birth rate'), card.replace(/\n+/g, ' | ').slice(0, 160));
    await page.evaluate(() => window.__worldGlobe.hover(null));
    check('Hover card hides when the pointer leaves a country', await page.locator('#hover-label').isHidden());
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

  await checkNewsPanel(newPage, URL);

  // M5: news headlines. Real files exist only after the news refresh Action has run on
  // main; until then the test serves fixtures so the UI states can still be checked.
  {
    const np = await newPage({ viewport: { width: 1280, height: 800 } });
    const newsErrors = [];
    np.on('pageerror', (e) => newsErrors.push(e.message));
    const requests = [];
    np.on('request', (r) => requests.push(r.url()));
    // Always use fixtures: the real news data is partial (the Action fills it a few countries per run),
    // so tests that need a headline for a given country can't rely on it.
    const realNews = false;
    const index = JSON.parse(readFileSync('public/data/country-index.json', 'utf8'));
    const all = Object.entries(index.countries ?? index);
    if (!realNews) {
      const counts = {};
      const noCode = {};
      for (const [k, c] of all) {
        if (c.fips) counts[k] = 1; else noCode[k] = `GDELT has no separate country code for ${c.name}`;
      }
      const now = new Date().toISOString();
      await np.route('**/data/news/*.json', (route) => {
        const key = route.request().url().split('/').pop().replace('.json', '');
        if (key === 'index') {
          return route.fulfill({ json: { source: 'The GDELT Project', url: 'https://www.gdeltproject.org/', fetched: now, counts, noCode, failed: {} } });
        }
        // Every third country has no articles, to exercise that state too.
        const articles = key.charCodeAt(1) % 3 === 0 ? [] : [{ title: `Fixture headline for ${key}`, url: `https://example.org/${key}`, domain: 'example.org', lang: 'English', seen: now }];
        return route.fulfill({ json: { key, codes: [], fetched: now, articles } });
      });
    }
    const XSS = '<img src=x onerror="window.__xss=1">Title';
    await np.route('**/data/news/DEU.json', (route) => route.fulfill({ json: { key: 'DEU', codes: ['GM'], fetched: new Date().toISOString(), articles: [{ title: XSS, url: 'https://example.org/x', domain: 'example.org', lang: 'German', seen: new Date().toISOString() }] } }));
    await np.route('**/data/news/FRA.json', (route) => route.fulfill({ status: 503, body: 'Service Unavailable' }));
    // The random sweep can select Italy and cache the generic fixture before the 404 check.
    await np.route('**/data/news/ITA.json', (route) => route.fulfill({ status: 404, body: 'Not Found' }));
    await np.goto(URL);
    await np.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });

    const newsOf = async (key) => {
      await np.evaluate((k) => window.__worldGlobe.select(k), key);
      await np.waitForFunction(() => {
        const st = document.querySelector('#panel-news-state');
        return document.querySelectorAll('#panel-news-list li').length > 0 || (!st.hidden && !/Loading/.test(st.textContent));
      }, null, { timeout: 10000 });
      return np.evaluate(() => ({
        items: document.querySelectorAll('#panel-news-list li').length,
        state: document.querySelector('#panel-news-state').hidden ? '' : document.querySelector('#panel-news-state').textContent,
      }));
    };
    const overrides = ['NOR', 'ISR', 'PSE', 'SSD', 'CYN', 'SOL'];
    const pool = all.map(([k]) => k).filter((k) => !overrides.includes(k) && !['DEU', 'FRA'].includes(k));
    const picked = [];
    while (picked.length < 20) {
      const k = pool[Math.floor(Math.random() * pool.length)];
      if (!picked.includes(k)) picked.push(k);
    }
    const bad = [];
    const summary = [];
    for (const k of [...picked, ...overrides]) {
      const r = await newsOf(k);
      const ok = r.items > 0 || /No recent articles|No headlines:|haven't been collected yet/.test(r.state);
      if (!ok) bad.push(`${k}: ${r.state || 'nothing shown'}`);
      summary.push(`${k}:${r.items || (/No headlines/.test(r.state) ? 'no-code' : 'none')}`);
    }
    const noCodeOk = (await newsOf('CYN')).state.startsWith('No headlines') && (await newsOf('SOL')).state.startsWith('No headlines');
    check(`M5: 20 random + 6 override countries show articles or an explicit state${realNews ? '' : ' (fixture data: real files come from the news Action on main)'}`, bad.length === 0 && noCodeOk, bad.length ? bad.join(' | ') : summary.join(' '));

    const deu = await newsOf('DEU');
    const xss = await np.evaluate(() => ({ text: document.querySelector('#panel-news-list a')?.textContent, imgs: document.querySelectorAll('#panel-news-list img').length, fired: window.__xss === 1 }));
    check('M5: article titles render as text, not HTML (XSS)', deu.items === 1 && xss.text === XSS && xss.imgs === 0 && !xss.fired, JSON.stringify(xss));
    const linkRel = await np.locator('#panel-news-list a').first().getAttribute('rel');
    check('M5: headline links open in a new tab with noopener noreferrer', /noopener/.test(linkRel) && /noreferrer/.test(linkRel), linkRel);
    const credit = await np.locator('#panel-news a[href="https://www.gdeltproject.org/"]').count();
    const creditText = await np.locator('#panel-news').textContent();
    check('M5: "News data: The GDELT Project" credit and link under the list', credit === 1 && creditText.includes('News data: The GDELT Project'));

    const fra = await newsOf('FRA');
    const fraCodes = await np.locator('#panel-codes dd').first().textContent();
    check('M5: a failed news file load (mocked 503) shows "unavailable" and the panel keeps working', /unavailable/i.test(fra.state) && fraCodes === 'FRA' && await np.locator('#panel-news-title').isVisible(), `${fra.state} | ISO cell: ${fraCodes}`);
    const ita = await newsOf('ITA');
    check('News: a country whose file does not exist yet says "not collected yet", not "no articles"', /haven't been collected yet/.test(ita.state), ita.state);

    const before = requests.filter((u) => u.endsWith('/data/news/DEU.json')).length;
    await newsOf('ITA');
    await newsOf('DEU');
    const after = requests.filter((u) => u.endsWith('/data/news/DEU.json')).length;
    check('M5: reopening a country sends 0 new requests', before === 1 && after === 1, `DEU.json requests: ${before} then ${after}`);
    const gdelt = requests.filter((u) => /gdeltproject\.org/.test(u));
    check('M5: the browser sends no request to GDELT', gdelt.length === 0, gdelt.slice(0, 3).join(' '));

    await np.evaluate(() => window.__worldGlobe.setYear(1914));
    await np.evaluate(() => window.__worldGlobe.select(window.__worldGlobe.current().features[0].properties.NAME ?? ''));
    check('M5: headlines are hidden on a historical map', await np.locator('#panel-news').isHidden());
    // No news data at all: the whole News block stays hidden, with no error text.
    {
      const mp = await newPage({ viewport: { width: 1280, height: 800 } });
      await mp.route('**/data/news/*.json', (route) => route.fulfill({ status: 404, body: 'Not Found' }));
      await mp.goto(URL);
      await mp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
      await mp.evaluate(() => window.__worldGlobe.select('DEU'));
      await mp.waitForFunction(() => document.querySelector('#panel-name')?.textContent === 'Germany', null, { timeout: 15000 });
      await mp.waitForTimeout(1500);
      check('News block is hidden when there is no news data (no error text on every country)', await mp.locator('#panel-news').isHidden(), '');
      await mp.close();
    }
    check('M5: no page errors on the news page', newsErrors.length === 0, newsErrors.join(' | '));
    await np.close();
  }

  // M3b: wars layer.
  {
    const wp = await newPage({ viewport: { width: 1280, height: 800 } });
    const warErrors = [];
    wp.on('pageerror', (e) => warErrors.push(e.message));
    await wp.goto(URL);
    await wp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    const warsAt = (y) => wp.evaluate(async (yr) => {
      await window.__worldGlobe.setYear(yr);
      return window.__worldGlobe.activeWars().map((w) => w.name);
    }, y);
    const w1340 = await warsAt(1340);
    const w1917 = await warsAt(1917);
    const w1950 = await warsAt(1950);
    check('M3b: 1340 shows the Hundred Years\' War', w1340.includes("Hundred Years' War"), w1340.join(', '));
    check('M3b: 1917 shows World War I', w1917.includes('World War I'), w1917.join(', '));
    check('M3b: 1950 shows the Korean War and not World War II', w1950.includes('Korean War') && !w1950.includes('World War II'), w1950.join(', '));

    // Markers are buttons with a text label; a real click on one opens its panel.
    // HTML markers are placed on render, and newPage() pauses the render loop: resume it here.
    await wp.evaluate(() => { const g = window.__worldGlobe.globe; g.controls().autoRotate = false; g.resumeAnimation(); g.pointOfView({ lat: 38.3, lng: 127, altitude: 2 }, 0); });
    const marker = wp.locator('.war-marker[aria-label^="War: Korean War"]');
    // A fixed delay can pause software WebGL before the first marker frame.
    await marker.waitFor({ state: 'visible' });
    // Pause again once the markers are placed: a marker that moves by a sub-pixel each
    // frame never counts as "stable" for Playwright, which made this click flaky in CI.
    await wp.evaluate(() => window.__worldGlobe.globe.pauseAnimation());
    check('M3b: markers are buttons with a screen-reader label', await marker.count() === 1 && await marker.evaluate((b) => b.tagName === 'BUTTON'), await marker.getAttribute('aria-label'));
    await marker.click();
    // Resume the loop: the sweep below compares frames with the globe rendering, as before.
    await wp.evaluate(() => window.__worldGlobe.globe.resumeAnimation());
    const title = await wp.locator('#panel-name').textContent();
    const srcLinks = await wp.locator('#panel-codes a').evaluateAll((as) => as.map((a) => [a.href, a.rel]));
    check('M3b: clicking a marker opens the war with its sources', title === 'Korean War' && srcLinks.length === 2 && srcLinks.some(([h]) => h.startsWith('https://en.wikipedia.org/wiki/Korean_War')) && srcLinks.some(([h]) => h.startsWith('https://www.wikidata.org/')) && srcLinks.every(([, r]) => r.includes('noopener')), `${title} ${srcLinks.map((l) => l[0]).join(' ')}`);

    // The toggle works by keyboard and has an ARIA label.
    const tg = wp.locator('#wars-toggle');
    const ariaLabel = await tg.getAttribute('aria-label');
    await tg.focus();
    await wp.keyboard.press('Space');
    const offCount = await wp.evaluate(() => window.__worldGlobe.activeWars().length);
    // Markers leave the DOM on the next rendered frame.
    await wp.waitForFunction(() => document.querySelectorAll('.war-marker').length === 0, null, { timeout: 5000 }).catch(() => {});
    const offMarkers = await wp.locator('.war-marker').count();
    await wp.keyboard.press('Space');
    const onCount = await wp.evaluate(() => window.__worldGlobe.activeWars().length);
    check('M3b: wars toggle works by keyboard and has an ARIA label', Boolean(ariaLabel) && offCount === 0 && offMarkers === 0 && onCount > 0, `${ariaLabel} | off: ${offCount} wars, ${offMarkers} markers | on: ${onCount}`);

    // Slider end to end, layer on vs off (software WebGL: compare, don't read as phone numbers).
    // One slider step per rendered frame; record total and slowest frame.
    const sweep = () => wp.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame);
      let worst = 0;
      const t0 = performance.now();
      for (let y = 600; y <= new Date().getFullYear(); y += 28) {
        const t = performance.now();
        await window.__worldGlobe.setYear(y);
        await frame();
        worst = Math.max(worst, performance.now() - t);
      }
      return { total: performance.now() - t0, worst };
    });
    await sweep(); // warm the snapshot cache
    const on = await sweep();
    await tg.uncheck();
    const off = await sweep();
    await tg.check();
    const f = (r) => `${Math.round(r.total)} ms total, slowest frame ${Math.round(r.worst)} ms`;
    check('M3b: slider sweep with wars on is no slower than off (+25 %, software WebGL)', on.total <= off.total * 1.25 + 100, `on: ${f(on)} | off: ${f(off)} | ${Math.ceil((new Date().getFullYear() - 600) / 28)} steps`);

    await wp.locator('#about-link').click();
    const aboutWars = await wp.locator('#about').textContent();
    check('M3b: About lists the wars sources and their licenses', /Major wars/.test(aboutWars) && /CC BY-SA 4\.0/.test(aboutWars) && /Wikidata.*CC0/.test(aboutWars));
    await wp.keyboard.press('Escape');
    check('M3b: no page errors on the wars page', warErrors.length === 0, warErrors.join(' | '));
    await wp.close();
  }

  // M9: all recorded wars (Wikidata), off by default.
  {
    const rp = await newPage({ viewport: { width: 1280, height: 800 } });
    const errs = [];
    rp.on('pageerror', (e) => errs.push(e.message));
    const requests = [];
    rp.on('request', (r) => requests.push(r.url()));
    await rp.goto(URL);
    await rp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    const aria = await rp.locator('#allwars-toggle').getAttribute('aria-label');
    check('M9: the recorded-wars layer is off by default, has an ARIA label, and nothing from data/conflicts loads',
      !(await rp.locator('#allwars-toggle').isChecked()) && Boolean(aria) && !requests.some((u) => /\/data\/conflicts\//.test(u)), `${aria} | ${requests.filter((u) => /conflicts/.test(u)).join(' ')}`);
    await rp.evaluate(() => window.__worldGlobe.setYear(1914));
    await rp.locator('#allwars-toggle').check();
    // HTML markers are placed on render and newPage() pauses the render loop: resume it (as above).
    await rp.evaluate(() => { const g = window.__worldGlobe.globe; g.controls().autoRotate = false; g.resumeAnimation(); g.pointOfView({ lat: 48, lng: 15, altitude: 2 }, 0); });
    await rp.waitForFunction(() => document.querySelectorAll('.war-marker.wiki').length > 0, null, { timeout: 90000 }).catch(() => {});
    await rp.evaluate(() => window.__worldGlobe.globe.pauseAnimation());
    const wikiCount = await rp.locator('.war-marker.wiki').count();
    const note = await rp.locator('#allwars-note').textContent();
    const chunkReqs = requests.filter((u) => /\/data\/conflicts\//.test(u)).map((u) => u.split('/').pop());
    check('M9: switching it on at 1914 shows recorded wars and loads only the 1900s file (plus the index)',
      wikiCount > 0 && /recorded wars in 1914/.test(note) && chunkReqs.includes('1900.json') && !chunkReqs.includes('2000.json') && chunkReqs.length <= 2, `${wikiCount} markers | ${note} | ${chunkReqs.join(', ')}`);
    const first = await rp.evaluate(() => {
      const b = document.querySelector('.war-marker.wiki:not([aria-hidden])');
      if (!b) return 'Recorded war: (no marker found), x';
      const label = b.getAttribute('aria-label');
      b.click();
      return label;
    });
    const title = first.replace(/^Recorded war: /, '').replace(/, [^,]*$/, '');
    const panel = await rp.evaluate(() => ({
      name: document.querySelector('#panel-name').textContent,
      sub: document.querySelector('#panel-name-fr').textContent,
      links: [...document.querySelectorAll('#panel-codes a')].map((a) => [a.href, a.rel]),
      credit: document.querySelector('#panel-credit').textContent,
    }));
    check('M9: clicking a recorded war opens it with Wikipedia and Wikidata links and the machine-collected warning',
      panel.name === title && /from Wikidata/.test(panel.sub) && panel.links.length === 2 && panel.links.every(([, r]) => r.includes('noopener'))
        && panel.links.some(([h]) => h.startsWith('https://www.wikidata.org/wiki/Q')) && /not checked by hand/.test(panel.credit), `${panel.name} | ${panel.sub} | ${panel.links.map((l) => l[0]).join(' ')}`);
    await rp.locator('#allwars-toggle').uncheck();
    await rp.waitForFunction(() => document.querySelectorAll('.war-marker.wiki').length === 0, null, { timeout: 5000 }).catch(() => {});
    check('M9: switching it off removes the recorded-war markers', await rp.locator('.war-marker.wiki').count() === 0, '');
    check('M9: no page errors with the recorded-wars layer', errs.length === 0, errs.join(' | '));
    await rp.close();

    const fp = await newPage({ viewport: { width: 1280, height: 800 } });
    await fp.route('**/data/conflicts/*.json', (route) => route.fulfill({ status: 503, body: 'Service Unavailable' }));
    await fp.goto(URL);
    await fp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    await fp.locator('#allwars-toggle').check();
    await fp.waitForFunction(() => /unavailable/.test(document.querySelector('#allwars-note').textContent), null, { timeout: 60000 }).catch(() => {});
    check('M9: with the data unavailable (mocked 503) the layer says so and the rest keeps working',
      /unavailable/.test(await fp.locator('#allwars-note').textContent()) && await fp.locator('#wars-toggle').isChecked(), '');
    await fp.close();
  }

  // M6: deep links, search, TV links, About attributions.
  {
    const mp = await newPage({ viewport: { width: 1280, height: 800 } });
    const m6Errors = [];
    mp.on('pageerror', (e) => m6Errors.push(e.message));
    await mp.goto(`${URL}#country=DEU&year=1914`);
    await mp.waitForFunction(() => window.__worldGlobe && !document.querySelector('#panel').hidden, null, { timeout: 30000 });
    const dl = await mp.evaluate(() => ({ name: document.querySelector('#panel-name').textContent, year: document.querySelector('#year').value, mode: window.__worldGlobe.current().mode }));
    check('M6: deep link #country=DEU&year=1914 opens Germany in 1914', dl.year === '1914' && dl.mode === 1914 && /German/.test(dl.name), JSON.stringify(dl));

    await mp.evaluate(() => window.__worldGlobe.setYear(new Date().getFullYear()));
    await mp.evaluate(() => window.__worldGlobe.select('FRA'));
    check('M6: the address bar follows the open country', (await mp.evaluate(() => location.hash)) === '#country=FRA', await mp.evaluate(() => location.hash));

    await mp.fill('#search-input', "cote d'ivoire");
    await mp.press('#search-input', 'Enter');
    const civ = await mp.locator('#panel-name').textContent();
    await mp.fill('#search-input', 'jpn');
    await mp.press('#search-input', 'Enter');
    const jpn = await mp.locator('#panel-name').textContent();
    await mp.fill('#search-input', 'Atlantis');
    await mp.press('#search-input', 'Enter');
    const miss = await mp.locator('#search-msg').textContent();
    const searchLabel = await mp.locator('label[for="search-input"]').textContent();
    check('M6: search finds countries by name (accents ignored) or code, and says when nothing matches', civ === "Côte d'Ivoire" && jpn === 'Japan' && /No country matches/.test(miss) && Boolean(searchLabel), `${civ} | ${jpn} | ${miss}`);

    await mp.evaluate(() => window.__worldGlobe.select('DEU'));
    await mp.waitForFunction(() => document.querySelectorAll('#panel-tv-list li').length > 0, null, { timeout: 10000 });
    const tv = await mp.evaluate(() => [...document.querySelectorAll('#panel-tv-list li')].map((li) => ({ t: li.querySelector('a').textContent, h: li.querySelector('a').href, rel: li.querySelector('a').rel, tag: li.querySelector('.tag')?.textContent ?? '' })));
    check('M6: TV channels link out over https, public broadcasters first', tv[0].tag === 'Public broadcaster' && tv.every((c) => c.h.startsWith('https://') && c.rel.includes('noopener')), `${tv.length} links; first: ${tv[0].t} (${tv[0].tag})`);
    check('M6: no video or iframe on the page', await mp.evaluate(() => document.querySelectorAll('video, iframe, audio').length) === 0);

    await mp.locator('#about-link').click();
    const about = await mp.locator('#about').textContent();
    const need = ['Source: World Bank, World Development Indicators (CC BY 4.0)', 'News data: The GDELT Project', 'GNU General Public License v3.0', 'André Ourednik', 'Wikidata', 'Natural Earth', 'iptv-org', 'globe.gl'];
    const missing = need.filter((t) => !about.includes(t));
    check('M6: About lists every source and the required attributions', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : need.join(' · '));
    await mp.keyboard.press('Escape');
    check('M6: no page errors', m6Errors.length === 0, m6Errors.join(' | '));
    await mp.close();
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
  await page.keyboard.press('Shift+ArrowRight');
  const afterShift = await page.inputValue('#year');
  await page.keyboard.press('PageDown');
  const afterPageDown = await page.inputValue('#year');
  await page.keyboard.press('End');
  const afterEnd = await page.inputValue('#year');
  await page.keyboard.press('Home');
  const afterHome = await page.inputValue('#year');
  check('Slider keys: Right = +1 year, Shift+Right = +10, PageDown = -10, Home and End jump to the ends',
    afterRight === '601' && afterShift === '611' && afterPageDown === '601' && afterEnd === String(new Date().getFullYear()) && afterHome === '600',
    `${afterRight}, ${afterShift}, ${afterPageDown}, ${afterEnd}, ${afterHome}`);
  await page.click('#next-map');
  const afterNextMap = await page.inputValue('#year');
  await page.click('#year-plus');
  const afterPlus = await page.inputValue('#year');
  await page.click('#year-minus');
  await page.click('#prev-map');
  const afterPrevMap = await page.inputValue('#year');
  check('Year buttons: next map jumps 600 to 700, +1 gives 701, previous map returns to 600',
    afterNextMap === '700' && afterPlus === '701' && afterPrevMap === '600', `${afterNextMap}, ${afterPlus}, ${afterPrevMap}`);
  await page.fill('#year-input', '1914');
  await page.press('#year-input', 'Enter');
  await page.waitForFunction(() => /1914/.test(document.querySelector('#snapshot-note').textContent), null, { timeout: 15000 }).catch(() => {});
  const typed = await page.evaluate(() => [document.querySelector('#year').value, document.querySelector('#snapshot-note').textContent]);
  check('Typing a year in the box moves the slider and the map (1914)', typed[0] === '1914' && /1914/.test(typed[1]), typed.join(' | '));
  await page.fill('#year-input', '99999');
  await page.press('#year-input', 'Enter');
  const clamped = await page.inputValue('#year');
  check('A typed year past the end is clamped to the present', clamped === String(new Date().getFullYear()), clamped);
  await page.focus('#year');
  await page.keyboard.press('Home');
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

  // Legend: always explains the colours, present day and historical maps alike.
  await page.evaluate(() => window.__worldGlobe.setYear(new Date().getFullYear()));
  const legendNow = await page.locator('#legend').textContent();
  check('Legend explains the default colours', legendNow.includes('no statistic chosen') && legendNow.includes('Ocean'), legendNow.slice(0, 100));
  await page.evaluate(() => window.__worldGlobe.setYear(1914));
  await page.waitForFunction(() => window.__worldGlobe.current().mode === 1914, null, { timeout: 30000 });
  const legendOld = await page.locator('#legend').textContent();
  check('Legend explains historical colours and edges', legendOld.includes('one ruling power') && legendOld.includes('approximate border'), legendOld.slice(0, 100));
  await page.evaluate(() => window.__worldGlobe.setYear(new Date().getFullYear()));

  // Satellite style: the NASA image loads only when picked, and flat colours come back.
  const texBefore = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('/textures/')));
  check('Satellite image is not loaded until picked', !texBefore);
  await page.selectOption('#view', 'satellite');
  await page.waitForFunction(() => window.__worldGlobe.globe.globeMaterial().map?.image, null, { timeout: 60000 });
  check('Satellite style shows the NASA image and records it in the address', (await page.evaluate(() => location.hash)).includes('view=satellite'));
  await page.selectOption('#view', 'flat');
  await page.waitForFunction(() => window.__worldGlobe.globe.globeMaterial().color?.getHexString() === '0b2545', null, { timeout: 30000 });
  check('Flat style restores the ocean colour and drops the image', await page.evaluate(() => !window.__worldGlobe.globe.globeMaterial().map));

  // M7: zoomable NASA GIBS tiles. Mocked here, so the test runs without internet.
  {
    const gp = await newPage({ viewport: { width: 1280, height: 800 } });
    const gErrors = [];
    gp.on('pageerror', (e) => gErrors.push(e.message));
    const tile = readFileSync('public/textures/earth-blue-marble-2048.jpg');
    let gibsRequests = 0;
    await gp.route('https://gibs.earthdata.nasa.gov/**', (r) => {
      gibsRequests++;
      r.fulfill({ status: 200, contentType: 'image/jpeg', headers: { 'Access-Control-Allow-Origin': '*' }, body: tile });
    });
    await gp.goto(URL);
    await gp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    check('M7: no GIBS request until the style is picked', gibsRequests === 0, `${gibsRequests} requests`);
    await gp.selectOption('#view', 'gibs');
    await gp.waitForFunction(() => typeof window.__worldGlobe.globe.globeTileEngineUrl() === 'function', null, { timeout: 30000 });
    await gp.evaluate(() => window.__worldGlobe.globe.resumeAnimation());
    await gp.waitForTimeout(3000);
    await gp.evaluate(() => window.__worldGlobe.globe.pauseAnimation());
    const legendG = await gp.locator('#legend').textContent();
    check('M7: GIBS style loads tiles, credits NASA GIBS and goes into the address', gibsRequests > 0 && legendG.includes('NASA GIBS')
      && (await gp.evaluate(() => location.hash)).includes('view=gibs'), `${gibsRequests} tile requests`);
    await gp.selectOption('#view', 'flat');
    const before = gibsRequests;
    await gp.evaluate(() => window.__worldGlobe.globe.resumeAnimation());
    await gp.waitForTimeout(2000);
    await gp.evaluate(() => window.__worldGlobe.globe.pauseAnimation());
    check('M7: switching away stops GIBS requests', gibsRequests === before && !(await gp.evaluate(() => window.__worldGlobe.globe.globeTileEngineUrl())),
      `${gibsRequests - before} new requests after switching`);
    check('M7: no page errors', gErrors.length === 0, gErrors.join(' | '));
    await gp.close();

    // GIBS unreachable: the single NASA image is shown instead, with a short message.
    const bp = await newPage({ viewport: { width: 1280, height: 800 } });
    await bp.route('https://gibs.earthdata.nasa.gov/**', (r) => r.abort());
    await bp.goto(URL);
    await bp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    await bp.selectOption('#view', 'gibs');
    await bp.waitForFunction(() => window.__worldGlobe.current().view === 'satellite', null, { timeout: 30000 });
    await bp.waitForFunction(() => window.__worldGlobe.globe.globeMaterial().map?.image, null, { timeout: 60000 });
    // The message replaces "Loading…" on the frame after the image arrives: wait for it.
    await bp.waitForFunction(() => document.getElementById('status').textContent.includes("can't be reached"), null, { timeout: 15000 }).catch(() => {});
    const msg = await bp.locator('#status').textContent();
    check('M7: with GIBS blocked, the single image is shown with a message', msg.includes("can't be reached"), msg);
    await bp.close();

    // Real tiles, only where the internet is reachable (CI): screenshots at three zoom levels.
    if (process.env.GIBS_LIVE === '1') {
      const lp = await newPage({ viewport: { width: 1280, height: 800 } });
      await lp.goto(URL);
      await lp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
      await lp.selectOption('#view', 'gibs');
      await lp.waitForFunction(() => typeof window.__worldGlobe.globe.globeTileEngineUrl() === 'function', null, { timeout: 30000 });
      // Report only: a slow or unreachable NASA server must not fail CI (RULES K9).
      // Software WebGL is too slow to screenshot while the globe renders, so it is
      // paused after the tiles have had time to load.
      try {
        for (const [name, alt] of [['globe', 2.5], ['region', 0.6], ['city', 0.05]]) {
          await lp.evaluate((a) => { const g = window.__worldGlobe.globe; g.resumeAnimation(); g.pointOfView({ lat: 48.86, lng: 2.35, altitude: a }, 0); }, alt);
          await lp.waitForTimeout(10000);
          await lp.evaluate(() => window.__worldGlobe.globe.pauseAnimation());
          await lp.screenshot({ path: `test-results/m7-gibs-${name}.png`, timeout: 60000 });
        }
        console.log('NOTE  M7: real GIBS screenshots saved in test-results/ (CI artifact "screenshots")');
      } catch (err) {
        console.log(`NOTE  M7: real GIBS screenshots not taken: ${err.message.split('\n')[0]}`);
      }
      await lp.close();
    }
  }

  // M8: live TV. Fixture entries (served by a route mock): real entries need the owner's check.
  {
    const lp = await newPage({ viewport: { width: 1280, height: 800 } });
    const lErrors = [];
    lp.on('pageerror', (e) => lErrors.push(e.message));
    const fixture = { source: 'fixture', rule: 'fixture', countries: { DEU: [
      { id: 'fixture-yt', n: 'Fixture TV', tier: 2, proof: 'https://example.org/live', verified: '2026-12-12', yv: 'aaaaaaaaaaa' },
      { id: 'fixture-hls', n: 'Fixture Stream', tier: 3, proof: 'https://example.org/stream', verified: '2026-12-12', stream: 'https://example.invalid/live.m3u8' },
    ] } };
    await lp.route('**/data/tv-embeds.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture) }));
    const external = [];
    await lp.route(/youtube-nocookie\.com|youtube\.com|example\.invalid/, (r) => { external.push(r.request().url()); r.fulfill({ status: 200, contentType: 'text/html', body: '<p>fixture player</p>' }); });
    await lp.goto(URL);
    await lp.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
    await lp.evaluate(() => window.__worldGlobe.select('DEU'));
    await lp.waitForSelector('#panel-tv-live .live-btn', { timeout: 15000 });
    const btns = lp.locator('#panel-tv-live .live-btn');
    check('M8 (fixture): verified live channels listed first, with a labelled Play button and proof link',
      await btns.count() === 2 && (await btns.first().getAttribute('aria-label')) === 'Watch Fixture TV live'
      && (await lp.locator('#panel-tv-live a').first().getAttribute('href')) === 'https://example.org/live');
    check('M8 (fixture): nothing loads from YouTube or a stream host before Play', external.length === 0
      && await lp.evaluate(() => document.querySelectorAll('iframe, video').length) === 0, external.join(' '));
    await btns.first().focus();
    await lp.keyboard.press('Enter');
    const src = await lp.locator('#panel-tv-live iframe').getAttribute('src');
    check('M8 (fixture): Play (by keyboard) opens YouTube\'s privacy-enhanced embed, no autoplay',
      src === 'https://www.youtube-nocookie.com/embed/aaaaaaaaaaa' && !/autoplay/.test(src), src);
    await lp.keyboard.press('Enter');
    check('M8 (fixture): Stop removes the player', await lp.locator('#panel-tv-live iframe').count() === 0);
    await btns.nth(1).click();
    const note = await lp.locator('#panel-tv-live li').nth(1).textContent();
    const hlsNative = await lp.evaluate(() => Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl')));
    check('M8 (fixture): a stream this browser can\'t play says so and links to the broadcaster',
      hlsNative ? await lp.locator('#panel-tv-live video').count() === 1 : note.includes("can't play this stream here"), hlsNative ? 'native HLS' : note.slice(0, 90));
    await btns.first().click();
    await lp.click('#panel-close');
    check('M8 (fixture): closing the panel removes any player', await lp.evaluate(() => document.querySelectorAll('iframe, video').length) === 0);
    check('M8: no page errors', lErrors.length === 0, lErrors.join(' | '));
    await lp.close();
  }

  // Phone (390 px wide)
  const phone = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(URL);
  await phone.waitForFunction(() => window.__worldGlobe, null, { timeout: 30000 });
  await phone.evaluate(() => window.__worldGlobe.select('BFA'));
  const box = await phone.locator('#panel').boundingBox();
  const sideways = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('Phone: panel is a bottom sheet', box && Math.round(box.y + box.height) === 844 && Math.round(box.width) === 390, JSON.stringify(box));
  check('Phone: no sideways scroll', !sideways);
  const fit = await phone.evaluate(() => ({ globe: window.__worldGlobe.globe.height(), sheetTop: Math.round(document.querySelector('#panel').getBoundingClientRect().top) }));
  check('Phone: the globe is framed above the open bottom sheet', fit.globe <= fit.sheetTop && fit.globe >= 200, JSON.stringify(fit));
  await phone.screenshot({ path: 'test-results/phone.png' });

  await checkPlayback(newPage, URL);
  await checkStartup(newPage, URL);
  await checkAtlas(browser, URL);
  await checkRelease(newPage, URL);
  await checkTopicNavigation(newPage, URL);

  // WebGL disabled
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  const noGl = await ctx.newPage();
  await noGl.goto(URL);
  await noGl.waitForTimeout(1500);
  check('WebGL off: fallback message shown', await noGl.locator('#fallback').isVisible());
  await checkTeacher(noGl, URL, browser);
} finally {
  await browser.close();
  server.stop();
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  (' + r.detail + ')' : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
