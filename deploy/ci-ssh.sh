#!/bin/bash
set -euo pipefail
umask 077
[[ "${EARTHMC_DIGEST:-}" =~ ^sha256:[0-9a-f]{64}$ ]]
[[ -n "${EARTHMC_SSH_KEY:-}" ]]
host="$(tailscale status --json | jq -er '
  [.Peer[]? | select(.HostName == "labs") | (.TailscaleIPs // [])[] | select(test("^100[.][0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3}$"))]
  | if length == 1 then .[0] else error("Expected one Labs IPv4 peer visible to this identity") end
')"
known="$(mktemp)"
key="$(mktemp)"
trap 'rm -f "$known" "$key"' EXIT
ssh-keyscan -T 8 -p 2222 -t ed25519 "$host" > "$known" 2>/dev/null
[[ "$(ssh-keygen -E sha256 -lf "$known" | awk '{ print $2 }' | sort -u)" == 'SHA256:korYDrtGBPryAPj1lPoMToDbK5A10g3DxwvGHtPx+Qs' ]]
printf '%s\n' "$EARTHMC_SSH_KEY" | tr -d '\r' > "$key"
unset EARTHMC_SSH_KEY
ssh -i "$key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o "UserKnownHostsFile=$known" -o ConnectTimeout=10 -p 2222 nongwin@"$host" "deploy $EARTHMC_DIGEST" < /dev/null
