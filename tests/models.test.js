import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import manifest from '../site/assets.json' with { type: 'json' };
test('Each spoken language uses the matching TinyASR decoder and pack', () => {
  const source = readFileSync(
    new URL('../sources/tinyasr/web/index.html', import.meta.url),
    'utf8'
  );
  const original = {};
  for (const [, file, list] of source.matchAll(
    /\{ file: "([^"]+.tzf)",.*?langs: (\[.*?\])/g
  )) {
    for (const code of JSON.parse(list)) original[code] = file + '.gz';
  }
  assert.equal(original.en, 'en-ru-uk.tzf.gz');
  assert.equal(original.pt, 'en-es-it-pt.tzf.gz');
  assert.deepEqual(manifest.languages, original);
});
