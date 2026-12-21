// Hold real border responses after decoding and drive the playback timer by hand.
// No sleep or timing assumption about downloads, rendering, or the CI machine.
import assert from 'node:assert/strict';

export async function checkPlayback(newPage, url) {
  const page = await newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__worldGlobe);
  await page.evaluate(() => {
    const held = new Map();
    const timers = new Map();
    let timerId = 0;
    const json = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await json.call(this);
      const year = Number(this.url.match(/world_(600|700|800|1920)\.json$/)?.[1]);
      if (year) await new Promise((release) => held.set(year, release));
      return body;
    };
    const schedule = window.setTimeout.bind(window);
    const cancel = window.clearTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => {
      if (ms !== 2400) return schedule(fn, ms, ...args);
      const key = --timerId; // Native timers use positive IDs.
      timers.set(key, () => { timers.delete(key); fn(...args); });
      return key;
    };
    window.clearTimeout = (key) => { if (!timers.delete(key)) cancel(key); };
    window.playbackTest = { held, timers };
  });
  const toggle = () => page.press('#play', 'Space');
  const waitForMap = (year) => page.waitForFunction((y) => window.playbackTest.held.has(y), year);
  const release = (year) => page.evaluate((y) => window.playbackTest.held.get(y)(), year);
  const state = () => page.evaluate(() => ({
    mode: window.__worldGlobe.current().mode,
    playing: document.querySelector('#play').getAttribute('aria-pressed') === 'true',
    timers: window.playbackTest.timers.size,
  }));

  // The older advance would see "present" and pause the new session.
  await page.selectOption('#era', '1914');
  await page.waitForFunction(() => window.__worldGlobe.current().mode === 1914);
  await toggle();
  await waitForMap(1920);
  await toggle();
  await page.selectOption('#era', 'present');
  await toggle();
  await waitForMap(600);
  await release(1920);
  assert.deepEqual(await state(), { mode: 'present', playing: true, timers: 0 }, 'stale completion paused restart');

  // Pause alone cancels a pending map and leaves all visible controls in sync.
  await toggle();
  await release(600);
  assert.deepEqual(await state(), { mode: 'present', playing: false, timers: 0 });
  assert.equal(await page.inputValue('#year'), await page.getAttribute('#year', 'max'));
  assert.equal(await page.textContent('#year-label'), 'Present day');
  assert.ok(await page.isHidden('#status'));
  assert.equal(new URL(page.url()).hash, '');

  // Both advances await the same cached promise. Only one may start a timer.
  await page.selectOption('#era', '600');
  await page.waitForFunction(() => window.__worldGlobe.current().mode === 600);
  await toggle();
  await waitForMap(700);
  await toggle();
  await toggle();
  await release(700);
  assert.deepEqual(await state(), { mode: 700, playing: true, timers: 1 }, 'restart scheduled duplicate timers');

  // Run the next tick, then seek with the keyboard while that map is pending.
  await page.evaluate(() => window.playbackTest.timers.values().next().value());
  await waitForMap(800);
  await page.press('#year', 'Home');
  assert.deepEqual(errors, []);
  await release(800);
  assert.deepEqual(await state(), { mode: 600, playing: false, timers: 0 });
  assert.equal(await page.inputValue('#year-input'), '600');
  assert.equal(new URL(page.url()).hash, '#year=600');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS  Playback ignores delayed maps after pause, restart and keyboard seek');
}
