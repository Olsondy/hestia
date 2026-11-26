#!/bin/sh
# usage: ./still.sh <Comp> <frame> [<frame> ...]  → out/qa/<Comp>-<frame>.jpg
comp=$1; shift
for f in "$@"; do
  npx remotion still src/index.ts "$comp" "out/qa/$comp-$f.jpg" --frame="$f" --image-format=jpeg --jpeg-quality=85 --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --log=error 2>&1 | grep -v "npm warn" | tail -3
done
