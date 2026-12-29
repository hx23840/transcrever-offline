import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.BASE_URL || 'http://127.0.0.1:4178';
const browser = await chromium.launch({
  channel: process.env.CHANNEL,
  chromiumSandbox: true,
});
try {
  await mkdir('test-results', { recursive: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [],
    packs = new Set();
  page.on('pageerror', (e) => errors.push(String(e)));
  context.on('request', (r) => {
    if (r.url().endsWith('.tzf.bin'))
      packs.add(
        r
          .url()
          .split('/')
          .pop()
          .replace(/\.bin$/, '.gz')
      );
    if (
      r.method() !== 'GET' ||
      !(r.url().startsWith(base + '/') || r.url().startsWith('blob:'))
    )
      errors.push(r.url());
  });
  await page.goto(base + '/en/');
  await page.waitForSelector('#language:enabled');
  assert.equal(await page.inputValue('#language'), 'en');
  const options = () =>
    page.locator('#language option').evaluateAll((items) => items.map((o) => o.value));
  assert.deepEqual(await options(), ['en', 'pt']);
  assert.equal(await page.isChecked('#remember'), false);
  assert.equal(packs.size, 0);
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.ok((await page.locator('article').boundingBox()).y >= height);
    assert.ok((await page.locator('#choose').boundingBox()).y < height);
    await page.screenshot({ path: 'test-results/en-' + width + '.png' });
  }
  const ready = async (lang) =>
    page.waitForFunction(
      (l) => document.querySelector('#status.ok')?.textContent.includes(l),
      lang
    );
  await page.click('#install');
  await ready('English');
  assert.deepEqual([...packs], ['en-ru-uk.tzf.gz']);
  await context.setOffline(true);
  await page.reload();
  await ready('English');
  await page.click('#files');
  await page.check('#remember');
  await page.click('#try');
  await page.waitForSelector('#result:visible');
  const content = () =>
    page
      .locator('textarea')
      .evaluateAll((nodes) => nodes.map((n) => n.value).join(' '));
  assert.match(await content(), /communication channels/i);
  assert.match(await content(), /25 to 30/);
  assert.equal(
    await page.locator('textarea').first().getAttribute('lang'),
    'en'
  );
  await page.waitForFunction(() =>
    document.querySelector('#saving').textContent.includes('saved')
  );
  await page.reload();
  await page.click('#files');
  await page.locator('.entry button').first().click();
  await page.waitForSelector('#result:visible');
  assert.match(await content(), /communication channels/i);
  await page.click('#new');
  await page.selectOption('#language', 'pt');
  await page.waitForSelector('#install:visible');
  await page.setInputFiles('#file', 'site/festival.wav');
  await page.waitForFunction(() =>
    document.querySelector('#downloadLabel').textContent.includes('reconnect')
  );
  assert.ok(await page.isVisible('#working'));
  await context.setOffline(false);
  // The original recording remains in this tab and resumes without reselection.
  await ready('Portuguese');
  await context.setOffline(true);
  await page.waitForSelector('#result:visible');
  assert.match(await content(), /festival/i);
  assert.equal(
    await page.locator('textarea').first().getAttribute('lang'),
    'pt'
  );
  await page.click('#new');
  assert.deepEqual([...packs].sort(), [
    'en-es-it-pt.tzf.gz',
    'en-ru-uk.tzf.gz',
  ]);
  await page.goto(base + '/');
  await ready('Português');
  assert.deepEqual(await options(), ['pt', 'en']);
  await page.selectOption('#language', 'en');
  await ready('Inglês');
  await page.setInputFiles('#file', 'site/channels.wav');
  await page.waitForSelector('#result:visible');
  assert.match(await content(), /communication channels/i);
  assert.match(await page.textContent('#stats'), /Inglês/);
  for (const [home, route, file, expected] of [
    [
      '/en/',
      '/en/voice-memo-to-text/',
      'site/channels.wav',
      /communication channels/i,
    ],
    ['/', '/transcrever-audio-whatsapp/', 'site/festival.wav', /festival/i],
  ]) {
    await page.goto(base + home);
    await page.locator('footer a[href="' + route + '"]').click();
    await page.waitForURL(base + route);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await page.waitForSelector('#language:enabled');
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.deepEqual(await options(), home === '/' ? ['pt', 'en'] : ['en', 'pt']);
    await page.setInputFiles('#file', file);
    await page.waitForSelector('#result:visible');
    assert.match(await content(), expected);
    await page.click('#back');
    await page.waitForSelector('#home:visible');
    assert.equal(page.url(), base + route);
    await page.locator('footer a[href="' + home + '"]').click();
    await page.waitForURL(base + home);
  }
  assert.deepEqual(errors, []);
  console.log(
    'OK: English speech, independent UI, offline, on-demand packs, history and missing language.'
  );
} finally {
  await browser.close();
}
