import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { routes } from '../../routes.js';

const browser = await chromium.launch({ channel: process.env.CHANNEL });
const origin = 'https://offline.example.org';
const base = process.env.BASE_URL || 'http://127.0.0.1:8792';
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const visits = [];
  const bad = [];
  page.on('pageerror', (err) => bad.push(err.message));
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === 'https://in.pvuv.ai/in') {
      visits.push({
        data: JSON.parse(req.postData()),
        referer: req.headers().referer,
      });
      return route.abort();
    }
    if (url.origin !== origin && url.origin !== base) {
      bad.push(req.url());
      return route.abort();
    }
    if (url.origin === origin && url.pathname === '/visits.js') {
      const res = await route.fetch({ url: base + url.pathname });
      const script = (await res.text())
        .replace("const siteId = '';", "const siteId = 'demo0000';")
        .replace("const siteOrigin = '';", "const siteOrigin = 'https://offline.example.org';");
      return route.fulfill({ response: res, body: script });
    }
    if (url.origin === origin && base !== origin) {
      const response = await route.fetch({ url: base + url.pathname });
      return route.fulfill({ response });
    }
    return route.continue();
  });
  for (const path of Object.keys(routes)) {
    await page.goto(origin + path + '?file=private.wav#confidential');
    await page.locator('#choose').waitFor({ state: 'attached' });
    await page.evaluate(() => {
      const btn = document.createElement('button');
      btn.textContent = 'private.wav';
      document.body.append(btn);
      btn.click();
      location.hash = 'private';
    });
    await page.waitForTimeout(300);
    assert.equal(visits.length, 1, path);
    const { data, referer } = visits.pop();
    assert.equal(referer, undefined);
    assert.equal(data.s, 'demo0000');
    assert.equal(data.u, origin + path);
    assert.equal(data.p.host, 'offline.example.org');
    assert.equal(data.e, 'pageview');
    assert.equal(data.cl, 1);
    assert.doesNotMatch(JSON.stringify(data), /private|confidential/);
    console.log(data.s, data.e, data.u);
  }
  if (base !== origin) await page.goto(base + '/');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false });
  });
  await page.goto(origin + '/');
  await page.waitForTimeout(400);
  assert.deepEqual(visits, []);
  assert.deepEqual(bad, []);
  console.log('OK: four canonical pageviews, collector blocked, offline skipped');
} finally {
  await browser.close();
}
