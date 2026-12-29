import { test } from 'node:test';
import { renderPage, routes } from '../pages.mjs';
import assert from 'node:assert/strict';
import { discovery } from '../discovery.mjs';
const html = renderPage('/');
test('prévia local não pede indexação', () => {
  const page = discovery(html, 'http://127.0.0.1:4178', true);
  assert.match(page.robots, /Disallow: \//);
  assert.match(page.html, /noindex/);
});
test('página pública tem uma URL e todas as perguntas visíveis antes do JS', () => {
  const page = discovery(html, 'https://offline.example.org', false);
  assert.equal(page.html.match(/<h1>/g).length, 1);
  assert.match(
    page.html,
    /rel="canonical" href="https:\/\/offline.example.org\/"/
  );
  assert.doesNotMatch(page.html, /localhost|127\.0\.0\.1|noindex/);
  assert.match(page.sitemap, /<loc>https:\/\/offline.example.org\/<\/loc>/);
  assert.match(
    page.robots,
    /Sitemap: https:\/\/offline.example.org\/sitemap.xml/
  );
  const graph = JSON.parse(
    page.html.match(/application\/ld\+json">(.+?)<\/script>/)[1]
  )['@graph'];
  assert.equal(graph[2].mainEntity.length, 22);
  for (const item of graph[2].mainEntity) assert.ok(html.includes(item.name));
});

test('English page uses English content, its own URL and reciprocal language links', () => {
  const source = renderPage('/en/');
  const page = discovery(source, 'https://offline.example.org', false);
  const graph = JSON.parse(
    page.html.match(/application\/ld\+json">(.+?)<\/script>/)[1]
  )['@graph'];
  assert.ok(graph.every((item) => item.inLanguage === 'en'));
  assert.equal(graph[1].url, 'https://offline.example.org/en/');
  assert.equal(graph[2].mainEntity.length, 22);
  assert.equal(graph[2].url, 'https://offline.example.org/en/#faq');
  assert.ok(
    page.html.includes('hreflang="pt-BR" href="https://offline.example.org/"')
  );
  assert.ok(page.sitemap.includes('/en/</loc>'));
});

test('Each route owns one intent, canonical, guide and FAQ', () => {
  const origin = 'https://offline.example.org';
  const titles = new Set(),
    descriptions = new Set(),
    headings = new Set();
  for (const path of Object.keys(routes)) {
    const { html, sitemap } = discovery(renderPage(path), origin, false, path);
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc>'));
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.doesNotMatch(html, /\{\{|<template/);
    titles.add(html.match(/<title>([^<]+)/)[1]);
    headings.add(html.match(/<h1>([^<]+)/)[1]);
    descriptions.add(html.match(/name="description" content="([^"]+)/)[1]);
    const ids = Array.from(html.matchAll(/ id="([^"]+)"/g), (m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g))
      assert.ok(ids.includes(id), id);
    if (path === '/' || path === '/en/') {
      assert.doesNotMatch(html, /<h2>[^<]*(voice memos|whatsapp)/i);
      assert.match(html, /rel="alternate"/);
    } else {
      assert.doesNotMatch(html, /rel="alternate"/);
      const graph = JSON.parse(
        html.match(/application\/ld\+json">(.+?)<\/script>/)[1]
      )['@graph'];
      assert.equal(graph[1].url, origin + path);
      assert.equal(graph[2].mainEntity.length, 4);
    }
  }
  for (const set of [headings, titles, descriptions])
    assert.equal(set.size, Object.keys(routes).length);
});
