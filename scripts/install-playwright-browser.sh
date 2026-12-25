#!/usr/bin/env bash
# Downloads Playwright's Chromium, with a bounded retry. One script for every
# CI step that needs the browser (#1692): the `site` job in ci.yml,
# .github/actions/setup-playwright and gcp-dashboard-ci.yml. Run it from the
# directory that holds the Playwright dependency (`bunx playwright` resolves
# the version there). The OS libraries are install-playwright-deps.sh's.
#
# Usage: scripts/install-playwright-browser.sh [--only-shell]
#   --only-shell  chromium-headless-shell alone, about half the size.
#
# Retried with a 30s gap: cdn.playwright.dev intermittently 403s runner IPs
# with a geo-block ("not available in your location"), and Playwright's own 3
# retries fire within seconds of each other, too fast for the CDN edge to
# recover.
#
# Each attempt is capped at 120s, so a stalled CDN ends inside the attempt,
# not at the job timeout. That is safe here because nothing in this command
# runs under `sudo`: without `--with-deps` the download is one unprivileged
# process, so `timeout` can stop all of it. The worst case, 3 attempts and 2
# gaps, is 420s; .github/actions/setup-playwright has the arithmetic that
# holds it inside the job timeout.
#
# Environment, a test seam that no workflow sets: DOWNLOAD_CMD, TIMEOUT_CMD,
# RETRY_SLEEP.
set -u

attempts=3
retry_sleep="${RETRY_SLEEP:-30}"
timeout_cmd="${TIMEOUT_CMD:-timeout}"
download_cmd="${DOWNLOAD_CMD:-bunx --bun playwright install}"

for attempt in $(seq 1 "$attempts"); do
  # shellcheck disable=SC2086 # $download_cmd is a command and its words
  if "$timeout_cmd" 120 $download_cmd "$@" chromium; then
    exit 0
  fi
  if [ "$attempt" -lt "$attempts" ]; then
    echo "Browser install attempt ${attempt} failed; retrying in ${retry_sleep}s..."
    sleep "$retry_sleep"
  fi
done
echo "::error::The browser did not download in ${attempts} attempts"
exit 1
