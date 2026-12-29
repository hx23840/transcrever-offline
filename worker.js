// SPDX-License-Identifier: GPL-3.0-or-later
import manifest from './site/assets.json';
import { byteRange } from './range.js';
import { routes } from './routes.js';
import { resources } from './models.js';
const models = resources(manifest);
const headers = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-cache',
};
const asset = (env, path) => env.ASSETS.fetch('https://assets.local' + path);
// Cache entries are keyed by the trusted digest, never by client parameters or cookies.
async function model(env, ctx, item, path, request) {
  const { method } = request;
  const range =
    method === 'GET' &&
    byteRange(
      request.headers.get('Range'),
      request.headers.get('If-Range'),
      item.sha,
      item.size
    );
  if (range?.status === 416) return new Response(null, range);
  if (range) {
    // A partial response must never replace the complete edge entry.
    const obj = await env.MODELS.get(item.key, {
      range: {
        offset: range.start,
        length: range.end - range.start + 1,
      },
    });
    if (!obj || obj.size !== item.size)
      return new Response(null, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    return new Response(obj.body, {
      status: 206,
      headers: {
        ...headers,
        ...range.headers,
        'Content-Type': item.type,
        'X-Robots-Tag': 'noindex',
        'X-Model-Storage': 'R2',
        'X-Model-Cache': 'BYPASS',
      },
    });
  }
  const cache = caches.default;
  const cacheKey = new Request(
    new URL(request.url).origin + path + '?v=' + item.sha
  );
  const cached = await cache.match(cacheKey);
  if (cached) return deliver(cached, method, 'HIT');
  const obj =
    method === 'HEAD'
      ? await env.MODELS.head(item.key)
      : await env.MODELS.get(item.key);
  if (!obj || (item.size && obj.size !== item.size)) {
    return new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const response = new Response(method === 'HEAD' ? null : obj.body, {
    headers: {
      'Content-Type': item.type,
      'Content-Length': String(obj.size),
      'Cache-Control': 'public, max-age=31536000, immutable, no-transform',
      ETag: '"' + item.sha + '"',
      'X-Robots-Tag': 'noindex',
    },
  });
  if (method === 'GET') {
    ctx.waitUntil(
      cache
        .put(cacheKey, response.clone())
        .catch(() => console.warn('Model cache write failed', item.file))
    );
  }
  return deliver(response, method, 'MISS');
}
function deliver(resource, method, status) {
  const h = new Headers(resource.headers);
  for (const [k, v] of Object.entries(headers)) h.set(k, v);
  h.set('Accept-Ranges', 'bytes');
  h.set('X-Model-Storage', 'R2');
  h.set('X-Model-Cache', status);
  return new Response(method === 'GET' ? resource.body : null, { headers: h });
}
export default {
  async fetch(request, env, ctx) {
    const { method } = request;
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith('/source/') || !['GET', 'HEAD'].includes(method))
      return new Response(null, { status: 404 });
    // Legacy links must work even when scripts or service workers are unavailable.
    if (path === '/update') {
      return new Response(null, {
        status: 302,
        headers: {
          Location: url.searchParams.has('en') ? '/en/' : '/',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    if (path === '/index.html' || Object.hasOwn(routes, path + '/')) {
      url.pathname = path === '/index.html' ? '/' : path + '/';
      return Response.redirect(url.href, 301);
    }
    if (models.has(path))
      return model(env, ctx, models.get(path), path, request);
    if (path.startsWith('/assets/')) return new Response(null, { status: 404 });
    const page = Object.hasOwn(routes, path);
    if (
      !page &&
      (!/^\/[a-zA-Z0-9./_-]+$/.test(path) ||
        path.includes('//') ||
        path.endsWith('/') ||
        path.endsWith('.html') ||
        path.startsWith('/parts/'))
    )
      return new Response(null, { status: 404 });
    const res = await asset(env, page ? path + 'index.html' : path);
    if (!res.ok) return new Response(null, { status: 404 });
    const h = new Headers(res.headers);
    for (const [k, v] of Object.entries(headers)) h.set(k, v);
    if (path === '/api/version') h.set('Content-Type', 'application/json');
    if (path === '/manrope-latin.woff2' || path === '/waveform.svg' || path === '/logo.svg')
      h.set('Cache-Control', 'public, max-age=86400');
    if (page) {
      h.set('Content-Type', 'text/html; charset=utf-8');
      h.set(
        'Content-Security-Policy',
        headers['Content-Security-Policy'].replace(
          "connect-src 'self';",
          "connect-src 'self' https://in.pvuv.ai/in;"
        )
      );
    }
    if (path.startsWith('/licenses/'))
      h.set('X-Robots-Tag', 'noindex');
    return new Response(method === 'HEAD' ? null : res.body, { headers: h });
  },
};
