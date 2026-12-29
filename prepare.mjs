import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import manifest from './site/assets.json' with { type: 'json' };

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir('site/assets', { recursive: true });
for (const [path, expected] of Object.entries(manifest.files)) {
  const local = 'site/assets/' + basename(path);
  const existing = await readFile(local).catch(() => null);
  if (existing && sha(existing) === expected) {
    console.log('OK', local);
    continue;
  }
  const url = path.startsWith('models/')
    ? 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/' +
      manifest.modelRevision +
      '/' +
      path
    : 'https://raw.githubusercontent.com/dkaraush/tinyasr/' +
      manifest.revision +
      '/' +
      path;
  const response = await fetch(url);
  if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha(bytes) !== expected) throw new Error('SHA-256 inválido para ' + path);
  await writeFile(local, bytes);
  console.log('Baixado', local);
}
