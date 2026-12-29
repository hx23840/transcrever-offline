import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';

const origin = process.env.BASE_URL || 'http://127.0.0.1:4178';
const isWebkit = process.env.BROWSER === 'webkit';
const browser = isWebkit
  ? await webkit.launch()
  : await chromium.launch({
      chromiumSandbox: true,
      channel: process.env.CHANNEL,
      args: ['--use-fake-device-for-media-stream'],
    });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const bad = [];
  page.on('pageerror', (error) => bad.push(String(error)));
  context.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      (!r.url().startsWith(origin + '/') && !r.url().startsWith('blob:'))
    )
      bad.push(r.method() + ' ' + r.url());
  });
  await mkdir('test-results', { recursive: true });
  const check = async (label) => {
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    );
    await page.screenshot({
      path: 'test-results/' + label + '.png',
      fullPage: false,
    });
  };
  const result = async () => {
    await page
      .locator('#result:visible,#alert:visible')
      .first()
      .waitFor({ timeout: 90000 });
    if (await page.isVisible('#alert'))
      throw Error(await page.textContent('#alert'));
    return page
      .locator('textarea')
      .evaluateAll((nodes) => nodes.map((n) => n.value).join(' '));
  };
  await page.goto(origin);
  assert.equal(
    await page.evaluate(
      () =>
        performance
          .getEntriesByType('resource')
          .filter((r) => r.name.includes('/assets/')).length
    ),
    0
  );
  for (const selector of ['#selectPane h2', '#choose', '.last .create']) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click(selector),
    ]);
    assert.equal(chooser.isMultiple(), false);
  }
  await page.click('#install');
  await page.waitForSelector('#status.ok');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  console.log(browser.version(), 'cache ready');
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    assert((await page.locator('article').boundingBox()).y >= height);
    await check(width === 1440 ? 'desktop' : 'wide');
  }
  await page.locator('#como-usar').scrollIntoViewIfNeeded();
  await check('guide');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#help');
  await page.keyboard.press('Escape');
  await page.click('#credits');
  await page.keyboard.press('Escape');
  await page.click('#listen');
  await page.waitForFunction(
    () => document.querySelector('audio').currentTime > 0
  );
  await page.click('#listen');
  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await page.setViewportSize({ width: 390, height: 844 });
  await check('mobile');
  await page.click('#openMenu');
  await page.click('#sidebar a:first-child');
  await page.waitForURL('**/#features');
  await page.click('#recMode');
  await page.waitForSelector('#record:visible');
  await page.click('#chooseMode');
  const t = Date.now();
  await page.click('#try');
  const text = await result();
  console.log('offline demo', Date.now() - t, 'ms', text);
  assert.match(text, /festival/i);
  await check('mobile-editor');
  await page.click('.cue:nth-child(2) button:first-child');
  await page.waitForFunction(
    () => document.querySelector('audio').currentTime > 1
  );
  await page.click('#playback');
  await page.click('#speed');
  assert.equal(
    await page.evaluate(() => document.querySelector('audio').playbackRate),
    1.25
  );
  await page
    .locator('textarea')
    .last()
    .fill('Algumas seções do festival podem continuar até tarde.');
  for (const format of ['txt', 'srt', 'vtt']) {
    const d = page.waitForEvent('download');
    await page.click('#' + format);
    const bytes = await readFile(await (await d).path(), 'utf8');
    assert.match(bytes, /Algumas seções/);
    if (format === 'srt') assert.match(bytes, /00:00:00,\d+ --> 00:00:0\d,\d+/);
    else if (format === 'vtt')
      assert.match(bytes, /^WEBVTT\n\n1\n00:00:00\.\d+ -->/);
    else assert(!bytes.includes('-->'));
  }
  await page.click('#new');
  await page.waitForSelector('.entry');
  assert.match(await page.textContent('.entry small'), /Só nesta aba/);
  await page.reload();
  await page.waitForSelector('#sample');
  assert.equal(await page.locator('.entry').count(), 0);
  await page.click('#files');
  await page.check('#remember');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.setInputFiles('#file', {
    name: 'bad.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('bad'),
  });
  await page.waitForSelector('#alert:visible');
  const silence = Buffer.from(await readFile('site/festival.wav'));
  silence.fill(0, silence.indexOf('data') + 8);
  await page.setInputFiles('#file', {
    name: 'silent.wav',
    mimeType: 'audio/wav',
    buffer: silence,
  });
  await page.waitForSelector('#alert:visible');
  assert.match(await page.textContent('#alert'), /Nenhuma fala/);
  await page.click('#reviewSample');
  await page.click('#cancel');
  await page.waitForSelector('#home:visible');
  await page.evaluate(async () => {
    const transfer = new DataTransfer();
    const blob = await (await fetch('/festival.wav')).blob();
    transfer.items.add(
      new File([blob], 'arrastado.wav', { type: 'audio/wav' })
    );
    document
      .querySelector('#drop')
      .dispatchEvent(
        new DragEvent('drop', { bubbles: true, dataTransfer: transfer })
      );
  });
  assert.equal(await result(), text);
  await page.waitForFunction(() =>
    document.querySelector('#saving').textContent.includes('salvas')
  );
  await check('editor');
  await page.click('#search');
  await page.fill('#query', 'festival');
  await page.fill('#substitute', 'teatro');
  await page.press('#query', 'Enter');
  assert.equal(await result(), text);
  if (!isWebkit) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('.cue.match .copyCue').first().click();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      await page.locator('.cue.match textarea').first().inputValue()
    );
  }
  await page.click('#replaceAll');
  assert.match(await result(), /teatro/);
  await page.click('#undo');
  assert.equal(await result(), text);
  await page.locator('textarea').first().fill('Edição local.');
  await page.waitForFunction(() =>
    document.querySelector('#saving').textContent.includes('salvas')
  );
  await page.reload();
  await page.click('#files');
  await page.locator('.entry button').first().click();
  assert.match(await result(), /Edição local/);
  await page.click('#playback');
  await page.waitForFunction(
    () => document.querySelector('audio').currentTime > 0
  );
  await page.click('#new');
  page.once('dialog', (d) => d.accept());
  await page.click('.entry button:last-child');
  await page.waitForSelector('.entry', { state: 'detached' });
  await page.reload();
  await page.waitForSelector('#sample');
  assert.equal(await page.locator('.entry').count(), 0);
  console.log('OK: opt-in, undo, offline restoration, deletion');
  if (!isWebkit) {
    // Generate a known stream in memory. Never request a real microphone in CI.
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const ac = new AudioContext();
        await ac.resume();
        const src = ac.createBufferSource();
        src.buffer = await ac.decodeAudioData(
          await (await fetch('/festival.wav')).arrayBuffer()
        );
        const dest = ac.createMediaStreamDestination();
        src.connect(dest);
        src.start();
        return dest.stream;
      };
    });
    await page.click('#recMode');
    await page.click('#record');
    await page.waitForSelector('#stop:visible');
    await page.waitForTimeout(5500);
    await page.click('#stop');
    const transcript = await result();
    console.log('simulated mic', transcript);
    assert.match(transcript, /música|palcos|encerramento|mesmo/i);
    await page.click('#new');
  }
  for (const path of process.argv.slice(2)) {
    const t = Date.now();
    await page.setInputFiles('#file', path);
    const transcript = await result();
    assert(transcript.length > 0);
    console.log('file', Date.now() - t, transcript.length);
    await page.click('#new');
  }
  assert.deepEqual(bad, []);
  console.log(
    'OK: offline, playback, editor, exports, drag/drop, no external requests or uploads'
  );
} finally {
  await browser.close();
}
