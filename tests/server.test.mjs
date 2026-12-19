import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startServer } from './server.mjs';

test('parallel test servers use different ports and serve this checkout', async () => {
  const a = await startServer();
  let b;
  try {
    b = await startServer();
    assert.notEqual(a.url, b.url);
    for (const server of [a, b]) {
      for (const path of ['index.html', 'src/main.js', 'data/topics.json']) {
        const response = await fetch(server.url + path);
        assert.equal(response.ok, true);
        assert.equal(await response.text(), await readFile('public/' + path, 'utf8'));
      }
    }
  } finally {
    a.stop();
    b?.stop();
  }
});
