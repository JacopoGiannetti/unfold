#!/usr/bin/env bash
# Solo sviluppo su WSL: screenshot con Chrome di Windows. Uso: winshot.sh <file.html> <nome> <query> [w] [h]
set -e
WIN_DIR="/mnt/c/Users/$(cmd.exe /c 'echo %USERNAME%' 2>/dev/null | tr -d '\r')/AppData/Local/Temp/unfold-shot"
mkdir -p "$WIN_DIR" "$(dirname "$0")/../out/shots"
cp "$1" "$WIN_DIR/d.html"
WIN_PATH=$(wslpath -w "$WIN_DIR")
"/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars \
  --window-size="${4:-1600},${5:-1000}" --virtual-time-budget=4000 \
  --screenshot="$WIN_PATH\\s.png" "file:///$(echo "$WIN_PATH" | tr '\\' '/')/d.html?$3" 2>/dev/null || true
cp "$WIN_DIR/s.png" "$(dirname "$0")/../out/shots/$2.png"
echo "out/shots/$2.png"
