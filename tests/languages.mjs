// Run after npm run prepare:models. This checks loading, not word accuracy.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import manifest from '../site/assets.json' with { type: 'json' };
import { languageName } from '../site/packs.js';

const assets = new URL('../site/assets/', import.meta.url);
const wasm = await WebAssembly.compile(
  await readFile(new URL('tinyasr.wasm', assets))
);
async function check(name, codes) {
  const { exports: x } = await WebAssembly.instantiate(wasm, {
    env: { now: () => performance.now() / 1000 },
  });
  const put = (data) => {
    const p = x.tinyasr_alloc(data.length);
    new Uint8Array(x.memory.buffer, p, data.length).set(data);
    return [p, data.length];
  };
  const load = async (file) =>
    put(gunzipSync(await readFile(new URL(file, assets))));
  const err = x.tinyasr_alloc(512);
  const message = () =>
    Buffer.from(x.memory.buffer, err, 512).toString().split('\0')[0];
  const handle = x.tinyasr_load(
    ...(await load(name)),
    ...(await load('silero_vad.onnx.gz')),
    err,
    512
  );
  assert.ok(handle, name + ' ' + message());
  x.tinyasr_set_para(handle, ...(await load('tinypar.tpar.gz')), err, 512);
  for (const code of codes) {
    for (const ui of ['pt-BR', 'en']) assert.ok(languageName(code, ui));
    const [address] = put(Buffer.from(code + '\0'));
    const file = x.tinyasr_file_new(handle, address, 4, err, 512);
    assert.ok(file, code + ' ' + message());
    x.tinyasr_file_free(file);
  }
}
const entries = Object.entries(manifest.languages);
for (const name of new Set(Object.values(manifest.languages))) {
  const codes = entries
    .filter(([, value]) => value === name)
    .map(([code]) => code);
  await check(name, codes);
  console.log('OK', name, codes.length);
}
console.log('Loaded', entries.length, 'language and script selections');
