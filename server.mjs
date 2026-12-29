import { byteRange } from './range.js';
import { resources } from './models.js';
import { renderPage, routes } from './pages.mjs';
import { discovery } from './discovery.mjs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';

const port = Number(process.env.PORT || 4178);
const preview = !process.env.PUBLIC_ORIGIN;
const pagePaths = Object.keys(routes);
const base = new URL(process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port);
if (!preview && (base.protocol !== 'https:' || base.href !== base.origin + '/'))
  throw new Error('PUBLIC_ORIGIN precisa ser uma origem HTTPS.');
const types = {
  '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8',
  '.wav': 'audio/wav',
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const root = new URL('./site/', import.meta.url);
const paths = [
  'channels.wav',
  'english-preview.png',
  'packs.js',
  'app.js',
  'visits.js',
  'library.js',
  'preview.png',
  'example.png',
  'style.css',
  'landing.css',
  'waveform.svg',
  'asr.js',
  'transcript.js',
  'assets.json',
  'logo.svg',
  'festival.wav',
  'manrope-latin.woff2',
  'licenses/manrope.txt',
  'licenses/silero.txt',
  'licenses/gpl.txt',
  'sw.js',
];
const manifest = JSON.parse(await readFile(new URL('assets.json', root)));
const packs = resources(manifest);
export const files = new Map();
const hash = createHash('sha256');
for (const path of paths) {
  const file = await readFile(new URL(path, root));
  files.set('/' + path.replace(/\.gz$/, '.bin'), file);
  hash.update(file);
}
for (const path of pagePaths) {
  const page = discovery(
    renderPage(path),
    base.origin,
    preview,
    path
  );
  files.set(path, Buffer.from(page.html));
  hash.update(page.html);
  if (path === '/') {
    files.set('/robots.txt', Buffer.from(page.robots));
    files.set('/sitemap.xml', Buffer.from(page.sitemap));
  }
}
files.set(
  '/sw.js',
  Buffer.from(
    files
      .get('/sw.js')
      .toString()
      .replace('BUILD_HASH', hash.digest('hex').slice(0, 16))
  )
);
files.set('/index.html', files.get('/'));
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (
    !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
    !['GET', 'HEAD'].includes(req.method) ||
    (path !== '/update' && !files.has(path) && !packs.has(path) && !pagePaths.includes(path + '/'))
  ) {
    res.writeHead(404).end();
    return;
  }
  if (path === '/update') {
    const url = new URL(req.url, 'http://localhost');
    res.writeHead(302, {
      Location: url.searchParams.has('en') ? '/en/' : '/',
      'Cache-Control': 'no-store',
    }).end();
    return;
  }
  if (!path.endsWith('/') && pagePaths.includes(path + '/')) {
    res.writeHead(301, { Location: path + '/' }).end();
    return;
  }
  if (packs.has(path)) {
    const item = packs.get(path);
    const range =
      req.method === 'GET' &&
      byteRange(
        req.headers.range,
        req.headers['if-range'],
        item.sha,
        item.size
      );
    if (range?.status === 416) {
      res.writeHead(416, range.headers).end();
      return;
    }
    const stream = createReadStream(
      new URL('assets/' + item.file, root),
      range ? { start: range.start, end: range.end } : {}
    );
    stream.once('error', () =>
      res.headersSent ? res.destroy() : res.writeHead(404).end()
    );
    stream.once('open', () => {
      res.writeHead(range ? 206 : 200, {
        'Content-Type': item.type,
        'Accept-Ranges': 'bytes',
        ETag: '"' + item.sha + '"',
        'Content-Length': item.size,
        ...(range ? range.headers : {}),
        'Cache-Control': 'no-cache',
        'X-Robots-Tag': 'noindex',
      });
      stream.pipe(res);
    });
    res.on('close', () => stream.destroy());
    return;
  }
  if (path === '/index.html') {
    res.writeHead(301, { Location: '/' }).end();
    return;
  }
  const body = files.get(path);
  res.writeHead(200, {
    'Content-Type': types[extname(path)] || 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
    ...(preview || path.startsWith('/licenses/')
      ? { 'X-Robots-Tag': 'noindex' }
      : {}),
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  });
  res.end(body);
});
if (import.meta.main)
  server.listen(port, '127.0.0.1', () =>
    console.log('Transcrever Offline  http://127.0.0.1:' + port)
  );
