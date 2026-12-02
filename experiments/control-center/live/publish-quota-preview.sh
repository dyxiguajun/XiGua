#!/bin/sh
# Run on the existing NAS private preview host with its staged release directory.
set -eu
root=/vol3/services/ai-farm-preview
release=${1:?release directory name required}
expected=${2:?currently deployed release required}
cd "$root"
exec 9>publish.lock
flock -n 9 || exit 75
previous=$(readlink -f current)
test "$previous" = "$root/releases/$expected" || {
  printf '%s\n' 'Preview changed since staging. Restage from the deployed release.' >&2
  exit 75
}
staged="$root/releases/$release"
test -r "$staged/live/compose.preview.yaml"
test -r "$staged/quota-policy/quota_policy/shadow.py"
test -r "$staged/engine/progress-lifecycle.mjs"

activate() {
  install -m 644 "$2" .compose-quota-next
  mv -f .compose-quota-next compose.yaml
  ln -sfn "$1" .current-quota-next
  mv -Tf .current-quota-next current
}

rollback() {
  result=$?
  if [ "$result" -ne 0 ]; then
    docker compose rm --stop --force quota-shadow || true
    activate "$previous" "$staged/previous-compose.yaml"
    docker compose up -d --no-build --pull never --force-recreate --wait --wait-timeout 40
    printf '%s\n' "Restored private preview $expected" >&2
  fi
}
cp compose.yaml "$staged/previous-compose.yaml"
trap rollback EXIT
activate "$staged" "$staged/live/compose.preview.yaml"
docker compose up -d --no-build --pull never --force-recreate --wait --wait-timeout 60
curl -fsS --max-time 4 http://127.0.0.1:19884/health >/dev/null
curl -fsS --max-time 4 http://127.0.0.1:19890/health >/dev/null
trap - EXIT
printf '%s\n' "Published private preview $release"
