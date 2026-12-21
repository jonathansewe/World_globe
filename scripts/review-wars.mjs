// Audit the pinned refresh against main. Run node scripts/review-wars.mjs [--write]
// with both Git commits present. Only --write replaces the generated century files.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { writeConflicts } from './fetch-conflicts.mjs';

const review = JSON.parse(readFileSync('data-src/war-review.json'));
function snapshot(ref) {
  const read = (name) => JSON.parse(execFileSync('git', ['show', ref + ':public/data/conflicts/' + name + '.json']));
  const records = new Map();
  for (const century of Object.keys(read('index').centuries)) {
    for (const row of read(century).wars) records.set(row[0], row);
  }
  return records;
}
const current = snapshot(review.base);
const next = snapshot(review.candidate);
for (const [id, row] of current) {
  if (next.has(id)) continue;
  console.log('Q' + id, review.retain[id] ? 'retain' : 'defer', row[1]);
  if (review.retain[id]) next.set(id, row);
}
for (const id of Object.values(review.defer).flat()) next.delete(id);
const records = [...next.values()].sort((a, b) => a[2] - b[2] || b[6] - a[6] || a[0] - b[0]);
console.log(records.length, 'records');
if (process.argv.includes('--write')) await writeConflicts(records);
