// Activate a complete shell without navigating any open clients.
const prefix = 'transcrever-pt-';
const version = prefix + 'BUILD_HASH';
const shell = [
  '/',
  '/en/',
  '/en/voice-memo-to-text/',
  '/transcrever-audio-whatsapp/',
  '/channels.wav',
  '/packs.js',
  '/library.js',
  '/style.css',
  '/landing.css',
  '/waveform.svg',
  '/app.js',
  '/visits.js',
  '/transcript.js',
  '/asr.js',
  '/manrope-latin.woff2',
  '/logo.svg',
  '/festival.wav',
  '/example.png',
  '/licenses/gpl.txt',
  '/licenses/silero.txt',
  '/licenses/manrope.txt',
];
/* local preview */
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      try {
        const info = await fetch('/assets.json', { cache: 'no-store' });
        const { files } = await info.clone().json();
        await cache.put('/assets.json', info);
        await cache.addAll(
          shell.map((path) => new Request(path, { cache: 'reload' }))
        );

        for (const [file, expected] of Object.entries(files)) {
          if (file.endsWith('.tzf.gz')) continue;
          const path =
            '/assets/' + file.split('/').pop().replace(/\.gz$/, '.bin');
          // First setup already fetched and verified the runtime with the language.
          // Existing installations can also update the shell independently.
          const key = path + '?sha256=' + expected;
          const staged = await caches.match(key, {
            cacheName: 'tinyasr-runtime-v1',
          });
          const r = staged || (await fetch(path));
          if (!r.ok) throw new Error(path);
          const bytes = await r.arrayBuffer();
          const digest = await crypto.subtle.digest('SHA-256', bytes);
          const actual = Array.from(new Uint8Array(digest), (n) =>
            n.toString(16).padStart(2, '0')
          ).join('');
          if (actual !== expected) throw new Error('SHA-256: ' + file);
          await cache.put(
            path,
            new Response(bytes, {
              headers: {
                'Content-Type': path.endsWith('.wasm')
                  ? 'application/wasm'
                  : 'application/octet-stream',
              },
            })
          );
        }
        // Keep staged resources across failed installs, not after success.
        await caches.delete('tinyasr-runtime-v1');
        await self.skipWaiting();
      } catch (error) {
        await caches.delete(version);
        throw error;
      }
    })()
  )
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin)
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      if (req.mode === 'navigate' && shell.includes(new URL(req.url).pathname)) {
        try {
          const response = await fetch(req, { cache: 'no-cache', signal: AbortSignal.timeout(3500) });
          if (response.ok) return response;
        } catch {
          // A complete offline copy is available for every public page.
        }
      }
      return (await cache.match(req, { ignoreSearch: req.mode === 'navigate' })) || fetch(req);
    })()
  );
});
