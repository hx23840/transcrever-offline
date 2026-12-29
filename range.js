// SPDX-License-Identifier: GPL-3.0-or-later
// A mismatched validator must yield a fresh, complete representation.
export function byteRange(header, validator, sha, size) {
  if (!header || !size || (validator && validator !== '"' + sha + '"'))
    return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  // Ignore multiple ranges and unknown units.
  if (!match || !(match[1] || match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size)
    return {
      status: 416,
      headers: {
        'Content-Range': 'bytes */' + size,
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'bytes',
      },
    };
  return {
    status: 206,
    start,
    end,
    headers: {
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store, no-transform',
      ETag: '"' + sha + '"',
    },
  };
}
