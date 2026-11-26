#!/bin/sh
# Prepares the Remotion project after a clone: dependencies, the product typeface and the music (Mixkit Stock Music Free License;
# the files are downloaded, not kept in the repository). Captures in public/tex/ come from ../capture/ (see ../README.md).
set -e
cd "$(dirname "$0")"
pnpm install --ignore-workspace --frozen-lockfile
mkdir -p public/fonts public/audio
cp ../../../assets/fonts/tsanger-yuyang/tsanger-yuyang-W0*.woff2 public/fonts/
fetch() { [ -f "public/audio/$1" ] || curl -sfL -A "Mozilla/5.0" -o "public/audio/$1" "https://assets.mixkit.co/music/$2/$2.mp3"; }
fetch bgm-enterprise.mp3 745     # House Vibez — Lily J
fetch bgm-owner-piano.mp3 22     # Piano Reflections — Ahjay Stelino
fetch bgm-owner-guitar.mp3 529   # Walking in the Park — Diego Nava
echo ready
