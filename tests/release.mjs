// Test public entry points using the same paused SwiftShader page as the smoke suite.
import assert from 'node:assert/strict';

export async function checkRelease(newPage, url) {
  const page = await newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const errors = [];
  const requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(url);
  await page.waitForFunction(() => window.__worldGlobe);
  assert.ok(!requests.some((r) => /topics.json|lessons.json/.test(r)));
  await page.selectOption('#era', '1914');
  await page.waitForSelector('#availability');
  await page.press('#play', 'Space');
  await page.waitForFunction(() => document.querySelector('#year-label').textContent !== '1914');
  await page.press('#play', 'Space');
  assert.equal(await page.textContent('#play'), 'Play');
  await page.uncheck('#wars-toggle');
  for (const [id, year] of Object.entries({ volcanoes: 1980, tectonics: 1906, earthquakes: 1964,
    migration: 1916, cities: 1956, trade: 1821, learning: 1401, rail: 1863, suffrage: 1893,
    canals: 1914, tsunamis: 2004, hurricanes: 2005, agreements: 2015, drought: 2018,
    air: 2021, heat: 2023, rivers: 2022, pollution: 1972, biodiversity: 1992, preparedness: 2015, ozone: 1979 })) {
    await page.selectOption('#topic', id);
    await page.waitForFunction((y) => Number(document.querySelector('#year-label').textContent) === y, year);
    assert.match(await page.innerText('#topic-status'), /Cyan/);
    assert.equal(await page.evaluate(() => window.__worldGlobe.globe.pointsData()[0]?.id), id);
    if (['pollution', 'biodiversity', 'preparedness'].includes(id)) {
      assert.match(await page.innerText('#topic-story'), /\?$/);
      assert.equal(await page.locator('#topic-source a').count(), 2);
      assert.ok(page.url().includes('topic=' + id));
      if (id === 'biodiversity') {
        const layers = await page.locator('#layers').boundingBox();
        const footer = await page.locator('footer').boundingBox();
        assert.ok(layers.y + layers.height <= footer.y, 'Topic controls must clear the footer');
        // Resume the paused smoke renderer so the evidence includes the actual map.
        await page.evaluate(async () => {
          const globe = window.__worldGlobe.globe;
          globe.resumeAnimation();
          for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
          globe.pauseAnimation();
        });
        await page.screenshot({ path: 'test-results/biodiversity.png', timeout: 60000 });
        await page.click('#year-plus');
        await page.waitForFunction(() => document.querySelector('#year-label').textContent === '1993');
        assert.equal(await page.evaluate(() => window.__worldGlobe.globe.pointsData()[0]?.id), id);
      }
      await page.click('#year-plus');
      await page.waitForFunction(() => document.querySelector('#topic-status').textContent.includes('No data'));
      assert.equal(await page.evaluate(() => window.__worldGlobe.globe.pointsData().length), 0);
    }
    if (id === 'rivers') {
      assert.match(await page.innerText('#measurement'), /8 Oct 2022 · 19.59 m/);
      await page.click('#year-plus');
      await page.waitForFunction(() => document.querySelector('#measurement').textContent === '3 Oct 2023 · 15.14 m');
      await page.click('#year-plus');
      await page.waitForFunction(() => document.querySelector('#measurement').hidden);
      assert.equal(await page.evaluate(() => window.__worldGlobe.globe.pointsData().length), 0);
    }
    assert.match(await page.locator('#topic-source a').first().getAttribute('href'), /^https:/);
  }
  const sources = page.locator('#topic-source a');
  assert.equal(await sources.first().getAttribute('href'), 'https://ozonewatch.gsfc.nasa.gov/statistics/annual_data.html');
  assert.equal(await sources.nth(1).getAttribute('href'),
    'https://www.noaa.gov/news-release/noaa-nasa-release-measurements-of-2026-ozone-hole');
  await page.fill('#year-input', '2026');
  await page.press('#year-input', 'Enter');
  await page.waitForFunction(() => document.querySelector('#measurement').textContent.includes('18 September 2026'));
  assert.match(await page.innerText('#measurement'), /Daily peak · 27.1 million km²/);
  assert.match(await page.innerText('#topic-story'), /average was about 25 million km².*1995/);
  await page.fill('#year-input', '1995');
  await page.press('#year-input', 'Enter');
  await page.waitForFunction(() => document.querySelector('#topic-status').textContent.includes('No data'));
  assert.ok(await page.isHidden('#measurement'));
  await page.uncheck('#wars-toggle');
  const shared = page.url();
  assert.match(shared, /topic=ozone.*major=off.*year=1995/);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#topic-status').textContent.includes('No data'));
  assert.equal(await page.inputValue('#topic'), 'ozone');
  assert.ok(!(await page.isChecked('#wars-toggle')));
  await page.selectOption('#era', 'drift');
  await page.waitForSelector('#deep-time[open]');
  await page.click('#deep-next');
  await page.waitForFunction(() => document.querySelector('#deep-title').textContent.includes('ice'));
  await page.keyboard.press('Escape');
  await page.click('#open-classroom');
  await page.waitForSelector('#lesson-source');
  const opened = page.waitForEvent('popup');
  await page.screenshot({ path: 'test-results/classroom-guide.png' });
  await page.click('#classroom a[href="teacher.html"]');
  const sheet = await opened;
  await sheet.waitForSelector('article .discussion');
  assert.equal(await sheet.locator('article').count(), 3);
  await sheet.close();
  await page.click('#next-lesson');
  await page.click('#lesson-tools summary');
  await page.click('#remove-lesson');
  await page.click('#add-lesson');
  await page.click('#next-lesson');
  assert.match(await page.innerText('#lesson-title'), /spiral/);
  assert.ok(requests.every((u) => u.startsWith(url) || u.startsWith('data:')));
  await page.keyboard.press('Escape');
  await page.selectOption('#era', 'present');
  await page.route('**/world_600.json', (route) => route.abort());
  await page.selectOption('#era', '600');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('unavailable'));
  assert.equal(await page.innerText('#year-label'), 'Present day');
  assert.deepEqual(errors, []);
  await page.close();
  const phone = await newPage({ viewport: { width: 390, height: 844 }, hasTouch: true,
    isMobile: true, reducedMotion: 'reduce' });
  await phone.goto(url);
  await phone.waitForFunction(() => window.__worldGlobe);
  await phone.tap('#layers > summary');
  await phone.selectOption('#topic', 'rivers');
  await phone.waitForFunction(() => !document.querySelector('#layers').open);
  await phone.tap('#year-plus');
  await phone.tap('#layers > summary');
  await phone.waitForFunction(() => document.querySelector('#measurement').textContent === '3 Oct 2023 · 15.14 m');
  assert.match(phone.url(), /topic=rivers.*year=2023/);
  assert.equal(await phone.locator('#topic-source a').count(), 2);
  assert.ok(await phone.evaluate(() => {
    const panel = document.querySelector('#layers');
    return panel.scrollWidth <= panel.clientWidth && document.body.scrollWidth <= innerWidth;
  }));
  await phone.screenshot({ path: 'test-results/atlas-river.png', timeout: 60000 });
  await phone.reload();
  await phone.waitForFunction(() => document.querySelector('#measurement').textContent === '3 Oct 2023 · 15.14 m');
  assert.equal(await phone.inputValue('#topic'), 'rivers');
  await phone.close();
  console.log('PASS  Phone selects the Rio Negro, compares samples and restores the shared year');
  console.log('PASS  Shared views, time controls, failed jumps, 23 topics and classroom queue');
}
