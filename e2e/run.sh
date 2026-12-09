#!/usr/bin/env bash
# Playwright smoke of the QR flow (e2e/smoke.spec.ts) against a LIVE stage
# container. Only inside the Playwright container, never on the host.
#
#   e2e/run.sh <container> [shots dir]
#   ADMIN_COOKIE=<hgmk_session value> e2e/run.sh my-stage /tmp/shots
#
# Smoke creates players and a played game, so never run it against production:
# use a stage container of the same image on a copy of the database. Set
# PROD_CONTAINER to the production container's name and the script refuses it.
# Without ADMIN_COOKIE the host part is skipped. The solo quiz (solo.spec.ts) is
# a separate pass once the stage has a play_event: SOLO=1 PW_ARGS=solo.
#
# The browser shares the container's network namespace (`--network container:`),
# so no reverse proxy, DNS or host port. e2e/ is mounted read-only and copied to /tmp:
# `npm ci` as root in the mounted tree would leave root-owned node_modules.
set -euo pipefail

CONTAINER="${1:?usage: e2e/run.sh <stage container> [shots dir]}"
SHOTS_DIR="${2:-}"
PORT="${PORT:-3000}"
if [ -n "${PROD_CONTAINER:-}" ] && [ "$CONTAINER" = "$PROD_CONTAINER" ]; then
  echo "e2e/run.sh: smoke writes to the database; run it against a stage, not $PROD_CONTAINER" >&2
  exit 2
fi
# Image version = @playwright/test in e2e/package.json, otherwise the image's
# browsers aren't the ones the library expects.
IMAGE="mcr.microsoft.com/playwright:v1.64.0-noble"
HERE="$(cd "$(dirname "$0")" && pwd)"

shots=()
if [ -n "$SHOTS_DIR" ]; then
  mkdir -p "$SHOTS_DIR"
  shots=(-v "$SHOTS_DIR":/shots -e SHOTS=/shots)
fi

docker run --rm --init --ipc=host \
  --network "container:$CONTAINER" \
  -e BASE_URL="http://127.0.0.1:$PORT" -e CI=1 -e ADMIN_COOKIE="${ADMIN_COOKIE:-}" -e SOLO="${SOLO:-}" -e PW_ARGS="${PW_ARGS:-}" \
  ${shots[@]+"${shots[@]}"} \
  -v "$HERE":/src:ro \
  "$IMAGE" \
  bash -c 'cp -r /src /tmp/e2e && cd /tmp/e2e && npm ci --no-audit --no-fund && npx playwright test $PW_ARGS'
