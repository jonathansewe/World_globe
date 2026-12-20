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
  assert.equal(choices.length, 23);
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
test('Annual maxima retain the 1995 gap and cited endpoints', () => {
  const values = data.topics.find((row) => row.id === 'ozone').observations;
  assert.equal(Object.keys(values).length, 47);
  assert.equal(values[1979], 1.1);
  assert.equal(values[1995], undefined);
  assert.equal(values[2025], 22.9);
  assert.equal(values[2026], 27.1);
  const row = data.topics.find((r) => r.id === 'ozone');
  assert.equal(observationLabel(row, 2026), '18 September 2026 · Daily peak · 27.1 million km²');
  for (const supplement of [undefined, {}, { ...row.supplement, date: '2025-09-18' },
    { ...row.supplement, url: 'javascript:bad' }]) {
    assert.throws(() => validateTopics([{ ...row, supplement }]), /Invalid/);
  }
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

test('environment and society cases retain city references, source dates and a question', () => {
  const expected = [
    ['pollution', 1972, 1972, 1159151507, 'www.un.org'],
    ['biodiversity', 1992, 1993, 1159151619, 'www.cbd.int'],
    ['preparedness', 2015, 2015, 1159149971, 'www.undrr.org'],
  ];
  for (const [id, start, end, ne, host] of expected) {
    const r = data.topics.find((r) => r.id === id);
    assert.deepEqual([r.start, r.end, r.ne, new URL(r.url).hostname], [start, end, ne, host]);
    assert.equal(new URL(r.location).hostname, 'www.naturalearthdata.com');
    assert.match(r.text, /\?$/);
  }
});
