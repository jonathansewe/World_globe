// Unit tests for the Wikidata wars transform (scripts/fetch-conflicts.mjs). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePoint, sphericalMean, buildConflicts, splitByCentury, warsQuery } from '../scripts/fetch-conflicts.mjs';

const row = (q, title, extra = {}) => ({ w: `http://www.wikidata.org/entity/Q${q}`, title, links: '12', start: '1812-06-24T00:00:00Z', end: '1814-12-24T00:00:00Z', coords: '', placeCoords: 'Point(10 50)', ...extra });

test('parsePoint reads WKT (longitude first) and rejects junk and out-of-range values', () => {
  assert.deepEqual(parsePoint('Point(34.8 31.5)'), { lat: 31.5, lon: 34.8 });
  assert.deepEqual(parsePoint('Point(-0.1 51.5)'), { lat: 51.5, lon: -0.1 });
  assert.equal(parsePoint('Point(200 10)'), null);
  assert.equal(parsePoint('Point(10 95)'), null);
  assert.equal(parsePoint('not a point'), null);
  assert.equal(parsePoint(''), null);
});

test('sphericalMean: one point is itself, and the date line does not average to zero', () => {
  assert.deepEqual(sphericalMean([{ lat: 5, lon: 6 }]), { lat: 5, lon: 6 });
  const m = sphericalMean([{ lat: 0, lon: 179 }, { lat: 0, lon: -179 }]);
  assert.ok(Math.abs(Math.abs(m.lon) - 180) < 0.01 && Math.abs(m.lat) < 0.01, JSON.stringify(m));
});

test('buildConflicts: own coordinates win (kind 0), else the place centre (kind 1)', () => {
  const { records } = buildConflicts([row(1, 'A war', { coords: 'Point(2 3)' }), row(2, 'B war')]);
  assert.deepEqual(records.find((r) => r[0] === 1).slice(4, 7), [3, 2, 0]);
  assert.deepEqual(records.find((r) => r[0] === 2).slice(4, 7), [50, 10, 1]);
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
  const recs = [[1, 'Long', 1790, 1815, 0, 0, 1, 1], [2, 'Open', 1850, null, 0, 0, 1, 1]];
  const m = splitByCentury(recs);
  assert.deepEqual([...m.keys()], [1700, 1800]);
  assert.equal(m.get(1700).length, 1);
  assert.equal(m.get(1800).length, 2);
});

test('warsQuery limits the window and never asks for battles', () => {
  const q = warsQuery(1800, 1900);
  assert.match(q, /YEAR\(\?s\) >= 1800 && YEAR\(\?s\) < 1900/);
  assert.ok(q.includes('wd:Q198'));
  assert.ok(!q.includes('Q350604'));
});
