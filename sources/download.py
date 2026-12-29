"""Retrieve editable TinyASR materials. Run python3 sources/download.py en-es-it-pt en-ru-uk tinypar"""
import hashlib
import json
import pathlib
import sys
import urllib.request

root = pathlib.Path(__file__).resolve().parent
revision = json.loads((root.parent / 'site/assets.json').read_text())['modelRevision']
models = set(sys.argv[1:])
if not models:
    raise SystemExit(__doc__)
for path, digest in json.loads((root / 'materials.json').read_text()).items():
    if path.startswith('checkpoints/') and path.split('/')[2] not in models:
        continue
    dest = root / 'materials' / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/' + revision + '/' + path
    sha = hashlib.new('sha256' if len(digest)==64 else 'sha1')
    with urllib.request.urlopen(url, timeout=180) as response:
        data = response.read()
        if len(digest) == 40:
            sha.update(b'blob %d\0' % len(data))
        sha.update(data)
        if sha.hexdigest() != digest:
            raise ValueError(path)
        dest.write_bytes(data)
        print(dest)
