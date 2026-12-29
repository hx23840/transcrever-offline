import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byteRange } from '../range.js';
test('A resumable GET carries the exact byte interval and strong validator', () => {
  const r = byteRange('bytes=125-', '"abcdef"', 'abcdef', 300);
  assert.equal(r.status, 206);
  assert.equal(r.start, 125);
  assert.equal(r.end, 299);
  assert.equal(r.headers['Content-Range'], 'bytes 125-299/300');
  assert.equal(r.headers['Content-Length'], '175');
  assert.equal(r.headers.ETag, '"abcdef"');
  assert.match(r.headers['Cache-Control'], /no-store/);
  assert.equal(byteRange('bytes=-3', null, 'abcdef', 300).start, 297);
  assert.equal(byteRange('bytes=0-800', null, 'abcdef', 300).end, 299);
  assert.equal(byteRange('bytes=0-0', null, 'abcdef', 300).end, 0);
});
test('An old digest must not resume against a different release', () => {
  assert.equal(byteRange('bytes=5-', '"OLD"', 'NEW', 10), null);
  assert.equal(byteRange('bytes=1-2,4-7', null, 'sha', 10), null);
  for (const header of ['bytes=10-', 'bytes=-0', 'bytes=7-3']) {
    const r = byteRange(header, null, 'sha', 10);
    assert.equal(r.status, 416);
    assert.equal(r.headers['Content-Range'], 'bytes */10');
  }
});
