import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const b = await chromium.launch({
  channel: process.env.CHANNEL,
  chromiumSandbox: true,
});
try {
  const p = await b.newPage({ javaScriptEnabled: false });
  const host = process.env.BASE_URL || 'http://127.0.0.1:4183',
    url = 'https://offline.example.org/';
  const response = await p.goto(host);
  console.log('JS disabled', response.status(), await p.title());
  assert.equal(await p.locator('h1').count(), 1);
  assert.equal(
    await p.locator('link[rel=canonical]').getAttribute('href'),
    url
  );
  assert.equal(
    await p.locator('meta[property="og:image"]').getAttribute('content'),
    url + 'preview.png'
  );
  assert.equal(await p.locator('details').count(), 22);
  assert.equal(await p.locator('h2:visible').count(), 6);
  assert.equal(
    JSON.parse(
      await p.locator('script[type="application/ld+json"]').textContent()
    )['@graph'][2].mainEntity.length,
    22
  );
  assert.match(
    await p.title(),
    /Transcrever áudio em texto grátis.*Offline e sem upload/
  );
  assert.equal(
    await p.locator('h1').innerText(),
    'Conversor de áudio para texto grátis'
  );
  assert.match(
    await p.locator('article').innerText(),
    /Como transformar áudio em texto pelo celular/
  );
  await p.getByText('Como passar a transcrição para o Word?').click();
  assert.match(
    await p.locator('details[open] p').innerText(),
    /Copiar.*DOCX fica no Word/
  );
  assert.match(await p.locator('.benefits').innerText(), /Sem upload/);
  assert.equal(
    await p.locator('link[hreflang="en"]').getAttribute('href'),
    url + 'en/'
  );
  await p.goto(host + '/en/');
  assert.equal(await p.locator('html').getAttribute('lang'), 'en');
  assert.equal(
    await p.locator('link[rel=canonical]').getAttribute('href'),
    url + 'en/'
  );
  assert.equal(
    await p.locator('link[hreflang="pt-BR"]').getAttribute('href'),
    url
  );
  assert.equal(
    await p.locator('meta[property="og:image"]').getAttribute('content'),
    url + 'english-preview.png'
  );
  assert.match(await p.title(), /Transcribe Audio to Text Free/);
  assert.match(
    await p.locator('.benefits').innerText(),
    /Free, no sign-up[\s\S]*No uploads[\s\S]*Works offline after setup/
  );
  assert.equal(
    await p.locator('h1').textContent(),
    'Free Audio to Text Converter'
  );
  assert.equal(await p.locator('details').count(), 22);
  await p.getByText('How do I transcribe an MP3 or WAV file?').click();
  assert.match(
    await p.locator('details[open] p').innerText(),
    /Choose audio.*TXT/
  );
  const robots = await (await fetch(host + '/robots.txt')).text();
  assert.match(robots, /Allow: \//);
  assert.ok(robots.includes('Sitemap: ' + url + 'sitemap.xml'));
  const xml = await (await fetch(host + '/sitemap.xml')).text();
  const entries = await p.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid sitemap');
    return Array.from(doc.getElementsByTagName('url'), (item) => ({
      loc: item.querySelector('loc').textContent,
      langs: Array.from(
        item.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'link'),
        (link) => [link.getAttribute('hreflang'), link.getAttribute('href')]
      ),
    }));
  }, xml);
  const paths = [
    '',
    'en/',
    'transcrever-audio-whatsapp/',
    'en/voice-memo-to-text/',
  ];
  assert.deepEqual(
    entries.map((e) => e.loc).sort(),
    paths.map((path) => url + path).sort()
  );
  for (const { loc, langs } of entries) {
    const path = new URL(loc).pathname;
    const expected =
      path === '/' || path === '/en/'
        ? [
            ['pt-BR', url],
            ['en', url + 'en/'],
            ['x-default', url],
          ]
        : [];
    assert.deepEqual(langs, expected);
    assert.equal((await p.goto(host + path)).status(), 200);
    const faq = await p
      .locator('article details')
      .evaluateAll((items) =>
        items.map((i) => [
          i.querySelector('summary').textContent.trim(),
          i.querySelector('p').textContent.trim(),
        ])
      );
    const graph = JSON.parse(
      await p.locator('script[type="application/ld+json"]').textContent()
    )['@graph'];
    assert.deepEqual(
      graph
        .find((item) => item['@type'] === 'FAQPage')
        .mainEntity.map((q) => [q.name, q.acceptedAnswer.text]),
      faq
    );
    if (path === '/' || path === '/en/') {
      assert.equal(
        await p.locator('.wordmark svg.logo').getAttribute('viewBox'),
        '0 0 40 40'
      );
      assert.equal(await p.locator('.feature-grid > div').count(), 6);
      assert.equal(await p.locator('.steps li').count(), 4);
      assert.equal(await p.locator('.use-grid > div').count(), 4);
      assert.equal(await p.locator('.last .create').count(), 1);
      assert.equal(await p.locator('.demo #reviewSample').count(), 1);
      assert.equal(await p.locator('.questions details').count(), 22);
      for (const [width, height] of [
        [320, 744],
        [390, 844],
        [1440, 900],
        [1920, 1080],
      ]) {
        await p.setViewportSize({ width, height });
        const choose = await p.locator('#choose').boundingBox();
        assert.ok(choose.y >= 0 && choose.y + choose.height <= height);
        assert.ok((await p.locator('article').boundingBox()).y >= height);
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
      }
    }
    assert.equal(
      await p.locator('link[rel=canonical]').getAttribute('href'),
      loc
    );
    assert.equal(
      await p.locator('meta[property="og:url"]').getAttribute('content'),
      loc
    );
    assert.deepEqual(
      await p
        .locator('link[rel=alternate][hreflang]')
        .evaluateAll((links) =>
          links.map((link) => [link.hreflang, link.href])
        ),
      expected
    );
  }
  assert.equal((await fetch(host + '/preview.png')).status, 200);
  assert.equal((await fetch(host + '/zzz')).status, 404);
  assert.equal(
    (await fetch(host + '/index.html', { redirect: 'manual' })).status,
    301
  );
  assert.equal((await fetch(host, { method: 'POST' })).status, 404);
  console.log(
    'OK: public metadata, share image, sitemap, robots, canonical, HTML guide & FAQ, 404 and uploads refused'
  );
} finally {
  await b.close();
}
