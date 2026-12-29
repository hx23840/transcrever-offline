import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { routes } from '../../routes.js';
import { mkdir } from 'node:fs/promises';

const browser = await chromium.launch({ channel: process.env.CHANNEL });
const origin = process.env.BASE_URL || 'http://127.0.0.1:4178';
try {
  await mkdir('test-results', { recursive: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const hits = [];
  await context.route('https://transcrever.net/**', (route) => {
    hits.push(route.request());
    return route.fulfill({ body: 'OK' });
  });
  for (const [path, [lang, name]] of Object.entries(routes)) {
    const checkLink = async (selector, placement) => {
      const button = page.locator(selector);
      assert.ok(await button.isVisible());
      const target = new URL(await button.getAttribute('href'));
      assert.equal(target.origin, 'https://transcrever.net');
      assert.equal(target.pathname, lang === 'pt' ? '/' : '/en/pricing');
      assert.equal(target.searchParams.get('utm_content'), name + '_' + placement);
      assert.equal(await button.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(await button.getAttribute('target'), '_blank');
      assert.doesNotMatch(target.href, /private|secret|mp3/i);
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + path + '?file=private.mp3');
    await page.waitForSelector('#language:enabled');
    await checkLink('.upload a', 'upload');
    const rect = await page.locator('.upload a').boundingBox();
    assert.ok(rect.y + rect.height < 844);
    await page.screenshot({ path: 'test-results/offer-' + name + '.png' });
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(51 * 1024 * 1024)], 'private.mp3'));
      const input = document.querySelector('#file');
      input.files = data.files;
      input.dispatchEvent(new Event('change'));
    });
    await page.waitForSelector('#alert a');
    await checkLink('#alert a', 'limit');
    await page.click('#try');
    await page.waitForSelector('#result:visible', { timeout: 70000 });
    await checkLink('.onlineOffer.editor a', 'editor');
    const text = page.locator('textarea').first();
    await text.fill('secret');
    await page.screenshot({ path: 'test-results/offer-editor-' + name + '.png' });
    assert.equal(hits.length, 0);
    const popup = page.waitForEvent('popup');
    await page.click('.onlineOffer.editor a');
    await (await popup).close();
    const request = hits.shift();
    assert.equal(request.method(), 'GET');
    assert.equal(request.postData(), null);
    assert.equal(request.headers().referer, undefined);
    assert.doesNotMatch(request.url(), /private|secret|mp3/i);
    assert.equal(await text.inputValue(), 'secret');
    await page.click('#back');
    await page.waitForSelector('#home:visible');
    console.log('OK', path, 'upload, limit, editor and isolated link');
  }
} finally {
  await browser.close();
}
