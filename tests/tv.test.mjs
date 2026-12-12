// Unit tests for the TV list (scripts/fetch-tv.mjs, scripts/check-tv.mjs, scripts/lib/csv.mjs). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../scripts/lib/csv.mjs';
import { buildTv, exclusion, MAX_PER_COUNTRY } from '../scripts/fetch-tv.mjs';
import { dataProblems } from '../scripts/check-tv.mjs';

const ch = (id, country, extra = {}) => ({ id, name: id.split('.')[0], country, categories: 'general', is_nsfw: 'FALSE', closed: '', website: `https://${id}/`, ...extra });
const countries = { DEU: { iso2: 'DE' }, GBR: { iso2: 'GB' }, FRA: { iso2: 'FR' } };

test('CSV: quoted commas, doubled quotes, CRLF and newlines inside quotes', () => {
  const rows = parseCsv('id,name,website\r\na.de,"Name, with comma",https://a/\r\nb.de,"Say ""hi""\nthere",\r\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Name, with comma');
  assert.equal(rows[1].name, 'Say "hi"\nthere');
  assert.equal(rows[1].website, '');
});

test('excluded: NSFW, blocklisted, closed, http or no website', () => {
  const blocked = new Set(['b.de']);
  assert.equal(exclusion(ch('a.de', 'DE', { is_nsfw: 'TRUE' }), blocked), 'nsfw');
  assert.equal(exclusion(ch('b.de', 'DE'), blocked), 'blocklist');
  assert.equal(exclusion(ch('c.de', 'DE', { closed: '2020-01-01' }), blocked), 'closed');
  assert.equal(exclusion(ch('d.de', 'DE', { website: 'http://d/' }), blocked), 'not https');
  assert.equal(exclusion(ch('e.de', 'DE', { website: '' }), blocked), 'no website');
  assert.equal(exclusion(ch('f.de', 'DE'), blocked), null);
});

test('UK maps to Great Britain, overseas France to France; unknown codes are reported', () => {
  const { data, report } = buildTv({ channels: [ch('bbc.uk', 'UK'), ch('re.re', 'RE'), ch('gi.gi', 'GI')], blocklist: [], allowlist: [], countries });
  assert.deepEqual(Object.keys(data.countries), ['FRA', 'GBR']);
  assert.deepEqual(report.unmappedCountries, ['GI']);
});

test('public broadcasters first, then by category and feed count; capped per country', () => {
  const channels = [
    ch('zz.de', 'DE', { categories: 'news' }),
    ch('aa.de', 'DE', { categories: 'shop' }),
    ...Array.from({ length: 15 }, (_, i) => ch(`g${String(i).padStart(2, '0')}.de`, 'DE')),
    ch('ard.de', 'DE', { website: 'http://old/' }),
  ];
  const feeds = [{ channel: 'g14.de' }, { channel: 'g14.de' }];
  const allowlist = [{ country: 'DE', channel: 'ard.de', url: 'https://www.ard.de/' }];
  const list = buildTv({ channels, blocklist: [], allowlist, countries, feeds }).data.countries.DEU;
  assert.equal(list[0].id, 'ard.de');
  assert.equal(list[0].pub, 1);
  assert.equal(list[0].u, 'https://www.ard.de/'); // the allowlist's https page, not the old http one
  assert.equal(list[1].id, 'g14.de'); // more feeds first inside "general"
  assert.equal(list.length, MAX_PER_COUNTRY); // the cap includes the public broadcaster
  assert.ok(!list.some((x) => x.id === 'aa.de'), 'shopping channels are never listed');
  assert.ok(!list.some((x) => x.id === 'zz.de'), 'news comes after general, so it is cut by the cap here');
});

test("the owner's exclude list works like the blocklist, also for allowlisted channels", () => {
  const { data, report } = buildTv({ channels: [ch('a.de', 'DE'), ch('b.de', 'DE')], blocklist: [], allowlist: [{ country: 'DE', channel: 'b.de', url: 'https://b/' }], countries, exclude: ['a.de', 'b.de'] });
  assert.deepEqual(data.countries, {});
  assert.match(report.allowlistProblems[0], /b\.de: blocklist/);
});

test('the build is deterministic', () => {
  const input = { channels: [ch('b.de', 'DE'), ch('a.de', 'DE'), ch('c.uk', 'UK')], blocklist: [], allowlist: [], countries };
  assert.equal(JSON.stringify(buildTv(input).data), JSON.stringify(buildTv(input).data));
});

test('re-check finds channels that became NSFW, blocklisted, closed or disappeared', () => {
  const tv = { countries: { DEU: [{ id: 'a.de', u: 'https://a/' }, { id: 'b.de', u: 'https://b/' }, { id: 'c.de', u: 'https://c/' }, { id: 'gone.de', u: 'https://g/' }, { id: 'ok.de', u: 'https://ok/' }] } };
  const channels = [ch('a.de', 'DE', { is_nsfw: 'TRUE' }), ch('b.de', 'DE'), ch('c.de', 'DE', { closed: '2026-01-01' }), ch('ok.de', 'DE')];
  const problems = dataProblems(tv, channels, [{ channel: 'b.de' }]);
  assert.deepEqual(problems, ['DEU a.de: nsfw', 'DEU b.de: blocklist', 'DEU c.de: closed', 'DEU gone.de: no longer in the iptv-org database']);
});

test('the shipped tv.json links to none of the owner-excluded channels, and the exclusion list has no duplicates', async () => {
  const { readFile } = await import('node:fs/promises');
  const allow = JSON.parse(await readFile(new URL('../data-src/tv-allowlist.json', import.meta.url), 'utf8'));
  const tv = JSON.parse(await readFile(new URL('../public/data/tv.json', import.meta.url), 'utf8'));
  assert.equal(new Set(allow.excludeChannels).size, allow.excludeChannels.length, 'duplicate ids in excludeChannels');
  const excluded = new Set(allow.excludeChannels);
  const leaked = Object.values(tv.countries).flat().filter((c) => excluded.has(c.id)).map((c) => c.id);
  assert.deepEqual(leaked, []);
});

test('an allowlisted channel that is also owner-excluded is reported, not linked', () => {
  const { data, report } = buildTv({
    channels: [ch('a.de', 'DE')], blocklist: [], countries,
    allowlist: [{ country: 'DE', channel: 'a.de', url: 'https://a.de/' }], exclude: ['a.de'],
  });
  assert.deepEqual(data.countries, {});
  assert.equal(report.allowlistProblems.length, 1);
});
