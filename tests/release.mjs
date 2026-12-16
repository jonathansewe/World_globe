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
  for (const [id, year] of Object.entries({ volcanoes: 1980, tectonics: 1906, earthquakes: 1964,
    migration: 1916, cities: 1956, trade: 1821, ozone: 1979 })) {
    await page.selectOption('#topic', id);
    await page.waitForFunction((y) => Number(document.querySelector('#year-label').textContent) === y, year);
    assert.match(await page.innerText('#topic-status'), /Cyan/);
    assert.match(await page.locator('#topic-source a').first().getAttribute('href'), /^https:/);
  }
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
  console.log('PASS  Shared views, time controls, failed jumps, nine topics and classroom queue');
}
