import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { routes } from '../../routes.js';

const browser = await chromium.launch({ channel: process.env.CHANNEL });
const origin = process.env.BASE_URL || 'http://127.0.0.1:4178';
try {
  await mkdir('test-results', { recursive: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const [path, [lang, name]] of Object.entries(routes)) {
    await page.goto(origin + path);
    await page.click('#try');
    await page.waitForSelector('#result:visible', { timeout: 60000 });
    assert.equal(await page.locator('#back').innerText(), lang === 'pt' ? 'Voltar' : 'Back');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'back');
    for (const [width, height] of [[1440,900],[390,844],[320,690]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => {
        const ids = ['back', 'new', 'another', 'lines', 'playback', 'txt', 'srt', 'vtt'];
        return document.documentElement.scrollWidth <= innerWidth && ids.every((id) => {
          const box = document.getElementById(id).getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.x >= 0 && box.right <= innerWidth && box.y >= 0 && box.bottom <= innerHeight;
        });
      }), path + ' ' + width);
      await page.screenshot({ path: 'test-results/editor-' + name + '-' + width + '.png' });
    }
    const field = page.locator('textarea').first();
    const edit = 'Sample change in this tab';
    await field.fill(edit);
    assert.equal(page.url(), origin + path);
    assert.deepEqual(await page.evaluate(() => Object.keys(history.state)), ['review']);
    await page.click('#back');
    await page.waitForSelector('#home:visible');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'try');
    assert.ok(await page.evaluate(() => document.querySelector('audio').paused));
    await page.click(await page.isVisible('#mine') ? '#mine' : '#files');
    await page.locator('.entry button').first().click();
    await page.waitForSelector('#result:visible');
    assert.equal(await field.inputValue(), edit);
    await page.goBack();
    await page.waitForSelector('.entry:visible');
    await page.goForward();
    await page.waitForSelector('#result:visible');
    assert.equal(await field.inputValue(), edit);
    await page.click('#another');
    await page.waitForSelector('#home:visible');
    assert.ok(await page.isVisible('#choose'));
    console.log('OK', path, 'editor, back, files, forward, edits, new');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
