// Run node scripts/build-topics.mjs from the repository root to validate
// data-src/topics.json and build public/data/topics.json without network access.
import { readFile, writeFile } from 'node:fs/promises';
import { validateTopics } from '../public/src/topics.js';
const topics = validateTopics(JSON.parse(await readFile('data-src/topics.json')));
await writeFile('public/data/topics.json', JSON.stringify({ reviewed: '2026-12-21', topics }, null, 2) + '\n');
