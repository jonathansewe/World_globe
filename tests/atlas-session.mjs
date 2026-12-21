// Run node tests/atlas-session.mjs after installing Playwright Chromium.
// Five-minute local SwiftShader exercise. Reports JS heap and DOM samples, not device performance.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const server = await startServer();
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(String(r.status())); });
  await page.route('**/*', (r) => r.request().url().startsWith(server.url) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.lostContexts = 0;
    document.addEventListener('webglcontextlost', () => window.lostContexts++, true);
  });
  await page.goto(server.url + '#major=off');
  await page.waitForFunction(() => window.__worldGlobe && !document.querySelector('#wars-toggle').checked);
  const cdp = await page.context().newCDPSession(page);
  async function cycle() {
    for (const [id, year] of [['rivers', 2022], ['rail', 1863]]) {
      await page.tap('#layers > summary');
      await page.selectOption('#topic', id);
      await page.waitForFunction((value) => !document.querySelector('#layers').open &&
        document.querySelector('#year-label').textContent === value, String(year));
      await page.tap('#year-plus');
      await page.waitForFunction((value) => document.querySelector('#year-label').textContent === value, String(year + 1));
    }
    await page.tap('#layers > summary');
    await page.tap('#open-classroom');
    await page.waitForSelector('#lesson-prompt');
    await page.keyboard.press('Escape');
    await page.tap('#layers > summary');
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => window.lostContexts), 0);
  }
  async function sample() {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    const { nodes, documents, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    const seconds = Math.round((performance.now() - start) / 1000);
    console.log(JSON.stringify({ seconds, cycles, heapMiB: +(usedSize / 1048576).toFixed(2), nodes, documents, jsEventListeners }));
    return usedSize;
  }
  await cycle();
  const start = performance.now();
  let cycles = 0;
  const before = await sample();
  let next = 60000;
  while (performance.now() - start < 300000) {
    await cycle();
    cycles++;
    if (performance.now() - start >= next && next < 300000) {
      await sample();
      next += 60000;
    }
  }
  const after = await sample();
  console.log('SwiftShader, active rendering. Post-GC JS heap change in MiB', ((after - before) / 1048576).toFixed(2));
} finally {
  await browser?.close();
  server.stop();
}
