#!/bin/sh
# Checks a running `docker compose up`. None of it depends on the data sources.
set -eu
base="${1:-http://127.0.0.1:8080}"

fail() { echo "FAIL: $1" >&2; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
expect() { want="$1"; shift; got="$(status "$@")"; [ "$got" = "$want" ] || fail "$* answered $got, not $want"; }
header() { curl -s -D - -o /dev/null "$1" | tr -d '\r' | grep -i "^$2:" || true; }

for path in / /api /fontes /vazou /vazou/ /favicon.svg /v1/status /openapi.json; do
  expect 200 "$base$path"
done
expect 404 "$base/nada-aqui"
expect 404 "$base/assets/nada.js"
expect 404 -X POST -H 'content-type: application/json' -d '{}' "$base/v1/leaks/email"

curl -s "$base/vazou" | grep -q '<title>Vazou</title>' || fail "/vazou is not the Vazou page"
curl -s "$base/fontes" | grep -q '<title>Vigia</title>' || fail "/fontes is not the Vigia page"

for name in content-security-policy x-frame-options x-content-type-options referrer-policy permissions-policy; do
  [ -n "$(header "$base/" "$name")" ] || fail "/ has no $name"
  [ "$(header "$base/v1/status" "$name" | wc -l)" -le 1 ] || fail "/v1/status repeats $name"
done
header "$base/nada-aqui" cache-control | grep -q no-store || fail "a missing page is cacheable"

asset="$(curl -s "$base/" | grep -o '/assets/[^"]*\.js' | head -1)"
header "$base$asset" cache-control | grep -q immutable || fail "$asset is not cached for long"
curl -s -H 'accept-encoding: gzip' -D - -o /dev/null "$base$asset" | grep -qi '^content-encoding: gzip' || fail "$asset is not compressed"

mcp() {
  curl -s -o /dev/null -w '%{http_code}' -H "host: $1" -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"1"}}}' \
    "$base/mcp"
}
[ "$(mcp localhost)" = 200 ] || fail "/mcp refused localhost"
[ "$(mcp example.invalid)" = 403 ] || fail "/mcp answered an unknown Host"

echo "smoke: ok"
