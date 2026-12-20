import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoke } from '../scripts/smoke-atlas.mjs';
import { startServer } from './server.mjs';

test('read-only atlas smoke separates transport, release and data failures', async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const replace = (path, response) => smoke(server.url, (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(url.origin + '/', server.url);
    return url.pathname === path ? response : fetch(url, options);
  });
  await assert.rejects(replace('/', new Response('', { status: 503 })), /HOST index.html.*503/);
  await assert.rejects(replace('/src/main.js', new Response('fallback')), /HOST src\/main.js.*content type/);
  await assert.rejects(replace('/', new Response('old', { headers: { 'Content-Type': 'text/html' } })), /VERSION index/);
  const path = '/data/news/index.json';
  const fetched = '2026-12-19T00:00:00Z';
  for (const counts of [{ '../': 1 }, { AAA: -1 }, {}, { AAA: 21 }]) {
    await assert.rejects(replace(path, Response.json({ fetched, counts })), /DATA invalid news index/);
  }
  for (const bad of [{ failed: [] }, { attempts: { DEU: 'unknown' } }, { emptyAt: { DEU: fetched } }]) {
    await assert.rejects(replace(path, Response.json({ fetched, counts: { DEU: 1 }, ...bad })), /DATA invalid news/);
  }
  await assert.rejects(replace(path, new Response('{', { headers: { 'Content-Type': 'application/json' } })),
    /DATA invalid JSON/);
});

test('a retained file with a confirmed empty interval counts as empty', async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const fetched = '2026-12-19T11:00:00Z';
  const index = { fetched, counts: { DEU: 0 }, failed: { DEU: 'fetch failed' }, emptyAt: { DEU: fetched } };
  const article = { title: 'Fixture', url: 'https://test.example/', domain: 'test.example', seen: fetched };
  const get = (url, options) => {
    if (url.pathname === '/data/news/index.json') return Response.json(index);
    if (url.pathname === '/data/news/DEU.json') return Response.json({ key: 'DEU', articles: [article] });
    return fetch(url, options);
  };
  const result = await smoke(server.url, get);
  assert.equal(result.sample, 'DEU');
  assert.equal(result.reportedFailures, 1);
  delete index.emptyAt;
  await assert.rejects(smoke(server.url, get), /DATA inconsistent news sample DEU/);
});
