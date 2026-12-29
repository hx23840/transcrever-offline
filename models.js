// SPDX-License-Identifier: GPL-3.0-or-later
// The same allowlist and immutable object keys are used for publishing and reading.
export function resources(manifest) {
  return new Map(
    Object.entries(manifest.files).map(([name, sha]) => {
      const file = name.split('/').pop();
      const url = '/assets/' + file.replace(/\.gz$/, '.bin');
      const key = 'tinyasr/' + sha + '/' + file;
      const type = file.endsWith('.wasm')
        ? 'application/wasm'
        : 'application/octet-stream';
      return [
        url,
        {
          file,
          sha,
          key,
          type,
          size: manifest.sizes[file] ?? manifest.runtimeSizes[file],
        },
      ];
    })
  );
}
