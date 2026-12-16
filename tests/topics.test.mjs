import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { topicLoader, validateTopics } from '../public/src/topics.js';
const read = (path) => JSON.parse(readFileSync(path));
const data = read('public/data/topics.json');
test('case studies match their sources and menu', () => {
  assert.deepEqual(validateTopics(data.topics), read('data-src/topics.json'));
  const html = readFileSync('public/index.html', 'utf8');
  for (const row of data.topics) assert.ok(html.includes('value="' + row.id + '"'));
});
test('fixture: reject corrupt records and retry failed topic loads', async () => {
  const row = data.topics[0];
  for (const patch of [{ lat: 95 }, { url: 'javascript:bad' }, { end: row.start - 1 }]) {
    assert.throws(() => validateTopics([{ ...row, ...patch }]), /Invalid/);
  }
  assert.throws(() => validateTopics([row, row]), /duplicate/);
  let calls = 0;
  const load = topicLoader(async () => { if (!calls++) throw Error('offline'); return data; });
  await assert.rejects(load(), /offline/);
  await Promise.all([load(), load()]);
  assert.equal(calls, 2);
});
test('NASA annual maxima retain the 1995 gap and cited endpoints', () => {
  const values = data.topics.find((row) => row.id === 'ozone').observations;
  assert.equal(Object.keys(values).length, 46);
  assert.equal(values[1979], 1.1);
  assert.equal(values[1995], undefined);
  assert.equal(values[2025], 22.9);
});
