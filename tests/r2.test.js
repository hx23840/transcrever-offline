import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resources } from '../models.js';
import manifest from '../site/assets.json' with { type: 'json' };

test('R2 stores each speech resource under its verified content hash', () => {
  const objects = resources(manifest);
  assert.equal(objects.size, Object.keys(manifest.files).length);
  assert.equal(objects.size, 41);
  for (const [route, { file, key, sha, type }] of objects) {
    assert.match(route, /^\/assets\/[\w.-]+\.(bin|wasm)$/);
    assert.equal(key, 'tinyasr/' + sha + '/' + file);
    assert.equal(
      sha,
      manifest.files[(type === 'application/wasm' ? 'web/' : 'models/') + file]
    );
  }
  assert.equal(
    objects.get('/assets/en-ru-uk.tzf.bin').file,
    manifest.languages.en
  );
  assert.equal(
    objects.get('/assets/en-es-it-pt.tzf.bin').file,
    manifest.languages.pt
  );
  assert.equal(objects.get('/assets/tinypar.tpar.bin').file, 'tinypar.tpar.gz');
  assert.equal(
    objects.get('/assets/silero_vad.onnx.bin').file,
    'silero_vad.onnx.gz'
  );
});
test('No R2 path is derived from arbitrary request input', () => {
  const object = resources(manifest);
  for (const url of [
    '/assets/other.bin',
    '/assets/../../index.html',
    '/assets/en-ru-uk.tzf.gz',
    '/assets/%2Fsecret.bin',
  ])
    assert.equal(object.has(url), false);
});
