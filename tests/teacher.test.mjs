import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { teacherSheet } from '../scripts/lib/teacher.mjs';

test('the static guide and classroom share the current readings and prompts', async () => {
  const lessons = JSON.parse(await readFile('data-src/lessons.json'));
  assert.deepEqual(JSON.parse(await readFile('public/data/lessons.json')).lessons, lessons);
  assert.equal(await readFile('public/teacher.html', 'utf8'), teacherSheet(lessons));
});

test('the guide treats lesson text as text', () => {
  const html = teacherSheet([{ id: 1, title: '<img>', text: 'A & B', prompt: '<a>' }]);
  for (const escaped of ['&lt;img&gt;', 'A &amp; B', '&lt;a&gt;']) assert.ok(html.includes(escaped));
});
