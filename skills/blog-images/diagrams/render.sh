#!/bin/sh
# 다이어그램 HTML을 PNG로 뽑는다.
# 사용: skills/blog-images/diagrams/render.sh <slug>/<이름>.html [출력.png]
# 출력을 생략하면 src/assets/images/blog/<slug>/<이름>.png 에 저장한다.
set -eu
[ "$#" -ge 1 ] && [ -f "$1" ] || { echo "HTML 파일을 지정하세요." >&2; exit 1; }
dir="$(cd "$(dirname "$1")" && pwd)"
name="$(basename "$1" .html)"
root="$(cd "$(dirname "$0")/../../.." && pwd)"
out="${2:-$root/src/assets/images/blog/$(basename "$dir")/$name.png}"
height="$(sed -nE 's/.*<body style="--h: *([0-9]+).*/\1/p' "$1")"
[ -n "$height" ] || { echo "body에 --h(보드 높이)가 없습니다." >&2; exit 1; }
prof="$(mktemp -d)"
trap 'rm -rf "$prof"' EXIT
mkdir -p "$(dirname "$out")"
"${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" --headless --disable-gpu \
  --user-data-dir="$prof" --hide-scrollbars --force-device-scale-factor=1 --virtual-time-budget=5000 \
  --window-size="2400,$height" --screenshot="$prof/out.png" "file://$dir/$name.html" 2>"$prof/log" \
  && [ -s "$prof/out.png" ] || { cat "$prof/log" >&2; exit 1; }
mv "$prof/out.png" "$out"
echo "$out"
