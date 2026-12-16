// Visual and input checks against public/ served at the same root users visit.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';

export async function checkAtlas(browser, url) {
  for (const [width, height] of [[1280, 800], [390, 844], [320, 568]]) {
    const phone = width <= 600;
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__worldGlobe?.globe.polygonsData().length);
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      window.__worldGlobe.globe.pauseAnimation();
    });
    await page.screenshot({ path: 'test-results/atlas-' + width + '.png', timeout: 60000 });
    const fit = await page.evaluate(() => {
      const boxes = ['#mast', '#search', '#layers', '#controls', '#zoom', 'footer']
        .map((s) => document.querySelector(s).getBoundingClientRect());
      return boxes.every((a, i) => a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight &&
        boxes.slice(i + 1).every((b) => b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top));
    });
    assert.ok(fit, 'Non-overlapping controls at ' + width);
    assert.equal(await page.evaluate(() => window.__worldGlobe.globe.controls().autoRotate), false);
    if (phone) {
      const frame = await page.evaluate(() => {
        const globe = window.__worldGlobe.globe;
        const camera = globe.camera();
        const box = globe.renderer().domElement.getBoundingClientRect();
        // Project the sphere's silhouette with the current perspective camera.
        const distance = camera.position.length() / globe.getGlobeRadius();
        const radius = box.height / (2 * Math.tan(camera.fov * Math.PI / 360) * Math.sqrt(distance ** 2 - 1));
        const mid = box.top + box.height / 2;
        return {
          above: mid - radius - document.querySelector('#search').getBoundingClientRect().bottom,
          below: document.querySelector('#zoom').getBoundingClientRect().top - mid - radius,
        };
      });
      assert.ok(frame.above >= 0 && frame.below >= 0, 'Globe clears controls at ' + width + ' ' + JSON.stringify(frame));
      await page.tap('#layers > summary');
    }
    assert.ok(await page.isVisible('#view'));
    await page.press('#layers > summary', 'Enter');
    assert.ok(await page.isHidden('#view'));
    await page.fill('#search-input', 'Japan');
    await page.click('#search button');
    assert.equal(await page.innerText('#panel-name'), 'Japan');
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#panel'));
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS  Atlas controls, layers, search and dismissal at ' + width);
  }
}

if (process.argv[1] === import.meta.filename) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { await checkAtlas(browser, process.argv[2]); } finally { await browser.close(); }
}
