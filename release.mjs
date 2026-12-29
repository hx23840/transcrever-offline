import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import manifest from './site/assets.json' with { type: 'json' };
import checkpoints from './sources/checkpoints.json' with { type: 'json' };
import { routes } from './routes.js';
process.env.PUBLIC_ORIGIN ??= 'https://offline.example.org';
const { files } = await import('./server.mjs');
const sha = (data) => createHash('sha256').update(data).digest('hex');
async function emit(path, bytes) {
  if (bytes.length > 25 * 1024 * 1024) throw Error('asset too large ' + path);
  await mkdir(dirname('dist' + path), { recursive: true });
  await writeFile('dist' + path, bytes);
}
if (await stat('dist').catch(() => null))
  throw Error('Build in a clean directory without dist/');
for (const [name, hash] of Object.entries(manifest.files)) {
  const file = name.split('/').pop();
  const bytes = await readFile('site/assets/' + file);
  if (bytes.length !== (manifest.sizes[file] ?? manifest.runtimeSizes[file]))
    throw Error('size ' + file);
  if (sha(bytes) !== hash) throw Error('checksum ' + file);
  if (manifest.sizes[file] || file === 'tinypar.tpar.gz') {
    const source = checkpoints.find((item) => item.model === file);
    if (!source || source.runtime_sha256 !== hash)
      throw Error('missing source ' + file);
  }
}
const archive = execFileSync(
  'tar',
  [
    '-czf',
    '-',
    '--exclude=site/assets',
    '--exclude=sources/materials',
    '--exclude=.DS_Store',
    '--exclude=._*',
    'COPYING',
    'README.md',
    'NOTICE.md',
    'package.json',
    'package-lock.json',
    'sources',
    'site',
    'tests',
    'prepare.mjs',
    'discovery.mjs',
    'pages.mjs',
    'routes.js',
    'server.mjs',
    'release.mjs',
    'worker.js',
    'models.js',
    'range.js',
    'publish-models.mjs',
    'wrangler.jsonc',
  ],
  {
    maxBuffer: 22 * 1024 * 1024,
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  }
);
const digest = sha(archive);
// Pin the page and its offline cache to the same editor assets.
function versionShell(bytes) {
  return bytes.toString().replace(
    /(['"])(\/(?:style\.css|landing\.css|app\.js|visits\.js))\1/g,
    (_, quote, path) => quote + path + '?v=' + digest.slice(0, 12) + quote
  );
}
await emit(
  '/api/version',
  JSON.stringify({ version: '0.2.5', sourceSha256: digest })
);
for (const [path, bytes] of files) {
  if (path === '/index.html' || path.startsWith('/assets/')) continue;
  if (path.endsWith('/') && !Object.hasOwn(routes, path)) throw Error(path);
  if (path.endsWith('/')) {
    const links = await readFile(
      'sources/' + routes[path][0] + '.html',
      'utf8'
    );
    await emit(
      path + 'index.html',
      Buffer.from(
        versionShell(bytes)
          .replace('<!-- release-sources -->', links)
          .replace(
            /<link rel="stylesheet" href="(\/(?:style|landing)\.css)\?v=[a-f0-9]+">/g,
            (_, file) => '<style>' + files.get(file).toString() + '</style>'
          )
      )
    );
  } else if (path === '/sw.js')
    await emit(
      path,
      Buffer.from(
        versionShell(bytes)
          .replace(
            'transcrever-pt-',
            'transcrever-pt-' + digest.slice(0, 10) + '-'
          )
          .replace(
            'key.startsWith(prefix)',
            "key.startsWith('transcrever-pt-')"
          )
      )
    );
  else await emit(path, bytes);
}
console.log('source SHA-256', digest);
