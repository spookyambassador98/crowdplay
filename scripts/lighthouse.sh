#!/usr/bin/env bash
# Lighthouse (mobile form factor), 3 runs per page and profile, median reported
# by scripts/summarize.mjs. Expects the web app on :3000 and the server on :8787.
#   mobile  = Lighthouse default mobile throttling (simulated slow 4G, 4x CPU)
#   slow3g  = 400 ms RTT, 400 kbps down, 4x CPU (DevTools "Slow 3G"-class)
set -euo pipefail
cd "$(dirname "$0")/../loadtest/lighthouse"
BASE=${BASE:-http://localhost:3000}
F=(--chrome-flags="--headless=new --no-sandbox" --output=json --quiet --form-factor=mobile
   --only-categories=performance,accessibility,best-practices,seo)
for page in home play; do
  path=$([ $page = home ] && echo "" || echo $page)
  for run in 1 2 3; do
    npx -y lighthouse@13 "$BASE/$path" "${F[@]}" --output-path="./mobile-$page-$run.json"
    npx -y lighthouse@13 "$BASE/$path" "${F[@]}" --throttling.rttMs=400 --throttling.throughputKbps=400 \
      --throttling.cpuSlowdownMultiplier=4 --output-path="./slow3g-$page-$run.json"
  done
done
