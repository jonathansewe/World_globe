import assert from 'node:assert/strict';

// Drive the public URL and wait for real response bodies, including the first
// uncached case study. A dialog close event runs later than dialog.close().
export async function checkTopicNavigation(newPage, url) {
  const page = await newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__worldGlobe);
  await page.evaluate(() => {
    const json = Response.prototype.json;
    Response.prototype.json = async function () {
      const data = await json.call(this);
      if (this.url.endsWith('/topics.json')) {
        await new Promise((resolve) => { window.releaseTopics = resolve; });
      }
      return data;
    };
    window.closes = 0;
    document.querySelector('#deep-time').addEventListener('close', () => window.closes++);
  });
  const go = (hash) => page.evaluate((h) => { location.hash = h; }, hash);
  const state = () => page.evaluate(() => [
    document.querySelector('#topic').value, window.__worldGlobe.topics.id() ?? '',
    document.querySelector('#deep-time').open, location.hash,
  ]);
  const country = async (code, name) => {
    await go('country=' + code);
    await page.waitForFunction((n) => document.querySelector('#panel-name').textContent === n, name);
  };
  const reading = async (id, suffix = '') => {
    await go('topic=' + id + suffix);
    await page.waitForFunction((i) => document.querySelector('#deep-time').open &&
      window.__worldGlobe.topics.id() === i, id);
  };

  await go('topic=drift');
  await page.waitForFunction(() => typeof window.releaseTopics === 'function');
  await country('JPN', 'Japan');
  await page.evaluate(() => window.releaseTopics());
  const afterLoad = await state();

  await reading('ice');
  await country('DEU', 'Germany');
  const afterExit = await state();

  assert.deepEqual(afterLoad, ['', '', false, '#country=JPN'], 'a late topic replaced the new map');
  assert.deepEqual(afterExit, ['', '', false, '#country=DEU'], 'the reading still covers the new map');
  await page.waitForFunction(() => window.closes > 0);

  // Load the year first so the new topic commits before the queued close event.
  await reading('drift', '&year=2022');
  const before = await page.evaluate(() => window.closes);
  await go('topic=rivers&year=2022');
  await page.waitForFunction((n) => window.closes > n, before);
  assert.deepEqual(await state(), ['rivers', 'rivers', false, '#topic=rivers&year=2022'],
    'queued dialog close cleared the new topic');
  assert.match(await page.textContent('#measurement'), /19.59/);

  await reading('ice');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#deep-time').open && !location.hash);
  assert.deepEqual(await state(), ['', '', false, '']);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS  Topic navigation cancels late loads, closes readings and preserves the new map');
}
