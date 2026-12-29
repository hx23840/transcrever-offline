// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted 2026-12-28 from dkaraush/tinyasr web/index.html (see assets.json).
// One selected language per worker. No streaming session, threads or language detector.
async function resource(name) {
  const r = await fetch('/assets/' + name.replace(/\.gz$/, '.bin'));
  if (!r.ok) throw new Error('Recurso indisponível: ' + name);
  if (!name.endsWith('.gz')) return r.arrayBuffer();
  return new Response(
    r.body.pipeThrough(new DecompressionStream('gzip'))
  ).arrayBuffer();
}

async function recognize({ samples, language, compressed }) {
  let wasm = await resource('tinyasr-relaxed.wasm');
  if (!WebAssembly.validate(wasm)) wasm = await resource('tinyasr.wasm');
  const { instance } = await WebAssembly.instantiate(wasm, {
    env: { now: () => performance.now() / 1000 },
  });
  const x = instance.exports;
  const bytes = () => new Uint8Array(x.memory.buffer);
  function read(ptr) {
    const memory = bytes();
    const end = memory.indexOf(0, ptr);
    return new TextDecoder().decode(memory.subarray(ptr, end));
  }
  function put(data) {
    const p = x.tinyasr_alloc(data.byteLength);
    bytes().set(new Uint8Array(data), p);
    return [p, data.byteLength];
  }
  const err = x.tinyasr_alloc(512);
  bytes()[err] = 0;
  const stream = new Response(compressed).body.pipeThrough(
    new DecompressionStream('gzip')
  );
  const model = put(await new Response(stream).arrayBuffer());
  const vad = put(await resource('silero_vad.onnx.gz'));
  const handle = x.tinyasr_load(...model, ...vad, err, 512);
  if (!handle) throw new Error(read(err));
  x.tinyasr_dealloc(...model);
  x.tinyasr_dealloc(...vad);
  const para = put(await resource('tinypar.tpar.gz'));
  x.tinyasr_set_para(handle, ...para, err, 512);
  x.tinyasr_dealloc(...para);
  const [lang] = put(new TextEncoder().encode(language + '\0'));
  const file = x.tinyasr_file_new(handle, lang, 4, err, 512);
  if (!file) throw new Error(read(err));
  const pcm = x.tinyasr_alloc(80000 * 4);
  const drain = () => {
    for (let r; (r = x.tinyasr_file_next(file));) {
      postMessage({ words: JSON.parse(read(r)) });
    }
  };
  for (let start = 0; start < samples.length; start += 80000) {
    const slice = samples.subarray(start, start + 80000);
    new Float32Array(x.memory.buffer, pcm, slice.length).set(slice);
    x.tinyasr_file_push(file, pcm, slice.length);
    drain();
    postMessage({
      progress: Math.min(0.98, (start + slice.length) / samples.length),
    });
  }
  x.tinyasr_file_finish(file);
  drain();
  x.tinyasr_file_free(file);
  postMessage({ done: true });
}
self.onmessage = (event) =>
  recognize(event.data).catch((error) => postMessage({ error: String(error) }));
