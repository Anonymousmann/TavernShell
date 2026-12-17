#!/usr/bin/env bash
# Real SillyTavern sandbox for testing TavernShell (same ST version as the owner's phone).
# Usage: bash dev/sandbox/setup.sh   (from the repo root; needs node, git, python3 + Pillow, playwright + Chrome)
set -e
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
ST="${ST_DIR:-/home/claude/sandbox-st}"
VER="${ST_VERSION:-1.19.1}"
if [ ! -d "$ST" ]; then git clone -q --depth 1 --branch "$VER" https://github.com/SillyTavern/SillyTavern "$ST"; fi
cd "$ST" && npm ci --no-audit --no-fund --omit=dev >/dev/null
# First start creates data/default-user; stop it after it is up.
if ! curl -s -o /dev/null http://127.0.0.1:8000/; then
  (node server.js --port 8000 --listen false --browserLaunchEnabled false > /tmp/st.log 2>&1 &)
  for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8000/ && break; sleep 1; done
fi
U="$ST/data/default-user"
python3 - "$U/settings.json" <<'PY'
import json, sys; p = sys.argv[1]; s = json.load(open(p)); s['firstRun'] = False; json.dump(s, open(p, 'w'), indent=4)
PY
python3 "$REPO/dev/sandbox/make_cards.py" "$U/characters" 10
mkdir -p "$U/extensions" && ln -sfn "$REPO" "$U/extensions/TavernShell"
echo "Sandbox ready: http://127.0.0.1:8000  (TavernShell linked from $REPO; edits show on reload)"
