// Unit tests for the wars layer build (scripts/build-wars.mjs) and the Wikidata year
// reading in scripts/check-wars.mjs. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseWars, buildWars, serialize, wikipediaUrl, wikidataUrl, COLUMNS } from '../scripts/build-wars.mjs';
import { yearOf, claimYear } from '../scripts/check-wars.mjs';

const HEAD = COLUMNS.join(',');

test('comments are skipped; ongoing, approx and sides are parsed', () => {
  const rows = parseWars(`# rule\n${HEAD}\n# another comment\na,A war,1337,1453,start,48,1,X; Y,Hundred Years' War\nb,B war,2014,ongoing,,48.5,37.5,U;R,Russo-Ukrainian war\n`);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { id: 'a', name: 'A war', start: 1337, end: 1453, ongoing: false, approx: ['start'], lat: 48, lon: 1, belligerents: ['X', 'Y'], wikipedia: "Hundred Years' War" });
  assert.equal(rows[1].ongoing, true);
  assert.equal(rows[1].end, null);
});

test('a comma inside a field or a wrong header is an error, not a silent shift', () => {
  assert.throws(() => parseWars(`${HEAD}\na,A, the war,1,2,,0,0,X;Y,T\n`), /expected 9/);
  assert.throws(() => parseWars('id,name\n'), /header/);
});

test('empty years stay null so the validator can reject them (never 0)', () => {
  const [w] = parseWars(`${HEAD}\na,A,,,,,,X;Y,T\n`);
  assert.equal(w.start, null);
  assert.equal(w.end, null);
  assert.equal(w.lat, null);
});

test('source URLs: Wikipedia article and Wikidata lookup by the same title', () => {
  assert.equal(wikipediaUrl("Hundred Years' War"), "https://en.wikipedia.org/wiki/Hundred_Years'_War");
  assert.equal(wikipediaUrl('War in Afghanistan (2001–2021)'), 'https://en.wikipedia.org/wiki/War_in_Afghanistan_(2001%E2%80%932021)');
  assert.equal(wikidataUrl('Korean War'), 'https://www.wikidata.org/wiki/Special:ItemByTitle/enwiki/Korean_War');
  const { wars } = buildWars(parseWars(`${HEAD}\nk,Korean War,1950,1953,,38.3,127,A;B,Korean War\n`));
  assert.deepEqual(wars[0].sources.map((s) => s.label), ['Wikipedia', 'Wikidata']);
  assert.equal(wars[0].wikipedia, undefined);
});

test('the build is deterministic and the committed wars.json is current', async () => {
  const csv = await readFile('data-src/wars.csv', 'utf8');
  const a = serialize(buildWars(parseWars(csv)));
  assert.equal(a, serialize(buildWars(parseWars(csv))));
  assert.equal(a, await readFile('public/data/wars.json', 'utf8'));
});

test('Wikidata years: sign kept, preferred rank wins, deprecated ignored', () => {
  assert.equal(yearOf('+1337-05-24T00:00:00Z'), 1337);
  assert.equal(yearOf('-0218-00-00T00:00:00Z'), -218);
  assert.equal(yearOf(undefined), null);
  const claim = (time, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value: { time } } } });
  assert.equal(claimYear([claim('+1950-01-01T00:00:00Z'), claim('+1951-01-01T00:00:00Z', 'preferred')]), 1951);
  assert.equal(claimYear([claim('+1900-01-01T00:00:00Z', 'deprecated'), claim('+1950-06-25T00:00:00Z')]), 1950);
  assert.equal(claimYear([]), null);
});
