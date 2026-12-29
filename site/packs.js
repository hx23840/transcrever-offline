// The language code is passed verbatim to TinyASR. Some output modes aren't BCP 47 tags.
const variants = {
  'uz-Latin-Russian': ['Uzbeque (latino e russo)', 'Uzbek (Latin and Russian)'],
  'ar-Levantine': ['Árabe levantino', 'Levantine Arabic'],
  'ar-Gulf': ['Árabe do Golfo', 'Gulf Arabic'],
  'no-Bokmål': ['Norueguês (bokmål)', 'Norwegian (Bokmål)'],
  'no-Nynorsk': ['Norueguês (nynorsk)', 'Norwegian (Nynorsk)'],
  'ku-Kurmanji': ['Curdo (kurmanji)', 'Kurdish (Kurmanji)'],
  'ku-Sorani': ['Curdo (sorani)', 'Kurdish (Sorani)'],
  hi: ['Hindi (com inglês)', 'Hindi (with English)'],
  mr: ['Marata (com inglês)', 'Marathi (with English)'],
  pt: ['Português (Brasil)', 'Portuguese (Brazil)'],
  ar: ['Árabe padrão', 'Standard Arabic'],
};
export function tag(code) {
  if (code === 'sr_latn') return 'sr-Latn';
  if (Object.hasOwn(variants, code)) return code.split('-')[0];
  return code;
}
export function languageName(code, locale) {
  if (Object.hasOwn(variants, code)) {
    if (locale === 'pt-BR' || locale === 'en')
      return variants[code][locale === 'en' ? 1 : 0];
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    if (code === 'pt') return names.of('pt-BR');
    if (code === 'hi' || code === 'mr')
      return names.of(code) + ' + ' + names.of('en');
    if (code === 'ar') return names.of('ar');
    if (code === 'no-Bokmål') return names.of('nb');
    if (code === 'no-Nynorsk') return names.of('nn');
    if (code === 'uz-Latin-Russian')
      return names.of('uz-Latn') + ' + ' + names.of('ru');
    return names.of(tag(code)) + ' (' + code.split('-')[1] + ')';
  }
  const text = new Intl.DisplayNames([locale], { type: 'language' }).of(
    tag(code)
  );
  return text[0].toLocaleUpperCase(locale) + text.slice(1);
}
export async function catalog(select, locale, initial) {
  const response = await fetch('/assets.json');
  if (!response.ok) throw new Error('manifest');
  const manifest = await response.json();
  const codes = [initial, ...['pt', 'en'].filter((code) => code !== initial)];
  const names = codes.map((code) => [
    code,
    languageName(code, locale),
  ]);
  select.replaceChildren(
    ...names.map(
      ([code, name]) => new Option(name, code, false, code === initial)
    )
  );
  select.disabled = false;
  return manifest;
}
const cacheName = 'tinyasr-language-packs-v1';
const runtimeCache = 'tinyasr-runtime-v1';
const blockSize = 512 * 1024;
function resource(info, file, runtime = false) {
  const hash = info.files[(file.endsWith('.wasm') ? 'web/' : 'models/') + file];
  const size = (runtime ? info.runtimeSizes : info.sizes)[file];
  if (!hash || !size) throw Error('unknown model');
  const url = '/assets/' + file.replace(/\.gz$/, '.bin');
  return {
    url,
    hash,
    size,
    cache: runtime ? runtimeCache : cacheName,
    key: url + '?sha256=' + hash,
    parts: 'tinyasr-partial-' + hash,
  };
}
function resources(info, code, installed) {
  const files = [resource(info, info.languages[code])];
  if (!installed)
    for (const name of Object.keys(info.runtimeSizes))
      files.push(resource(info, name, true));
  return files;
}
// Only contiguous blocks from the same digest can be used as a prefix.
async function prefix(item, target) {
  if (!(await caches.has(item.parts))) return 0;
  const cache = await caches.open(item.parts);
  let offset = 0;
  while (offset < item.size) {
    const block = await cache.match(item.key + '&offset=' + offset);
    if (!block) break;
    const n = Number(block.headers.get('X-Bytes'));
    if (
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      n > blockSize ||
      offset + n > item.size
    )
      break;
    if (target) {
      const bytes = new Uint8Array(await block.arrayBuffer());
      if (bytes.length !== n) break;
      target.set(bytes, offset);
    }
    offset += n;
  }
  return offset;
}
export async function downloadState(info, code, installed) {
  const files = resources(info, code, installed);
  const sizes = await Promise.all(
    files.map(async (item) =>
      (await caches.match(item.key, { cacheName: item.cache }))
        ? item.size
        : prefix(item)
    )
  );
  const sum = (values) => values.reduce((a, b) => a + b, 0);
  return {
    saved: sum(sizes),
    total: sum(files.map((f) => f.size)),
    ready: !!installed && !!(await caches.match(files[0].key, { cacheName })),
  };
}
async function receive(item, signal, report) {
  const { size, key, hash, url, parts } = item;
  const cache = await caches.open(item.cache);
  const saved = await cache.match(key);
  if (saved) {
    report(size, 0);
    return saved.arrayBuffer();
  }
  const bytes = new Uint8Array(size);
  let offset = await prefix(item, bytes);
  report(offset, 0);
  signal.throwIfAborted();
  if (offset < size) {
    const request = new AbortController();
    const abort = () => request.abort();
    signal.addEventListener('abort', abort, { once: true });
    let timer, reader;
    const resetTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(abort, 25000);
    };
    let written = offset;
    async function checkpoint(end) {
      const bucket = await caches.open(parts);
      await bucket.put(
        key + '&offset=' + written,
        new Response(bytes.slice(written, end), {
          headers: { 'X-Bytes': String(end - written) },
        })
      );
      written = end;
    }
    try {
      resetTimeout();
      const headers = offset
        ? { Range: 'bytes=' + offset + '-', 'If-Range': '"' + hash + '"' }
        : {};
      const r = await fetch(url, {
        cache: 'no-store',
        headers,
        signal: request.signal,
      });
      if (r.status === 206) {
        if (
          !offset ||
          r.headers.get('Content-Range') !==
            'bytes ' + offset + '-' + (size - 1) + '/' + size ||
          r.headers.get('ETag') !== '"' + hash + '"'
        ) {
          await r.body?.cancel();
          await caches.delete(parts);
          throw Error('range');
        }
      } else if (r.status === 200) {
        // Servers can ignore Range or return a new representation. Never append it.
        if (offset) {
          await caches.delete(parts);
          offset = written = 0;
          report(0, 0);
        }
      } else {
        if (r.status === 416) await caches.delete(parts);
        throw Error('HTTP ' + r.status);
      }
      reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        resetTimeout();
        if (offset + value.length > size) throw Error('length');
        bytes.set(value, offset);
        offset += value.length;
        while (offset - written >= blockSize)
          await checkpoint(written + blockSize);
        report(offset, value.length);
      }
      if (offset !== size) throw Error('incomplete');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      if (offset < size) {
        abort();
        if (offset > written && offset - written <= blockSize)
          await checkpoint(offset);
      }
      reader?.releaseLock();
    }
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (
    Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') !== hash
  ) {
    await caches.delete(parts);
    throw Error('integrity');
  }
  await cache.put(key, new Response(bytes));
  await caches.delete(parts);
  return bytes.buffer;
}
export async function pack(info, code, installed, signal, progress) {
  const items = resources(info, code, installed);
  const total = items.reduce((n, item) => n + item.size, 0);
  const counts = items.map(() => 0);
  const tracks = [
    { samples: [], bytes: 0 },
    { samples: [], bytes: 0 },
  ];
  let last = -Infinity;
  // The model and the queue of supporting files run in parallel. A fast
  // cached helper must not inflate the estimated rate of the larger file.
  function remaining(track, now, left) {
    if (!left) return 0;
    const [start, base] = track.samples[0] ?? [now, 0];
    if (now - start < 700 || track.bytes === base) return Infinity;
    return (left * (now - start)) / (track.bytes - base);
  }
  async function load(item, index) {
    signal.throwIfAborted();
    const run = () =>
      receive(item, signal, (offset, delta) => {
        counts[index] = offset;
        const now = performance.now();
        const track = tracks[index === 0 ? 0 : 1];
        if (delta) {
          track.bytes += delta;
          if (!track.samples.length || now - track.samples.at(-1)[0] >= 150)
            track.samples.push([now, track.bytes]);
          while (track.samples.length > 2 && track.samples[1][0] < now - 6000)
            track.samples.shift();
        }
        if (now - last < 150 && offset !== item.size) return;
        last = now;
        const loaded = counts.reduce((a, b) => a + b, 0);
        if (installed && !delta && loaded === total) return;
        const modelLeft = items[0].size - counts[0];
        const ms = Math.max(
          remaining(tracks[0], now, modelLeft),
          remaining(tracks[1], now, total - loaded - modelLeft)
        );
        const seconds = Number.isFinite(ms) ? Math.ceil(ms / 1000) : null;
        progress({ loaded, total, seconds });
      });
    if (navigator.locks)
      return navigator.locks.request(item.parts, { signal }, run);
    return run();
  }
  // The language transfer runs alongside the smaller shared files.
  const [model] = await Promise.all([
    load(items[0], 0),
    (async () => {
      for (let i = 1; i < items.length; i++) await load(items[i], i);
    })(),
  ]);
  return model;
}
