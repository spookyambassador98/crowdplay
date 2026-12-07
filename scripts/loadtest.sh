#!/usr/bin/env bash
# Starts a fresh server (no bots, no autopilot), runs the k6 live-round test
# for each viewer count given, and samples CPU and memory of both processes.
# Usage: scripts/loadtest.sh 5000 10000 18000
set -euo pipefail
cd "$(dirname "$0")/.."
K6=${K6:-k6}
mkdir -p loadtest/results
pnpm --filter server build >/dev/null
for N in "$@"; do
  pkill -f "dist/index.js" 2>/dev/null || true
  sleep 1
  rm -f /tmp/crowdplay-load.db*
  # PIN=1 gives the server core 0 alone and k6 the other cores.
  PIN_SERVER=""; PIN_K6=""
  if [ "${PIN:-0}" = 1 ]; then PIN_SERVER="taskset -c 0"; PIN_K6="taskset -c 1-$(( $(nproc) - 1 ))"; fi
  (cd server && MAIN_BOTS=0 MAIN_AUTOPILOT=0 DB_PATH=/tmp/crowdplay-load.db LB_TICK_MS="${LB_TICK_MS:-100}" \
    $PIN_SERVER node --disable-warning=ExperimentalWarning dist/index.js > /tmp/crowdplay-load-server.log 2>&1 &)
  sleep 2
  SERVER_PID=$(pgrep -f "dist/index.js" | head -1)
  # Sample both processes once a second: CPU % of one core over the last
  # second (from /proc/<pid>/stat ticks) and RSS in MB.
  ( declare -A last
    while sleep 1; do
      for name in server k6; do
        if [ $name = server ]; then pid=$SERVER_PID; else pid=$(pgrep -x k6 | head -1 || true); fi
        [ -n "$pid" ] && [ -r /proc/$pid/stat ] || continue
        ticks=$(awk '{print $14+$15}' /proc/$pid/stat)
        rss=$(awk '/VmRSS/{print int($2/1024)}' /proc/$pid/status)
        prev=${last[$name]:-$ticks}
        last[$name]=$ticks
        echo "$(date +%s) $name cpu=$(( (ticks - prev) * 100 / $(getconf CLK_TCK) ))% rss=${rss}MB"
      done
    done ) > "loadtest/results/proc-$N.log" &
  SAMPLER=$!
  $PIN_K6 $K6 run -q --no-usage-report -e VIEWERS="$N" -e ROUNDS="${ROUNDS:-5}" -e RAMP_S="${RAMP_S:-30}" \
    -e WS_HOSTS="${WS_HOSTS:-}" -e OUT="loadtest/results/k6-$N.json" loadtest/live.js \
    2>&1 | awk '!/level=info/ || /SERVER_METRICS/' | tee "loadtest/results/summary-$N.txt"
  kill $SAMPLER || true
done
pkill -f "dist/index.js" || true
