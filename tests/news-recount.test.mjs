// Offline fixtures only. The command runs in an isolated directory and never
// reads or writes the checkout's country files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

test('fixture: offline recount preserves metadata and files and honors a later empty check', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'atlas-recount-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const dir = join(cwd, 'public/data/news');
  await mkdir(dir, { recursive: true });
  const file = (key) => join(dir, key + '.json');
  const stamp = '2026-12-19T11:00:00Z';
  const seen = '2026-12-18T12:00:00Z';
  const valid = { title: 'Fixture', domain: 'news.example', url: 'https://news.example/article', seen };
  const index = { fetched: stamp, counts: { DEU: 2, CYP: 1 }, failed: { DEU: 'fetch failed' },
    attempts: { DEU: stamp, CYP: stamp }, emptyAt: { CYP: stamp } };
  await writeFile(file('index'), JSON.stringify(index));
  const saved = {
    DEU: JSON.stringify({ key: 'DEU', fetched: seen, articles: [valid, { ...valid, url: 'http://news.example/old' }] }),
    CYP: JSON.stringify({ key: 'CYP', fetched: seen, articles: [valid] }),
  };
  for (const [key, data] of Object.entries(saved)) await writeFile(file(key), data);
  const script = fileURLToPath(new URL('../scripts/recount-news.mjs', import.meta.url));
  const recount = () => execFileSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  recount();
  assert.deepEqual(JSON.parse(await readFile(file('index'), 'utf8')), { ...index, counts: { DEU: 1, CYP: 0 } });
  assert.equal(recount(), '');
  for (const [key, data] of Object.entries(saved)) assert.equal(await readFile(file(key), 'utf8'), data);
});
