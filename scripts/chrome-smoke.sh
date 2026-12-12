#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-4173}"
CHROME_BIN="${CHROME_BIN:-chrome}"
LOG_FILE="${TMPDIR:-/tmp}/yas-chat-server.log"
DOM_FILE="${TMPDIR:-/tmp}/yas-chat-chrome-dom.html"
CHROME_LOG="${TMPDIR:-/tmp}/yas-chat-chrome.log"

PORT="$PORT" npm start >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT

ready=0
for attempt in $(seq 1 30); do
  if curl --fail --silent "http://127.0.0.1:$PORT/api/health" >/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  cat "$LOG_FILE"
  echo "Server did not become ready" >&2
  exit 1
fi

curl --fail --silent "http://127.0.0.1:$PORT/styles.css" >/dev/null
curl --fail --silent "http://127.0.0.1:$PORT/app.js" >/dev/null
curl --fail --silent "http://127.0.0.1:$PORT/i18n.js" >/dev/null
curl --fail --silent "http://127.0.0.1:$PORT/legal.css" >/dev/null
for page in about privacy terms commission; do curl --fail --silent "http://127.0.0.1:$PORT/$page.html" >/dev/null; done
HEALTH="$(curl --fail --silent "http://127.0.0.1:$PORT/api/health")"
grep -q '"productionReady":false' <<<"$HEALTH"
DISCOVERY="$(curl --fail --silent "http://127.0.0.1:$PORT/api/discover/products?limit=5")"
grep -q '"ok":true' <<<"$DISCOVERY"
grep -q '"products":\[\]' <<<"$DISCOVERY"

"$CHROME_BIN" \
  --headless \
  --no-sandbox \
  --disable-gpu \
  --disable-dev-shm-usage \
  --enable-logging=stderr \
  --log-level=0 \
  --virtual-time-budget=4000 \
  --dump-dom "http://127.0.0.1:$PORT/" >"$DOM_FILE" 2>"$CHROME_LOG"

grep -q "Discover better. Decide smarter." "$DOM_FILE"
grep -q "No verified products match this category and price filter yet." "$DOM_FILE"
grep -q 'href="/styles.css"' "$DOM_FILE"
grep -q 'src="/app.js"' "$DOM_FILE"
grep -q 'src="/i18n.js"' "$DOM_FILE"
grep -q "Language &amp; display\|Language & display" "$DOM_FILE"

if grep -E "Refused to (execute|apply)|Uncaught (ReferenceError|TypeError)|net::ERR_" "$CHROME_LOG"; then
  cat "$CHROME_LOG"
  echo "Chrome reported a browser execution or resource error" >&2
  exit 1
fi

echo "Chrome smoke test passed"
"$CHROME_BIN" --version
