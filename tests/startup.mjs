// Hold the vendor script to exercise cold loading without a timing threshold.
import assert from 'node:assert/strict';

export async function checkStartup(newPage, url) {
  const page = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/vendor/globe.gl-*.min.js', async (route) => {
    await gate;
    await route.continue();
  });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    const contexts = new Set();
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const ctx = get.call(this, type, ...rest);
      if (ctx && type.startsWith('webgl')) contexts.add(ctx);
      return ctx;
    };
    window.glContextCount = () => contexts.size;
  });
  try {
    const map = page.waitForResponse('**/data/countries-50m.json');
    await page.goto(url, { waitUntil: 'commit' });
    assert.ok((await map).ok());
    assert.ok(await page.isVisible('#status'));
    assert.ok(await page.isHidden('#view'));
    assert.ok(await page.evaluate(() => !window.Globe && document.querySelector('#search').inert));
    await page.screenshot({ path: 'test-results/startup.png' });
    await page.press('#about-link', 'Enter');
    await page.waitForSelector('#about[open]');
    await page.keyboard.press('Escape');
    release();
    await page.waitForFunction(() => window.__worldGlobe);
    assert.equal(await page.evaluate(() => window.glContextCount()), 1);
    assert.ok(await page.isHidden('#status'));
    await page.fill('#search-input', 'DEU');
    await page.press('#search-input', 'Enter');
    assert.equal(await page.innerText('#panel-name'), 'Germany');
    assert.deepEqual(errors, []);
    console.log('PASS  Map and About load before the renderer, one WebGL context and keyboard search after startup');
  } finally {
    release();
    await page.close();
  }

  const failed = await newPage({ viewport: { width: 320, height: 568 } });
  try {
    await failed.route('**/vendor/globe.gl-*.min.js', (route) => route.abort());
    await failed.goto(url);
    await failed.waitForSelector('#fallback');
    assert.match(await failed.innerText('#fallback-reason'), /renderer did not load/);
    assert.ok(await failed.isHidden('#webgl-tip'));
    assert.ok(await failed.isVisible('#fallback a[href="teacher.html"]'));
    console.log('PASS  Failed renderer keeps the teacher guide and gives a network recovery message');
  } finally {
    await failed.close();
  }
}
