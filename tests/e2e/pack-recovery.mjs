import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({
  channel: process.env.CHANNEL,
  chromiumSandbox: true,
});
try {
  const p = await browser.newPage();
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:4178');
  const result = await p.evaluate(async () => {
    const { pack, downloadState } = await import('/packs.js');
    const original = window.fetch;
    const bytes = new Uint8Array(1200000).fill(31);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      (n) => n.toString(16).padStart(2, '0')
    ).join('');
    const file = 'fixture.tzf.gz';
    const info = {
      languages: { pt: file },
      files: { ['models/' + file]: hash },
      sizes: { [file]: bytes.length },
    };
    const request = async () =>
      pack(info, 'pt', true, new AbortController().signal, () => {});
    const state = async () => downloadState(info, 'pt', true);
    const rejected = async () => {
      try {
        await request();
        return 'unexpected success';
      } catch (e) {
        return e.message;
      }
    };
    const ranges = [];
    function respond(body, options) {
      window.fetch = async (url, init) => {
        ranges.push(init.headers.Range ?? null);
        return new Response(body, options);
      };
    }
    try {
      respond(bytes.slice(0, 700000));
      const truncated = await rejected();
      const partial = await state();
      respond(bytes.slice(700000), {
        status: 206,
        headers: {
          'Content-Range': 'bytes 0-499999/1200000',
          ETag: '"' + hash + '"',
        },
      });
      const mismatch = await rejected();
      const reset = await state();
      const wrong = bytes.slice();
      wrong[1]++;
      respond(wrong);
      const corrupt = await rejected();
      const afterCorruption = await state();
      respond(bytes.slice(0, 200000));
      await rejected();
      respond(bytes);
      const full = await request();
      const ready = await state();
      return {
        truncated,
        partial,
        mismatch,
        reset,
        corrupt,
        afterCorruption,
        ranges,
        size: full.byteLength,
        ready,
      };
    } finally {
      window.fetch = original;
    }
  });
  assert.equal(result.truncated, 'incomplete');
  assert.equal(result.partial.saved, 700000);
  assert.equal(result.partial.ready, false);
  assert.equal(result.mismatch, 'range');
  assert.equal(result.reset.saved, 0);
  assert.equal(result.corrupt, 'integrity');
  assert.equal(result.afterCorruption.ready, false);
  assert.equal(result.afterCorruption.saved, 0);
  assert.deepEqual(result.ranges, [
    null,
    'bytes=700000-',
    null,
    null,
    'bytes=200000-',
  ]);
  assert.equal(result.size, 1200000);
  assert.equal(result.ready.ready, true);
  console.log(
    'Verified truncated, mismatched, corrupt and full fallback downloads'
  );
} finally {
  await browser.close();
}
