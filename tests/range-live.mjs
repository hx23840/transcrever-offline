import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import manifest from '../site/assets.json' with { type: 'json' };
const base = process.env.BASE_URL || 'http://127.0.0.1:4178';
for (const name of [
  'en-es-it-pt.tzf.gz',
  'en-ru-uk.tzf.gz',
  'tinypar.tpar.gz',
  'tinyasr.wasm',
]) {
  const url = base + '/assets/' + name.replace(/\.gz$/, '.bin');
  const ref = await readFile('site/assets/' + name);
  const sha =
    manifest.files[(name.endsWith('wasm') ? 'web/' : 'models/') + name];
  const tag = '"' + sha + '"';
  const start = ref.length - 65536;
  const res = await fetch(url, {
    headers: { Range: 'bytes=' + start + '-', 'If-Range': tag },
  });
  assert.equal(res.status, 206, name);
  assert.equal(
    res.headers.get('content-range'),
    'bytes ' + start + '-' + (ref.length - 1) + '/' + ref.length
  );
  assert.equal(res.headers.get('etag'), tag);
  assert.ok(
    Buffer.from(await res.arrayBuffer()).equals(ref.subarray(start)),
    name
  );
  const bad = await fetch(url, {
    headers: { range: 'bytes=' + ref.length + '-' },
  });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get('content-range'), 'bytes */' + ref.length);
  const full = await fetch(url, { method: 'HEAD' });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal(full.headers.get('content-range'), null);
  console.log('Verified last 64 KiB, 416 and full metadata', name);
}
const r = await fetch(base + '/assets/tinypar.tpar.bin', {
  headers: { Range: 'bytes=100-', 'If-Range': '"prior"' },
});
assert.equal(r.status, 200);
assert.ok(
  Buffer.from(await r.arrayBuffer()).equals(
    await readFile('site/assets/tinypar.tpar.gz')
  )
);
