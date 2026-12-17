#!/usr/bin/env bash
# TavernShell loading screen: one-time setup (Termux).
# Adds ONE line to SillyTavern's own custom-CSS file (data/_css/user.css), which SillyTavern loads first
# and never overwrites on updates. No SillyTavern program file is changed.
#   Turn on:   bash setup-loading-screen.sh
#   Turn off:  bash setup-loading-screen.sh remove
LINE='@import url("/user/files/ts-boot.css"); /* TavernShell loading screen */'
dir="$(cd "$(dirname "$0")" && pwd)"
root=""
d="$dir"
for _ in 1 2 3 4 5 6 7 8; do
  d="$(dirname "$d")"
  if [ -f "$d/server.js" ] && [ -f "$d/public/index.html" ]; then root="$d"; break; fi
done
if [ -z "$root" ]; then echo "Could not find the SillyTavern folder above $dir"; exit 1; fi
css_dir="$root/data/_css"
css="$css_dir/user.css"
mkdir -p "$css_dir"
touch "$css"
if [ "$1" = "remove" ]; then
  grep -v 'ts-boot.css' "$css" > "$css.tmp" && mv "$css.tmp" "$css"
  echo "Done: SillyTavern's own loading screen is back. Reload SillyTavern."
  exit 0
fi
if grep -q 'ts-boot.css' "$css"; then
  echo "Already set up. Nothing to do."
  exit 0
fi
# @import must be the first line of a CSS file, so it goes on top.
{ echo "$LINE"; cat "$css"; } > "$css.tmp" && mv "$css.tmp" "$css"
echo "Done: the TavernShell loading screen shows from the next reload of SillyTavern."
echo "(File changed: $css)"
