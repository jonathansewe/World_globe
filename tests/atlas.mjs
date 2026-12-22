// Visual and input checks against public/ served at the same root users visit.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';

// Start and finish with Layers closed so the search and panel checks can follow.
export async function checkEscape(page) {
  const focused = (selector) => page.locator(selector).evaluate((el) => document.activeElement === el);
  const summary = '#layers > summary';
  assert.ok(await page.isHidden('#view'));
  await page.press('#search-input', 'Escape');
  assert.ok(await focused('#search-input'), 'Escape with nothing open keeps focus in Search');
  await page.press('#home', 'Escape');
  assert.ok(await focused('#home'), 'Escape with nothing open keeps focus on the current button');

  await page.press(summary, 'Enter');
  await page.fill('#search-input', 'Japan');
  await page.keyboard.press('Escape');
  assert.ok(await focused('#search-input'));
  assert.equal(await page.inputValue('#search-input'), '');
  assert.ok(await page.isVisible('#view'), 'Native search dismissal leaves Layers open');

  await page.press('#about-link', 'Enter');
  await page.waitForSelector('#about[open]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#about', { state: 'hidden' });
  assert.ok(await page.isVisible('#view'), 'Native dialog dismissal leaves Layers open');
  await page.press('#wars-toggle', 'Escape');
  assert.ok(await page.isHidden('#view'));
  assert.ok(await focused(summary), 'Closing Layers returns focus to its summary');
}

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
    if (width === 390) {
      const frame = await page.evaluate(() => {
        const g = window.__worldGlobe.globe;
        const shapes = g.polygonsData().reduce((count, { geometry }) =>
          count + (geometry.type === 'MultiPolygon' ? geometry.coordinates.length : 1), 0);
        let shells = 0;
        g.scene().traverse((mesh) => {
          if (mesh.geometry?.type === 'ConicPolygonGeometry') shells++;
        });
        return { features: g.polygonsData().length, shapes, shells, calls: g.renderer().info.render.calls };
      });
      assert.equal(frame.features, 242);
      assert.equal(frame.shells, frame.shapes, 'Every map part keeps its mesh');
      // One draw each for the cap, side and outline, with room for the globe and atmosphere.
      assert.ok(frame.calls > 0 && frame.calls <= frame.shapes * 3 + 10, JSON.stringify(frame));
      console.log('PASS  Phone map retains all ' + frame.shells + ' polygon meshes in ' + frame.calls + ' draws');
    }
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
    await checkEscape(page);
    await page.fill('#search-input', 'Japan');
    await page.click('#search button');
    assert.equal(await page.innerText('#panel-name'), 'Japan');
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#panel'));
    await page.fill('#search-input', 'DEU');
    await page.press('#search-input', 'Enter');
    assert.ok(await page.locator('#panel-close').evaluate((el) => el === document.activeElement));
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-controls')), 'panel-stats');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    assert.ok(await page.isHidden('#panel'));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'search-input');
    if (phone) {
      await page.press('#layers > summary', 'Enter');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await page.isHidden('#view'));
      assert.ok(await page.evaluate(() => {
        const el = document.activeElement;
        const b = el.getBoundingClientRect();
        return el.id === 'era' && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }), 'Keyboard focus clears the open sheet');
      await page.setViewportSize({ width: height, height: width });
      await page.waitForFunction(() => !document.querySelector('#layers').open);
      const search = await page.locator('#search').boundingBox();
      const zoom = await page.locator('#zoom').boundingBox();
      assert.ok(search.y + search.height <= zoom.y || search.x + search.width <= zoom.x,
        'Landscape search clears zoom at ' + height);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS  Atlas controls, layers, search and dismissal at ' + width);
  }
}

if (process.argv[1] === import.meta.filename) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { await checkAtlas(browser, process.argv[2]); } finally { await browser.close(); }
}
