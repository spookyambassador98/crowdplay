#!/usr/bin/env bash
# Runs the Playwright E2E suite against production builds of both apps and
# reports code coverage for the web app (Chromium V8 + source maps) and the
# server (NODE_V8_COVERAGE + c8). Needs stripe-mock on :12111
# (https://github.com/stripe/stripe-mock) for the checkout test.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf coverage /tmp/crowdplay-e2e.db*
mkdir -p coverage/server-raw
pnpm --filter server build
pnpm --filter web build:e2e
(cd web && E2E_COVERAGE=1 SERVER_COVERAGE_DIR="$PWD/../coverage/server-raw" npx playwright test "$@")
(cd server && npx c8 report --temp-directory ../coverage/server-raw --reports-dir ../coverage/server \
  --reporter=json-summary --reporter=text-summary --src src --include 'src/**' --exclude-after-remap)
