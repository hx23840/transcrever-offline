import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import manifest from '../site/assets.json' with { type: 'json' };
import { resources } from '../models.js';
const base = process.env.BASE_URL || 'http://127.0.0.1:8797';
const items = Array.from(resources(manifest));
const verifyAll = process.argv.includes('--all');
const tasks = items.filter(
  ([, item]) =>
    verifyAll ||
    !item.file.endsWith('.tzf.gz') ||
    [
      manifest.languages.en,
      manifest.languages.pt,
      manifest.languages.fr,
    ].includes(item.file)
);
let n = 0;
async function head() {
  while (n < tasks.length) {
    const [path, item] = tasks[n++];
    const r = await fetch(base + path, { method: 'HEAD' });
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get('x-model-storage'), 'R2', path);
    assert.match(r.headers.get('x-model-cache'), /^(HIT|MISS)$/);
    assert.equal(r.headers.get('etag'), '"' + item.sha + '"', path);
    if (item.size && r.headers.has('content-length'))
      assert.equal(+r.headers.get('content-length'), item.size, path);
    assert.equal(r.headers.get('content-type'), item.type);
  }
}
await Promise.all([head(), head(), head(), head()]);
console.log('Verified R2 delivery metadata for', tasks.length, 'assets');
const path = '/assets/tinypar.tpar.bin';
for (let i = 0; i < 2; i++) {
  const r = await fetch(base + path + '?test=' + i);
  const value = createHash('sha256')
    .update(new Uint8Array(await r.arrayBuffer()))
    .digest('hex');
  assert.equal(value, manifest.files['models/tinypar.tpar.gz']);
  console.log(
    'TinyPar',
    r.headers.get('x-model-cache'),
    r.headers.get('cf-ray')
  );
  await new Promise((resolve) => setTimeout(resolve, 500));
}
assert.equal((await fetch(base + path, { method: 'POST' })).status, 404);
assert.equal((await fetch(base + '/assets/missing.bin')).status, 404);
assert.equal(
  (await fetch(base + '/parts/en-es-it-pt.tzf.gz.0.bin')).status,
  404
);
if (process.argv.includes('--partial'))
  assert.equal((await fetch(base + '/assets/ar.tzf.bin')).status, 503);
