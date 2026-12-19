import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { observationLabel, topicLoader, validateTopics } from '../public/src/topics.js';
const read = (path) => JSON.parse(readFileSync(path));
const data = read('public/data/topics.json');
test('case studies match their sources and menu', () => {
  assert.deepEqual(validateTopics(data.topics), read('data-src/topics.json'));
  const html = readFileSync('public/index.html', 'utf8');
  const menu = html.split('<select id="topic">')[1].split('</select>')[0];
  const choices = [...menu.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map((m) => m.slice(1));
  assert.equal(choices.length, 20);
  assert.deepEqual(choices.sort(), data.topics.map((r) => [r.id, r.theme]).sort());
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

test('point readings and annual maxima preserve their dates, units and gaps', () => {
  const rivers = data.topics.find((r) => r.id === 'rivers');
  const ozone = data.topics.find((r) => r.id === 'ozone');
  assert.equal(observationLabel(rivers, 2022), '8 Oct 2022 · 19.59 m');
  assert.equal(observationLabel(rivers, 2023), '3 Oct 2023 · 15.14 m');
  assert.equal(observationLabel(rivers, 2024), '');
  assert.equal(observationLabel(ozone, 1995), '');
  assert.equal(observationLabel(ozone, 1979), '1979 maximum · 1.1 million km²');
});

test('fixture: reject missing source locations and inconsistent observations', () => {
  const r = data.topics.find((row) => row.id === 'rivers');
  for (const patch of [{ dates: {} }, { dates: { ...r.dates, 2023: '2023-02-30' } },
    { unit: 'million km²' }, { observations: {} }, { location: '' }, { ne: -1 }]) {
    assert.throws(() => validateTopics([{ ...r, ...patch }]), /Invalid/);
  }
});
