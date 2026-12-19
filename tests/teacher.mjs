// Run via npm test. Enter through the WebGL fallback, then check the static page.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkTeacher(page, url, browser) {
  const lessons = JSON.parse(await readFile('data-src/lessons.json'));
  await page.setViewportSize({ width: 320, height: 568 });
  const requests = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.route('**/*', (route) => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.addInitScript(() => { window.print = () => { window.printCalled = true; }; });
  await page.click('#fallback a[href="teacher.html"]', { timeout: 5000 });
  await page.waitForURL(url + 'teacher.html');
  await page.waitForSelector('#print-guide');
  assert.equal(await page.locator('article').count(), lessons.length);
  for (const [i, lesson] of lessons.entries()) {
    const article = page.locator('article').nth(i);
    assert.ok((await article.innerText()).includes(lesson.text));
    assert.ok((await article.innerText()).includes(lesson.prompt));
    const source = 'https://svs.gsfc.nasa.gov/' + lesson.id + '/';
    assert.equal(await article.locator('a').getAttribute('href'), source);
    assert.ok((await article.locator('a').innerText()).includes(source));
  }
  assert.equal(await page.locator('img, video, canvas, iframe').count(), 0);
  assert.ok(requests.every((r) => ['teacher.html', 'src/style.css', 'src/teacher.js'].includes(r.slice(url.length)) && r.startsWith(url)));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'test-results/teacher-phone.png', fullPage: true });
  await page.setViewportSize({ width: 1120, height: 860 });
  await page.screenshot({ path: 'test-results/teacher.png', fullPage: true });
  await page.focus('#print-guide');
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => window.printCalled));
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('nav').isHidden());
  for (const format of ['A4', 'Letter']) {
    const pdf = await page.pdf({ path: 'test-results/teacher-' + format + '.pdf', format,
      margin: { top: '0.5in', bottom: '0.5in', left: '0.5in', right: '0.5in' } });
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1, format + ' page count');
  }
  await page.emulateMedia({ media: 'screen' });
  await page.click('nav a');
  await page.waitForSelector('#fallback');
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(url + 'teacher.html');
  assert.ok(await plain.locator('#print-guide').isHidden());
  assert.equal(await plain.locator('article a').count(), lessons.length);
  assert.ok(await plain.locator('article').last().isVisible());
  await plain.close();
  console.log('PASS  Teacher guide via WebGL fallback, no external requests, keyboard, 320px, A4, Letter and script-free reading');
}
