import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import manifest from '../../site/assets.json' with { type: 'json' };
const base = process.env.BASE_URL || 'http://127.0.0.1:4178';
const browser = await chromium.launch({
  channel: process.env.CHANNEL,
  chromiumSandbox: true,
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(65000);
  const requests = [],
    errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  ctx.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      !(r.url().startsWith(base + '/') || r.url().startsWith('blob:'))
    )
      errors.push(r.method() + ' ' + r.url());
    if (r.url().endsWith('tzf.bin'))
      requests.push([r.url(), r.headers().range, r.headers()['if-range']]);
  });
  await mkdir('test-results', { recursive: true });
  await p.goto(base + '/en/');
  await p.waitForSelector('#language:enabled');
  assert.equal(requests.length, 0);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  const limit = (downloadThroughput) =>
    cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 10,
      downloadThroughput,
      uploadThroughput: -1,
    });
  await limit(3000000);
  await p.click('#install');
  await p.waitForFunction(() =>
    document.querySelector('#downloadTime').textContent.includes('left')
  );
  await p.click('#downloadAction');
  await p.waitForFunction(() =>
    document.querySelector('#downloadLabel').textContent.includes('paused')
  );
  assert.match(await p.innerText('#downloadBytes'), /MB/);
  const first = await p.locator('#downloadBar').evaluate((el) => el.value);
  assert.ok(first > 0 && first < 100);
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForFunction(
    () => document.querySelector('#install').textContent === 'Resume download'
  );
  assert.equal(requests.length, 1);
  await p.setInputFiles('#file', 'site/channels.wav');
  await p.waitForFunction(
    (start) => document.querySelector('#downloadBar').value > start + 3,
    first
  );
  await p.screenshot({ path: 'test-results/resume-mobile.png' });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  );
  await ctx.setOffline(true);
  await p.waitForFunction(() =>
    document.querySelector('#downloadLabel').textContent.includes('reconnect')
  );
  await ctx.setOffline(false);
  await limit(-1);
  await p.waitForSelector('#result:visible');
  const output = await p
    .locator('textarea')
    .evaluateAll((all) => all.map((t) => t.value).join(' '));
  assert.match(output, /communication channels/i);
  const ranges = requests.filter((r) => r[1]);
  assert.ok(ranges.length >= 2, JSON.stringify(requests));
  for (const [url, range, validator] of ranges) {
    assert.ok(url.endsWith('en-ru-uk.tzf.bin'));
    assert.match(range, /^bytes=[1-9]\d*-$/);
    assert.equal(
      validator,
      '"' + manifest.files['models/en-ru-uk.tzf.gz'] + '"'
    );
  }
  assert.ok(
    parseInt(ranges.at(-1)[1].slice(6)) > parseInt(ranges[0][1].slice(6))
  );
  assert.equal(requests.filter((r) => !r[1]).length, 1);
  assert.deepEqual(
    await p.evaluate(async () =>
      (await caches.keys()).filter((name) =>
        name.startsWith('tinyasr-partial-')
      )
    ),
    []
  );
  const before = requests.length;
  await ctx.setOffline(true);
  await p.reload();
  await p.waitForSelector('#status.ok');
  await p.setInputFiles('#file', 'site/channels.wav');
  await p.waitForSelector('#result:visible');
  assert.equal(requests.length, before);
  assert.deepEqual(errors, []);
  console.log(
    'Restored language after reload, resumed recording after reconnect, transcribed offline',
    ranges.map((r) => r[1])
  );
} finally {
  await browser.close();
}
