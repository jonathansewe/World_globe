// node scripts/build-lessons.mjs validates the curated NASA links in
// data-src/lessons.json and writes public/data/lessons.json and public/teacher.html.
import { teacherSheet } from './lib/teacher.mjs';
import { readFile, writeFile } from 'node:fs/promises';
const lessons = JSON.parse(await readFile('data-src/lessons.json'));
const ids = new Set();
for (const row of lessons) {
  if (!Number.isSafeInteger(row.id) || row.id <= 0 || ids.has(row.id) ||
      ['title', 'text', 'prompt'].some((k) => typeof row[k] !== 'string' || !row[k].trim())) {
    throw Error('Invalid lesson ' + row.id);
  }
  ids.add(row.id);
}
if (!ids.size) throw Error('Empty lesson queue');
await writeFile('public/data/lessons.json', JSON.stringify({ reviewed: '2026-12-16', lessons }, null, 2) + '\n');
await writeFile('public/teacher.html', teacherSheet(lessons));
