// Offline migration of legacy index counts. Do not collect articles, rewrite
// country files or change timestamps. Run from the repository root.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { usableArticles } from '../public/src/news.js';

const dir = 'public/data/news';
const path = dir + '/index.json';
const index = JSON.parse(await readFile(path, 'utf8'));
for (const key of Object.keys(index.counts)) {
  if (!/^[A-Z]{3}$/.test(key)) throw Error('Invalid news index key');
  const file = JSON.parse(await readFile(dir + '/' + key + '.json', 'utf8'));
  if (file.key !== key || !Array.isArray(file.articles)) throw Error('Invalid news file for ' + key);
  const count = index.emptyAt?.[key] ? 0 : usableArticles(file.articles).length;
  if (count !== index.counts[key]) console.log(key, index.counts[key], '->', count);
  index.counts[key] = count;
}
await writeFile(path + '.tmp', JSON.stringify(index, null, 1) + '\n');
await rename(path + '.tmp', path);
