#!/bin/bash
set -euo pipefail
umask 077
export PATH=/usr/local/bin:/usr/bin:/bin
cd /opt/stacks/earthmc
prefix=ghcr.io/mrwinrock/earthmc-web-data
cmd="${SSH_ORIGINAL_COMMAND:-}"
if [[ "$cmd" == check ]]; then
  [[ -r .env && -r .image.env && -r compose.yaml ]]
  printf '%s\n' earthmc-ssh-ok
  exit 0
fi
if [[ ! "$cmd" =~ ^deploy\ (sha256:[0-9a-f]{64})$ ]]; then
  echo 'Unsupported EarthMC deploy command.' >&2
  exit 64
fi
digest="${BASH_REMATCH[1]}"
exec 9>.deploy.lock
flock -w 30 9
previous="$(sed -n 's/^EARTHMC_IMAGE=//p' .image.env)"
if [[ ! "$previous" =~ ^ghcr[.]io/mrwinrock/earthmc-web-data@sha256:[0-9a-f]{64}$ ]]; then
  echo 'No valid rollback image is recorded.' >&2
  exit 1
fi
next="$prefix@$digest"
dc="$(mktemp -d)"
state="$(mktemp .image.env.XXXXXX)"
rollback=0
compose() {
  local image="$1"; shift
  EARTHMC_IMAGE="$image" docker compose --env-file .image.env -f compose.yaml "$@" </dev/null
}
cleanup() {
  local rc=$?
  trap - EXIT
  if [[ "$rollback" == 1 ]]; then
    echo 'Deployment failed. Restoring the previous image.' >&2
    if ! compose "$previous" up -d --pull never --wait --wait-timeout 90 earthmc; then
      echo 'Rollback failed; check EarthMC on Labs.' >&2
    fi
  fi
  rm -f -- "$state"
  rmdir -- "$dc" 2>/dev/null || true
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker image inspect "$previous" >/dev/null
docker --config "$dc" pull "$next" </dev/null
compose "$next" config --quiet
printf 'EARTHMC_IMAGE=%s\n' "$next" > "$state"
rollback=1
compose "$next" up -d --pull never --wait --wait-timeout 90 earthmc
cid="$(compose "$next" ps -q earthmc)"
[[ -n "$cid" && -z "$(docker port "$cid" </dev/null)" ]]
compose "$next" exec -T earthmc bun -e 'for (const path of ["/health","/players","/api/v4"]) { const r=await fetch("http://127.0.0.1:3000"+path,{signal:AbortSignal.timeout(18000)}); console.log(path+" "+r.status); if(!r.ok)process.exit(1); if(path==="/health"&&(await r.json()).status!=="ok")process.exit(1); if(path==="/players"&&!(await r.text()).includes("id=\"root\""))process.exit(1); if(path==="/api/v4"&&!r.headers.get("content-type")?.includes("application/json"))process.exit(1); }'
mv -f -- "$state" .image.env
rollback=0
printf 'EarthMC healthy on %s; no host ports published.\n' "$next"
