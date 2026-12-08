// Unit tests for the Wikidata leaders transform, with bindings shaped like real WDQS JSON.
// Usage: node --test tests/leaders.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickCurrent, buildLeaders, holdersQuery } from '../scripts/fetch-leaders.mjs';

const WD = 'http://www.wikidata.org/entity/';
const lit = (value) => ({ type: 'literal', value });
const uri = (value) => ({ type: 'uri', value });
const row = (country, role, person, name, extra = {}) => ({
  country: uri(WD + country),
  role: lit(role),
  person: uri(WD + person),
  personLabel: lit(name),
  rank: uri(`http://wikiba.se/ontology#${extra.rank ?? 'NormalRank'}`),
  ...(extra.start ? { start: lit(`${extra.start}T00:00:00Z`) } : {}),
  ...(extra.end ? { end: lit(`${extra.end}T00:00:00Z`) } : {}),
  ...(extra.died ? { died: lit(`${extra.died}T00:00:00Z`) } : {}),
  ...(extra.human === false ? {} : { human: lit('true') }),
});
const TODAY = '2026-12-08';

test('former holders (end date today or earlier) are dropped; a future end date is kept', () => {
  const { byQid } = pickCurrent([
    row('Q1', 'hos', 'Q10', 'Old', { end: '2020-01-01' }),
    row('Q1', 'hos', 'Q11', 'Leaving today', { end: TODAY }),
    row('Q1', 'hos', 'Q12', 'Current', { start: '2022-05-01', end: '2027-05-01' }),
  ], TODAY);
  assert.deepEqual(byQid.Q1.hos.map((h) => h.name), ['Current']);
  assert.equal(byQid.Q1.hos[0].end, '2027-05-01');
});

test('a holder with a date of death is dropped and reported', () => {
  const { byQid, dropped } = pickCurrent([
    row('Q1', 'hog', 'Q20', 'Deceased', { died: '2025-03-03' }),
    row('Q1', 'hog', 'Q21', 'Alive'),
  ], TODAY);
  assert.deepEqual(byQid.Q1.hog.map((h) => h.name), ['Alive']);
  assert.equal(dropped[0].reason, 'died 2025-03-03');
});

test('preferred rank wins over normal-rank statements without end dates', () => {
  const { byQid, dropped } = pickCurrent([
    row('Q1', 'hos', 'Q30', 'Predecessor, no end date entered'),
    row('Q1', 'hos', 'Q31', 'Marked current', { rank: 'PreferredRank' }),
  ], TODAY);
  assert.deepEqual(byQid.Q1.hos.map((h) => h.name), ['Marked current']);
  assert.equal(dropped[0].reason, 'not preferred rank');
});

test('multiple current holders are all kept, sorted by start date', () => {
  const { byQid } = pickCurrent([
    row('Q228', 'hos', 'Q41', 'Co-prince B', { start: '2017-05-14' }),
    row('Q228', 'hos', 'Q40', 'Co-prince A', { start: '2003-05-12' }),
  ], TODAY);
  assert.deepEqual(byQid.Q228.hos.map((h) => h.name), ['Co-prince A', 'Co-prince B']);
});

test('duplicate rows for one statement collapse to one holder with the latest term start', () => {
  const { byQid } = pickCurrent([
    row('Q1', 'hog', 'Q50', 'Twice in office', { start: '2010-01-01' }),
    row('Q1', 'hog', 'Q50', 'Twice in office', { start: '2021-01-01' }),
  ], TODAY);
  assert.equal(byQid.Q1.hog.length, 1);
  assert.equal(byQid.Q1.hog[0].start, '2021-01-01');
});

test('"unknown value" holders (blank nodes) are skipped', () => {
  const { byQid } = pickCurrent([
    { ...row('Q1', 'hos', 'Q60', 'x'), person: { type: 'bnode', value: 't123' } },
  ], TODAY);
  assert.equal(byQid.Q1, undefined);
});

test('buildLeaders keys by country-index key, adds office titles, and is stable', () => {
  const index = { countries: { DEU: { qid: 'Q183' }, ATA: { qid: 'Q51' }, XXX: {} } };
  const picked = pickCurrent([row('Q183', 'hos', 'Q70', 'President'), row('Q183', 'hog', 'Q71', 'Chancellor')], TODAY);
  const offices = [
    { country: uri(WD + 'Q183'), role: lit('hos'), officeLabel: lit('Federal President of Germany') },
    { country: uri(WD + 'Q183'), role: lit('hog'), officeLabel: lit('Chancellor of Germany') },
    { country: uri(WD + 'Q183'), role: lit('hog'), officeLabel: lit('Q999999') }, // unlabeled item: ignored
  ];
  const out = buildLeaders(index, picked, offices);
  assert.deepEqual(Object.keys(out.countries), ['DEU']); // no holders -> omitted, never empty
  assert.equal(out.countries.DEU.hosOffice, 'Federal President of Germany');
  assert.equal(out.countries.DEU.hogOffice, 'Chancellor of Germany');
  assert.equal(out.license, 'CC0-1.0');
  assert.equal(JSON.stringify(out), JSON.stringify(buildLeaders(index, picked, [...offices].reverse())));
});

test('the query asks for both offices, excludes deprecated statements, and uses the given Q-ids', () => {
  const q = holdersQuery(['Q183', 'Q142']);
  assert.match(q, /wd:Q183 wd:Q142/);
  assert.match(q, /p:P35/);
  assert.match(q, /p:P6/);
  assert.match(q, /DeprecatedRank/);
});
