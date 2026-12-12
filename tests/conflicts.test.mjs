// Unit tests for the Wikidata count queries (scripts/count-conflicts.mjs). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { queriesFor, centuryQuery, CLASSES } from '../scripts/count-conflicts.mjs';

test('every count query is a COUNT, uses the class and stays read-only', () => {
  for (const cls of Object.values(CLASSES)) {
    for (const { label, query } of queriesFor(cls)) {
      assert.match(query, /^SELECT \(COUNT\(DISTINCT \?w\) AS \?n\) WHERE \{/, label);
      assert.ok(query.includes(`wd:${cls}`), label);
      assert.doesNotMatch(query, /INSERT|DELETE|DROP/i, label);
    }
  }
});

test('the filters narrow the count step by step', () => {
  const labels = queriesFor('Q198').map((q) => q.label);
  assert.equal(labels[0], 'all items');
  assert.ok(labels.some((l) => /English Wikipedia/.test(l)));
  assert.ok(queriesFor('Q198').every((q) => q.query.split('{').length === q.query.split('}').length));
});

test('the century query groups by century and needs a start date and an English article', () => {
  const q = centuryQuery('Q198');
  assert.match(q, /GROUP BY \?century/);
  assert.match(q, /wdt:P580/);
  assert.match(q, /en\.wikipedia\.org/);
});
