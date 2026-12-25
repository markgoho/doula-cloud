#!/usr/bin/env bash
# Makes a fresh cloud machine ready for the daily run that keeps Help true
# (#4681): all of trunk's history, the pinned Bun, a container engine with the
# stack's images, and the packages. Safe to run again, and worth it when the
# engine has stopped.
#
# It writes what every later shell needs to a file, because a cloud thread's
# shell keeps nothing between two calls:
#
#   bash scripts/help-setup.sh && source /tmp/help-env.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "${root}"
version="$(cat .bun-version)"
bun="${HOME}/.bun-${version}"
env_file=/tmp/help-env.sh

if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  git fetch --quiet --unshallow origin
fi

[ -x "${bun}/bin/bun" ] || bash scripts/install-bun.sh "${version}" "${bun}"

{
  echo "export PATH=${bun}/bin:\$PATH"
  echo 'export TZ=UTC CONTAINER_ENGINE=docker DOCKER_HOST=unix:///var/run/docker.sock'
  # Playwright's own browser isn't on a cloud machine; this one is.
  if [ -x /opt/pw-browsers/chromium ]; then
    echo 'export CHROMIUM_PATH=/opt/pw-browsers/chromium'
  fi
} > "${env_file}"
# shellcheck disable=SC1090
source "${env_file}"

if ! docker info > /dev/null 2>&1; then
  setsid nohup dockerd > /tmp/dockerd.log 2>&1 &
  for _ in $(seq 1 60); do
    docker info > /dev/null 2>&1 && break
    sleep 1
  done
  docker info > /dev/null 2>&1 || {
    echo "dockerd did not start:" >&2
    tail -n 20 /tmp/dockerd.log >&2
    exit 1
  }
fi

while read -r image; do
  docker image inspect "${image}" > /dev/null 2>&1 || bash scripts/pull-hub-images.sh "${image}"
done < <(sed -nE 's/^ *image: *([^ ]+).*/\1/p' app/compose.e2e.yaml)

for directory in . app site; do
  (cd "${directory}" && bun install --frozen-lockfile)
done

echo "Ready. In every shell, first: source ${env_file}"
