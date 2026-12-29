import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { routes } from '../routes.js';
import manifest from '../site/assets.json' with { type: 'json' };
const origin = process.env.BASE_URL || 'http://127.0.0.1:8787';
const canonical = process.env.PUBLIC_ORIGIN || 'https://offline.example.org';
const get = (path, init) => fetch(origin + path, init);
const version = await (await get('/api/version')).json();
const sw = await (await get('/sw.js')).text();
for (const path of Object.keys(routes)) {
  const r = await get(path);
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.equal(r.headers.get('set-cookie'), null);
  const html = await r.text();
  assert.ok(html.includes('href="' + canonical + path + '"'));
  assert.ok(!html.includes('rel="stylesheet"'));
  assert.ok(html.includes('<style>') && html.includes('/manrope-latin.woff2'));
  assert.ok(!r.headers.get('cache-control').includes('no-transform'));
  if (path === '/' || path === '/en/') {
    assert.ok(html.includes('class="waveform"') && html.includes('class="logo"'));
    assert.ok(!html.includes('/waveform.svg'));
  }
  const assets = ['app.js', 'visits.js'];
  for (const file of assets) {
    const url = '/' + file + '?v=' + version.sourceSha256.slice(0, 12);
    assert.ok(html.includes('"' + url + '"'), path + ' ' + file);
    assert.ok(sw.includes("'" + url + "'"), 'Offline ' + file);
  }
  assert.ok(!html.includes('/source/'));
  assert.ok(html.includes('https://github.com/hx23840/transcrever-offline/tree/v' + version.version + '"'));
  assert.ok(html.includes('class="onlineOffer upload"'));
  assert.ok(html.includes('class="onlineOffer editor"'));
  assert.ok(html.includes('href="/licenses/gpl.txt"'));
  assert.doesNotMatch(html, /localhost|127\.0\.0\.1|class="locales"|noindex/);
}
for (const [from, to] of [['/update', '/'], ['/update?en', '/en/']]) {
  const res = await get(from, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(new URL(res.headers.get('location'), origin).href, origin + to);
  assert.equal(res.headers.get('cache-control'), 'no-store');
}
assert.equal((await get('/update.js')).status, 404);
const hash = async (path) => {
  const res = await get(path);
  assert.equal(res.status, 200, path);
  return createHash('sha256')
    .update(new Uint8Array(await res.arrayBuffer()))
    .digest('hex');
};
assert.match(version.sourceSha256, /^[a-f0-9]{64}$/);
for (const v of ['0.2.0', '0.2.1', '0.2.2', '0.2.3', '0.2.4', '0.2.5', version.version]) {
  const path = '/source/' + v + '/download';
  assert.equal((await get(path)).status, 404);
  assert.equal((await get(path, { method: 'HEAD' })).status, 404);
  assert.equal(
    (await get(path + '?v=1', { headers: { Range: 'bytes=0-9' } })).status,
    404
  );
}
for (const path of [
  '/fr/',
  '/es/',
  '/de/',
  '/ms/',
  '/tr/',
  '/ru/',
  '/it/',
  '/id/',
  '/ko/',
  '/preview.css',
  '/assets/unknown.tzf.bin',
  '/en/index.html',
])
  assert.equal((await get(path)).status, 404, path);
assert.ok([403, 404].includes((await get('/.env')).status));
assert.equal((await get('/', { method: 'POST' })).status, 404);
for (const lang of process.argv.slice(2)) {
  const file = manifest.languages[lang];
  assert.equal(
    await hash('/assets/' + file.replace(/\.gz$/, '.bin')),
    manifest.files['models/' + file]
  );
  console.log('verified', file);
}
console.log('Verified release', version);
