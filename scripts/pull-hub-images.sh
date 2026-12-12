#!/usr/bin/env bash
# Puts Docker Hub images on a CI runner from mirror.gcr.io, tagged with the
# ref a test asks for, so testcontainers and `docker compose` find them and
# never ask Docker Hub (#3223). testcontainers discards the pull's response
# body, so a pull that fails mid-stream surfaces later as "No such image".
#
# Usage: scripts/pull-hub-images.sh <Docker Hub ref>...
#   e.g. docker.io/library/postgres:16-alpine testcontainers/ryuk:0.14.0
#
# Environment, a test seam that no workflow sets:
#   RETRY_BACKOFF_SECONDS  passed through to scripts/retry.sh
set -euo pipefail

[ "$#" -ge 1 ] || {
  echo "usage: scripts/pull-hub-images.sh <Docker Hub ref>..." >&2
  exit 2
}
here="$(cd "$(dirname "$0")" && pwd)"

for ref in "$@"; do
  repo="${ref#docker.io/}"
  if [[ "${repo}" == */* ]]; then
    registry="${repo%%/*}"
    if [[ "${registry}" == *.* || "${registry}" == *:* || "${registry}" == localhost ]]; then
      echo "::error::${ref} is not a Docker Hub image"
      exit 2
    fi
  else
    repo="library/${repo}"
  fi
  mirror="mirror.gcr.io/${repo}"
  bash "${here}/retry.sh" docker pull "${mirror}"
  docker tag "${mirror}" "${ref}"
  docker image inspect "${ref}" > /dev/null
done
