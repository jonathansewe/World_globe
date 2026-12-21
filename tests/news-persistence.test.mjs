// Run the collector only in a temporary copy with fetch replaced before startup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

test('offline collection persists empty, failed and recovered checks separately', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'news-fixture-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const dir of ['public/src', 'public/data/news', 'scripts']) await mkdir(join(cwd, dir), { recursive: true });
  for (const path of ['package.json', 'scripts/fetch-news.mjs', 'public/src/config.js', 'public/src/news.js']) {
    await copyFile(path, join(cwd, path));
  }
  await writeFile(join(cwd, 'public/data/country-index.json'), JSON.stringify({
    countries: { JPN: { fips: 'JA' }, CAN: { fips: 'CA' } },
  }));
  await writeFile(join(cwd, 'offline.mjs'), `
    globalThis.setTimeout = (fn) => setImmediate(fn);
    globalThis.fetch = async (url) => {
      const query = new URL(url).searchParams.get('query');
      const article = { title: 'Fixture', domain: 'test.example', seendate: '20261214T120000Z', url: 'https://test.example/link' };
      if (query === 'sourcecountry:JA') {
        if (process.env.MODE === 'empty') return Response.json({ articles: [] });
        if (process.env.MODE === 'error') return Response.json({ error: 'invalid' });
      }
      return Response.json({ articles: [article] });
    };
  `);
  const get = (key) => readFile(join(cwd, 'public/data/news', key + '.json'), 'utf8');
  async function run(mode, ...keys) {
    execFileSync(process.execPath, ['--import', './offline.mjs', 'scripts/fetch-news.mjs', ...keys],
      { cwd, env: { ...process.env, MODE: mode }, stdio: 'pipe' });
    return JSON.parse(await get('index'));
  }

  const first = await run('good', 'JPN', 'CAN');
  const saved = await get('JPN');
  assert.equal(first.attempts.JPN, JSON.parse(saved).checkedAt);
  const empty = await run('empty', 'JPN');
  assert.ok(Number.isFinite(Date.parse(empty.emptyAt.JPN)));
  assert.equal(empty.emptyAt.JPN, empty.attempts.JPN);
  assert.equal(empty.counts.JPN, 0);
  const failed = await run('error', 'JPN', 'CAN');
  assert.equal(failed.failed.JPN, 'fetch failed');
  assert.ok(Date.parse(failed.attempts.JPN) >= Date.parse(empty.emptyAt.JPN));
  assert.equal(failed.emptyAt.JPN, empty.emptyAt.JPN);
  assert.equal(failed.counts.JPN, 0);
  assert.equal(await get('JPN'), saved);
  await assert.rejects(run('error', 'JPN'), /writing nothing new/);
  assert.deepEqual(JSON.parse(await get('index')), failed);
  const recovered = await run('good', 'JPN');
  assert.equal(recovered.failed.JPN, undefined);
  assert.equal(recovered.emptyAt.JPN, undefined);
  assert.equal(recovered.counts.JPN, 1);
  assert.equal(recovered.attempts.CAN, failed.attempts.CAN);
});
