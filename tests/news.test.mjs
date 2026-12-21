// Unit tests for the GDELT headlines transform and request handling, without the network.
// Usage: node --test tests/news.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanArticles, shouldRetain, gdelt, parseSeen, queryUrl, stalestFirst, MAX_ARTICLES } from '../scripts/fetch-news.mjs';

const art = (n, extra = {}) => ({
  url: `https://news.example/${n}`,
  title: `Headline number ${n}`,
  seendate: `202612${String(10 + (n % 20)).padStart(2, '0')}T120000Z`,
  domain: 'news.example',
  language: 'English',
  ...extra,
});

test('query asks for outlets based in the country, last 24 h, newest first, JSON', () => {
  const u = new URL(queryUrl('GM'));
  assert.equal(u.searchParams.get('query'), 'sourcecountry:GM');
  assert.equal(u.searchParams.get('timespan'), '24h');
  assert.equal(u.searchParams.get('sort'), 'datedesc');
  assert.equal(u.searchParams.get('format'), 'json');
  assert.equal(u.searchParams.get('maxrecords'), String(MAX_ARTICLES));
});

test('seendate is parsed to ISO; bad dates give null', () => {
  assert.equal(parseSeen('20261208T101500Z'), '2026-12-08T10:15:00Z');
  assert.equal(parseSeen('yesterday'), null);
});

test('articles are de-duplicated by URL and by title, newest first, capped at 20', () => {
  const lists = [
    Array.from({ length: 30 }, (_, i) => art(i)),
    [art(3), art(99, { title: 'HEADLINE   number 5!' })], // same URL / same title after normalising
  ];
  const out = cleanArticles(lists);
  assert.equal(out.length, MAX_ARTICLES);
  assert.equal(new Set(out.map((a) => a.url)).size, out.length);
  // "Headline number 5" and its re-post /99 normalise to the same title: only one survives.
  assert.equal(out.filter((a) => /\/(5|99)$/.test(a.url)).length, 1);
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].seen >= out[i].seen);
});

test('non-HTTPS links, empty titles and undated items are dropped; markup is kept as plain text', () => {
  const out = cleanArticles([[
    art(1, { url: 'javascript:alert(1)' }),
    art(2, { title: '   ' }),
    art(3, { seendate: 'nope' }),
    art(4, { title: '<img src=x onerror=alert(1)>' }),
  ]]);
  assert.deepEqual(out.map((a) => a.title), ['<img src=x onerror=alert(1)>']); // the UI renders it with textContent
});

test('a rate-limit reply (HTTP 200 with a text body) is retried, then succeeds', async () => {
  const replies = [
    new Response('Please limit requests to one every 5 seconds', { status: 200 }),
    new Response(JSON.stringify({ articles: [art(1)] }), { status: 200 }),
  ];
  const waits = [];
  const out = await gdelt('GM', { fetchImpl: async () => replies.shift(), sleep: async (ms) => { waits.push(ms); } });
  assert.equal(out.length, 1);
  assert.equal(waits.length, 1);
  assert.ok(waits[0] >= 20_000, 'backs off at least 20 s after a rate limit');
});

test('HTTP 429 three times gives up with an error instead of an empty list', async () => {
  await assert.rejects(
    gdelt('GM', { fetchImpl: async () => new Response('', { status: 429 }), sleep: async () => {} }),
    /rate limited/,
  );
});

test('an empty body means "no articles", not an error', async () => {
  const out = await gdelt('GM', { fetchImpl: async () => new Response('', { status: 200 }), sleep: async () => {} });
  assert.deepEqual(out, []);
});

test('fixture: mixed GDELT results keep usable HTTPS rows without retrying', async () => {
  const good = art(1, { title: 'Editors limit requests for comment' });
  const mixed = [art(2, { url: 'http://news.example/two' }), {}, null, art(3, { domain: ' ' }),
    art(4, { title: 45 }), art(5, { url: 'https://bad host/path' }), good, art(6)];
  const result = await gdelt('GM', { tries: 1, fetchImpl: async () => Response.json({ articles: mixed }) });
  assert.deepEqual(result, [good, art(6)]);
  assert.deepEqual(cleanArticles([mixed]), cleanArticles([result]));
  assert.deepEqual(cleanArticles([result]).map((a) => a.url), [art(6).url, good.url]);
});

test('fixture: an unusable nonempty response fails instead of claiming a fresh empty check', async () => {
  for (const url of ['http://news.example/x', 'https://', 'https://bad host', '/relative',
    'https://user:pass@news.example/', 'https://news.example/\npath']) {
    const articles = [art(1, { url })];
    assert.deepEqual(cleanArticles([articles]), []);
    await assert.rejects(gdelt('GM', { tries: 1, fetchImpl: async () => Response.json({ articles }) }), /Invalid GDELT/);
  }
  await assert.rejects(gdelt('GM', { tries: 1, fetchImpl: async () => Response.json({ error: 'failed', articles: [] }) }), /Invalid GDELT/);
  assert.deepEqual(await gdelt('GM', { fetchImpl: async () => Response.json({ articles: [] }) }), []);
});

test('stalestFirst: never-collected countries come first, then the oldest file, ties by key', () => {
  const order = stalestFirst(['DEU', 'FRA', 'ITA', 'ESP'], { DEU: '2026-12-14T06:00:00Z', FRA: '2026-12-13T06:00:00Z', ITA: undefined });
  assert.deepEqual(order, ['ESP', 'ITA', 'FRA', 'DEU']);
});

import { newsStatus, usableArticles } from '../public/src/news.js';

test('fixture: legacy counts include only articles that the panel can use', () => {
  const [good] = cleanArticles([[art(1)]]);
  const bad = [null, { ...good, url: 'http://news.example/old' }, { ...good, title: ' ' },
    { ...good, domain: {} }, { ...good, seen: '2026-02-31T00:00:00Z' }, { ...good, url: 'https://[broken' }];
  assert.deepEqual(usableArticles(bad), []);
  assert.deepEqual(usableArticles([good, ...bad]), [good]);
});

test('fixture: missing arrays, malformed rows and impossible dates cannot replace good files', async () => {
  for (const body of [{}, { articles: null }, { articles: [{}] }, { articles: [art(0, { seendate: '20260231T115500Z' })] }]) {
    await assert.rejects(gdelt('GM', { tries: 1, fetchImpl: async () => Response.json(body) }), /Invalid GDELT/);
  }
  assert.deepEqual(await gdelt('GM', { fetchImpl: async () => Response.json({ articles: [] }) }), []);
});

test('fixture: separate empty, stale, missing and failed snapshots, label legacy times', () => {
  const checkedAt = '2026-12-15T12:03:01Z';
  const now = Date.parse(checkedAt);
  const file = { checkedAt, articles: [] };
  assert.equal(newsStatus({}, 'A', file, now).warning, '');
  assert.match(newsStatus({}, 'A', file, now + 21600001).warning, /Older/);
  assert.match(newsStatus({}, 'A', null).warning, /collected yet/);
  const failed = { failed: { A: 'fetch failed' }, attempts: { A: checkedAt } };
  assert.match(newsStatus(failed, 'A', file).warning, /12:03:01 UTC.*previous/);
  assert.match(newsStatus(failed, 'A', null).warning, /No saved file/);
  assert.match(newsStatus({}, 'A', { fetched: checkedAt }).when, /run began/);
});

test('fixture: an empty window cannot overwrite an earlier nonempty file', () => {
  const prior = { articles: [art(1)] };
  assert.equal(shouldRetain([], prior), true);
  assert.equal(shouldRetain([art(2)], prior), false);
  assert.equal(shouldRetain([], null), false);
});
