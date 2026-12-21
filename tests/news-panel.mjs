// Exercise Search and the country panel with saved snapshots, never a live provider.
import assert from 'node:assert/strict';

export async function checkNewsPanel(newPage, url) {
  const page = await newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { URL.canParse = undefined; });
  const now = new Date().toISOString();
  const old = new Date(Date.now() - 86400000).toISOString();
  const valid = { title: 'Fixture article', domain: 'news.example', url: 'https://news.example/article', seen: now };
  const invalid = [{ ...valid, url: 'http://news.example/legacy' }, { ...valid, url: 'https://bad host' }, null];
  const snapshots = {
    index: {
      counts: { DEU: 1, JPN: 0, CAN: 0, CYP: 0, FRA: 1, BRA: 1, NZL: 0, KEN: 0 },
      emptyAt: { CYP: now, KEN: old },
      failed: { BRA: 'rate limited', ESP: 'fetch failed', KEN: 'fetch failed' },
      attempts: { BRA: now, ESP: now, KEN: now },
    },
    FRA: { key: 'FRA', checkedAt: old, articles: [valid] },
    BRA: { key: 'BRA', checkedAt: old, articles: [valid] },
    NZL: { key: 'NZL', checkedAt: old, articles: [] },
    KEN: { key: 'KEN', checkedAt: old, articles: [valid] },
    CYP: { key: 'CYP', fetched: old, articles: [valid] },
    DEU: { key: 'DEU', fetched: now, checkedAt: now, articles: [...invalid, valid] },
    JPN: { key: 'JPN', fetched: old, articles: invalid },
    CAN: { key: 'CAN', fetched: now, checkedAt: now, articles: [] },
  };
  const requested = [];
  await page.route('**/data/news/*.json', (route) => {
    const key = route.request().url().split('/').pop().replace('.json', '');
    requested.push(key);
    return route.fulfill({ json: snapshots[key] });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__worldGlobe);
  const links = page.locator('#panel-news-list a');
  const state = page.locator('#panel-news-state');
  const meta = page.locator('#panel-news-meta');
  async function search(code, expected) {
    await page.fill('#search-input', code);
    await page.press('#search-input', 'Enter');
    await page.waitForFunction((text) => document.querySelector('#panel-news-meta').textContent.includes(text),
      expected || ' UTC');
  }
  await search('DEU');
  assert.equal(await links.count(), 1);
  assert.equal(await links.first().getAttribute('href'), valid.url);
  assert.ok(await state.isHidden());
  await search('JPN');
  assert.equal(await links.count(), 0);
  assert.match(await meta.textContent(), /outlets based in Japan.*Collection run began/);
  assert.match(await state.textContent(), /Older snapshot.*no usable HTTPS/);
  assert.doesNotMatch(await state.textContent(), /No recent articles/);
  await search('CAN');
  assert.equal(await links.count(), 0);
  assert.match(await meta.textContent(), /outlets based in Canada.*Checked/);
  assert.match(await state.textContent(), /^No recent articles/);
  // A later empty window must take priority over the retained nonempty file.
  await search('CYP');
  assert.equal(await links.count(), 0);
  assert.equal(requested.includes('CYP'), false);
  assert.ok((await meta.textContent()).includes('Checked ' + now.slice(0, 19).replace('T', ' ') + ' UTC'));
  assert.match(await state.textContent(), /^No recent articles/);
  const stamp = (iso) => iso.slice(0, 19).replace('T', ' ') + ' UTC';
  await search('FRA');
  assert.match(await state.textContent(), /Older snapshot/);
  assert.equal(await links.count(), 1);
  await search('BRA');
  assert.ok((await meta.textContent()).includes('Brazil · Checked ' + stamp(old)));
  assert.ok((await state.textContent()).includes('Collection failed at ' + stamp(now)));
  assert.equal(await links.first().getAttribute('href'), valid.url);
  await search('ESP', 'based in Spain');
  assert.match(await state.textContent(), /Collection failed.*No saved file/);
  assert.equal(await links.count(), 0);
  await search('ITA', 'based in Italy');
  assert.match(await state.textContent(), /haven't been collected/);
  assert.equal(requested.some((key) => ['ESP', 'ITA'].includes(key)), false);
  await search('KEN');
  assert.ok((await meta.textContent()).includes('Kenya · Checked ' + stamp(old)));
  assert.ok((await state.textContent()).includes('Collection failed at ' + stamp(now)));
  assert.equal(requested.includes('KEN'), false);
  assert.equal(await links.count(), 0);
  assert.match(await state.textContent(), /No recent articles in the 24 hours before/);
  await search('NZL');
  assert.match(await state.textContent(), /Older snapshot.*No recent articles in the 24 hours before/);
  assert.equal(await links.count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS  News panel (fixture): mixed, legacy, stale, retained, failed, missing and confirmed empty results without URL.canParse');
}
