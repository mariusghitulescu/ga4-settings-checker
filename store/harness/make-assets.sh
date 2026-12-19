#!/usr/bin/env bash
# Renders the Chrome Web Store images from this harness with playwright-cli:
#   icons/16.png ... 128.png       from icons/icon.svg (and icons/icon-16.svg)
#   store/assets/screenshot-N.png  1280x800, the real side panel on the demo property
#   store/assets/promo-small.png   440x280
#   store/assets/promo-marquee.png 1400x560
# Screenshots and tiles are flattened to 24-bit RGB (the store rejects alpha).
# Needs: playwright-cli, python3 with Pillow. Usage: store/harness/make-assets.sh [icons|shots|all]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WHAT=${1:-all}
PORT=8765
S=ga4assets
BASE="http://127.0.0.1:$PORT/store/harness"
WORK=$(mktemp -d)
cd "$WORK" # playwright-cli writes its .playwright-cli/ logs into the working directory

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; playwright-cli -s=$S close >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
sleep 1
playwright-cli -s=$S open about:blank >/dev/null

load() { # url width height
  playwright-cli -s=$S resize "$2" "$3" >/dev/null
  playwright-cli -s=$S goto "$1" >/dev/null
  for _ in $(seq 1 100); do
    state=$(playwright-cli -s=$S eval "() => document.documentElement.dataset.error ? 'error: ' + document.documentElement.dataset.error : (document.documentElement.dataset.ready || document.body?.dataset.ready || '')" --raw)
    [ "$state" = '"1"' ] && return 0
    case "$state" in '"error:'*) echo "$1: $state" >&2; return 1 ;; esac
    sleep 0.2
  done
  echo "timed out: $1" >&2
  return 1
}

if [ "$WHAT" = icons ] || [ "$WHAT" = all ]; then
  load "$BASE/icons.html" 1100 200
  playwright-cli -s=$S eval "async () => JSON.stringify(await window.renderAll())" --raw > icons.json
  python3 - "$ROOT" <<'PY'
import base64, json, sys
root = sys.argv[1]
d = json.loads(open('icons.json').read().strip())
d = json.loads(d) if isinstance(d, str) else d
for size, url in d.items():
    open(f'{root}/icons/{size}.png', 'wb').write(base64.b64decode(url.split(',', 1)[1]))
    print(f'icons/{size}.png')
PY
fi

if [ "$WHAT" = shots ] || [ "$WHAT" = all ]; then
  mkdir -p "$ROOT/store/assets"
  shoot() { # query width height name
    load "$BASE/shot.html?$1" "$2" "$3"
    playwright-cli -s=$S screenshot --filename="$WORK/$4.png" >/dev/null
    python3 - "$WORK/$4.png" "$ROOT/store/assets/$4.png" "$2" "$3" <<'PY'
import sys
from PIL import Image
src, dst, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(src).convert('RGBA')
assert im.size == (w, h), f'{src} is {im.size}, expected {(w, h)}'
flat = Image.new('RGB', im.size, (255, 255, 255))
flat.paste(im, mask=im.getchannel('A'))
flat.save(dst, optimize=True)
print(dst.split('/store/')[-1], flat.size, flat.mode)
PY
  }
  for n in 1 2 3 4 5; do shoot "n=$n" 1280 800 "screenshot-$n"; done
  shoot "tile=small" 440 280 promo-small
  shoot "tile=marquee" 1400 560 promo-marquee
fi
