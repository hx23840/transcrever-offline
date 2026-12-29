import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import manifest from './site/assets.json' with { type: 'json' };
import { resources } from './models.js';
const files = [...resources(manifest).values()];
const config = JSON.parse(await readFile(new URL('./wrangler.jsonc', import.meta.url), 'utf8'));
const bucket = config.r2_buckets.find((item) => item.binding === 'MODELS')?.bucket_name;
if (!bucket || (process.argv[2] === '--remote' && bucket === 'offline-example-models'))
  throw Error('Choose your own MODELS bucket in wrangler.jsonc first.');
const requested = process.argv.slice(3);
const flag = process.argv[2];
if (
  !['--local', '--remote'].includes(flag) ||
  requested.some((name) => !files.some((item) => item.file === name))
)
  throw Error('Use node publish-models.mjs --local|--remote [file ...]');
for (const { file, key, type, sha } of files) {
  if (requested.length && !requested.includes(file)) continue;
  const path = 'site/assets/' + file;
  if (
    createHash('sha256')
      .update(await readFile(path))
      .digest('hex') !== sha
  )
    throw Error(file);
  execFileSync(
    'wrangler',
    [
      'r2',
      'object',
      'put',
      bucket + '/' + key,
      flag,
      '--file',
      path,
      '--content-type',
      type,
      '--cache-control',
      'public, max-age=31536000, immutable, no-transform',
    ],
    { stdio: 'inherit' }
  );
}
