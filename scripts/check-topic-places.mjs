// Verify the public-domain Natural Earth place anchors against the pinned
// 50m file in DATA_SOURCES.md §13a. The regular build remains offline.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

if (!process.argv[2]) throw Error('Provide the Natural Earth 5.1.2 populated places GeoJSON path');
const bytes = await readFile(process.argv[2]);
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  '8e70756b39fae9bcdc1e332bfc510c024c5edd3a13203ffd20092ee37b61d978', 'Unexpected places file');
const places = new Map(JSON.parse(bytes).features.map((f) => [f.properties.ne_id, f]));
const rows = JSON.parse(await readFile('data-src/topics.json')).filter((r) => r.ne);
for (const row of rows) {
  const place = places.get(row.ne);
  assert.ok(place, 'Missing place for ' + row.id);
  assert.deepEqual([row.lng, row.lat], place.geometry.coordinates, row.id);
  if (row.place) assert.equal(row.place, place.properties.nameascii, row.id);
}
console.log('Verified ' + rows.length + ' city anchors against Natural Earth 5.1.2');
