// Unit tests for the Wikidata wars transform (scripts/fetch-conflicts.mjs). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePoint, uniquePoints, MAX_POINTS, buildConflicts, splitByCentury, warsQuery, otherConflictsQuery, MIN_LINKS_OTHER } from '../scripts/fetch-conflicts.mjs';

const row = (q, title, extra = {}) => ({ w: `http://www.wikidata.org/entity/Q${q}`, title, links: '12', start: '1812-06-24T00:00:00Z', end: '1814-12-24T00:00:00Z', coords: '', placeCoords: 'Point(10 50)', ...extra });

test('parsePoint reads WKT (longitude first) and rejects junk and out-of-range values', () => {
  assert.deepEqual(parsePoint('Point(34.8 31.5)'), { lat: 31.5, lon: 34.8 });
  assert.deepEqual(parsePoint('Point(-0.1 51.5)'), { lat: 51.5, lon: -0.1 });
  assert.equal(parsePoint('Point(200 10)'), null);
  assert.equal(parsePoint('Point(10 95)'), null);
  assert.equal(parsePoint('not a point'), null);
  assert.equal(parsePoint(''), null);
});

test('uniquePoints: rounds to 2 decimals, removes repeats, orders by latitude then longitude, caps at MAX_POINTS', () => {
  const { points, dropped } = uniquePoints([{ lat: 10.004, lon: 20 }, { lat: 10.001, lon: 20.003 }, { lat: -5, lon: 7 }]);
  assert.deepEqual(points, [[-5, 7], [10, 20]]);
  assert.equal(dropped, 0);
  const many = Array.from({ length: MAX_POINTS + 3 }, (_, i) => ({ lat: i, lon: i }));
  const r = uniquePoints(many);
  assert.equal(r.points.length, MAX_POINTS);
  assert.equal(r.dropped, 3);
});

test('buildConflicts: own coordinates win (kind 0), else the place points (kind 1)', () => {
  const { records } = buildConflicts([row(1, 'A war', { coords: 'Point(2 3)' }), row(2, 'B war')]);
  assert.deepEqual(records.find((r) => r[0] === 1).slice(4, 6), [[[3, 2]], 0]);
  assert.deepEqual(records.find((r) => r[0] === 2).slice(4, 6), [[[50, 10]], 1]);
});

test('buildConflicts: a war in several countries keeps one point per country, not an average', () => {
  const { records, report } = buildConflicts([row(3, 'Wide war', { placeCoords: 'Point(-100 40)|Point(100 60)|Point(10 50)' })]);
  assert.deepEqual(records[0][4], [[40, -100], [50, 10], [60, 100]]);
  assert.equal(report.multi, 1);
});

test('buildConflicts: drops no-place, curated and pre-600 items and reports them', () => {
  const { records, report } = buildConflicts(
    [row(1, 'No place', { placeCoords: '' }), row(2, 'Korean War'), row(3, 'Too early', { start: '0500-01-01T00:00:00Z' }), row(4, 'Good war')],
    { curatedTitles: new Set(['Korean War']) },
  );
  assert.deepEqual(records.map((r) => r[1]), ['Good war']);
  assert.deepEqual([report.noPlace, report.curated, report.badStart], [1, 1, 1]);
});

test('buildConflicts: an end before the start is cleared, not shown backwards', () => {
  const { records, report } = buildConflicts([row(1, 'Odd', { start: '1900-01-01T00:00:00Z', end: '1890-01-01T00:00:00Z' })]);
  assert.equal(records[0][3], null);
  assert.equal(report.badEnd, 1);
});

test('buildConflicts: duplicates by item id are kept once; output is ordered by start year', () => {
  const { records, report } = buildConflicts([row(5, 'Late', { start: '1900-01-01T00:00:00Z', end: '' }), row(5, 'Late', { start: '1900-01-01T00:00:00Z', end: '' }), row(6, 'Early', { start: '1000-01-01T00:00:00Z', end: '' })]);
  assert.deepEqual(records.map((r) => r[1]), ['Early', 'Late']);
  assert.equal(report.duplicate, 1);
});

test('splitByCentury: a war appears in every century it overlaps, an unknown end counts as the start', () => {
  const recs = [[1, 'Long', 1790, 1815, [[0, 0]], 1, 1], [2, 'Open', 1850, null, [[0, 0]], 1, 1]];
  const m = splitByCentury(recs);
  assert.deepEqual([...m.keys()], [1700, 1800]);
  assert.equal(m.get(1700).length, 1);
  assert.equal(m.get(1800).length, 2);
});

test('warsQuery limits the window and asks only for wars', () => {
  const q = warsQuery(1800, 1900);
  assert.match(q, /YEAR\(\?s\) >= 1800 && YEAR\(\?s\) < 1900/);
  assert.ok(q.includes('wd:Q198'));
  assert.ok(!q.includes('Q350604'));
  assert.ok(!q.includes('#'), 'a # comment would swallow the rest of a one-line query');
});

test('otherConflictsQuery takes armed conflicts that are not wars or battles, only when widely documented', () => {
  const q = otherConflictsQuery(1900, 2000);
  assert.match(q, /YEAR\(\?s\) >= 1900 && YEAR\(\?s\) < 2000/);
  assert.ok(q.includes('wd:Q350604'));
  assert.ok(q.includes(`?lk >= ${MIN_LINKS_OTHER}`));
  assert.match(q, /NOT EXISTS \{[^}]*wd:Q198/, 'not a war');
  for (const c of ['Q178561', 'Q645883', 'Q831663', 'Q45382', 'Q273120', 'Q2223653']) assert.ok(q.includes(`wd:${c}`), `excludes ${c}`);
  assert.ok(!q.includes('VALUES'), 'VALUES inside NOT EXISTS made WDQS return HTTP 500');
  assert.ok(!q.includes('UNION') && !q.includes('#'));
});

test('reviewed IDs survive the filter, deferred IDs and duplicate century records stay out', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => JSON.parse(readFileSync(p));
  const review = read('data-src/war-review.json');
  const ids = new Set();
  for (const c of Object.keys(read('public/data/conflicts/index.json').centuries)) {
    const rows = read('public/data/conflicts/' + c + '.json').wars;
    assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
    for (const row of rows) ids.add(row[0]);
  }
  // COW inter-state wars 82, 121 and 184. Do not lose them if the register changes.
  for (const id of [150229, 1551794, 1050999]) assert.ok(ids.has(id), 'missing Q' + id);
  for (const id of Object.keys(review.retain)) assert.ok(ids.has(Number(id)));
  for (const id of Object.values(review.defer).flat()) assert.ok(!ids.has(id));
  assert.ok(!ids.has(83055) && !ids.has(25906338));
});
