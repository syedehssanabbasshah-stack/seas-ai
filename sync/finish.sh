#!/bin/bash
set -euo pipefail
base64 -d sync/page.b64 | gunzip > index.html
python3 - <<'PY'
import pathlib
p = pathlib.Path('sync/app.patch')
s = p.read_text(encoding='utf-8')
s = s[:s.index('diff --git a/sw.js b/sw.js')] + s[s.index('diff --git a/web/_headers b/web/_headers'):]
s = s.replace('\n\ndiff --git a/web/_headers', '\ndiff --git a/web/_headers', 1)
p.write_text(s, encoding='utf-8')
PY
git apply --index sync/app.patch
rm -f sync/app.patch sync/page.b64 sync/finish.sh
git config user.name "Seas AI"
git config user.email "seas-ai@users.noreply.github.com"
git add -A
git commit -m "Ship the modular character/cloud page with its assets"
git push
