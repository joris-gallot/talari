#!/bin/bash
# Draws public/og.png, the link preview, from scripts/og.html with headless Chrome. Needs node_modules installed.
set -euo pipefail
cd "$(dirname "$0")/.."
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
"$chrome" --headless --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --virtual-time-budget=3000 --screenshot="$PWD/public/og.png" "file://$PWD/scripts/og.html" 2>/dev/null
echo "public/og.png"
