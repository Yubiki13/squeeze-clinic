#!/usr/bin/env bash
# Serve Squeeze Clinic locally and open it in the browser.
cd "$(dirname "$0")"
PORT="${PORT:-8140}"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 0.4
xdg-open "http://127.0.0.1:$PORT/" >/dev/null 2>&1 || echo "Open http://127.0.0.1:$PORT/"
echo "Squeeze Clinic: Extractor Edition running at http://127.0.0.1:$PORT/  (Ctrl+C to stop)"
wait $SERVER
