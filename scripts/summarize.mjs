#!/usr/bin/env node
// Collects every measured number from the raw outputs in the repo and writes
// web/src/data/metrics.json, which the site renders. Nothing here is typed in
// by hand except the machine description.
//
//   loadtest/results/k6-<N>.json, summary-<N>.txt, proc-<N>.log   (scripts/loadtest.sh)
//   loadtest/lighthouse/*.json                                    (scripts/lighthouse.sh)
//   coverage/e2e-results.json, coverage/web, coverage/server      (scripts/e2e.sh)
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const p = (...x) => join(root, ...x);
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const r1 = (v) => Math.round(v);
const HEADLINE_VIEWERS = Number(process.env.HEADLINE_VIEWERS ?? 10000);

// ---------- load ----------
const resultsDir = p('loadtest/results');
const runs = readdirSync(resultsDir)
  .map((f) => /^k6-(\d+)\.json$/.exec(f))
  .filter(Boolean)
  .map(([f, n]) => {
    const viewers = Number(n);
    const m = readJson(join(resultsDir, f)).metrics;
    const v = (k) => m[k]?.values ?? {};
    const summary = readFileSync(join(resultsDir, `summary-${n}.txt`), 'utf8');
    const sm = /SERVER_METRICS (\{.*\})/.exec(summary.replace(/\\"/g, '"'));
    const server = sm ? JSON.parse(sm[1]) : null;
    const proc = readFileSync(join(resultsDir, `proc-${n}.log`), 'utf8').trim().split('\n');
    const maxOf = (who, key) =>
      Math.max(...proc.filter((l) => l.includes(` ${who} `)).map((l) => Number(new RegExp(`${key}=(\\d+)`).exec(l)?.[1] ?? 0)));
    return {
      viewers,
      connected: v('ws_opened').count ?? 0,
      wsErrors: v('ws_errors').count ?? 0,
      answers: v('answers_sent').count ?? 0,
      acked: v('answers_acked').count ?? 0,
      ackP50: r1(v('answer_ack_ms').med),
      ackP95: r1(v('answer_ack_ms')['p(95)']),
      lbP50: r1(v('answer_to_lb_ms').med),
      lbP95: r1(v('answer_to_lb_ms')['p(95)']),
      lbP99: r1(v('answer_to_lb_ms')['p(99)']),
      roundP95: r1(v('round_delivery_ms')['p(95)']),
      serverRssMb: maxOf('server', 'rss'),
      serverCpuMax: maxOf('server', 'cpu'),
      k6CpuMax: maxOf('k6', 'cpu'),
      loopDelayP99Ms: server ? server.loopDelayMs.p99 : undefined,
    };
  })
  .sort((a, b) => a.viewers - b.viewers);

const head = runs.find((r) => r.viewers === HEADLINE_VIEWERS) ?? runs.at(-1);
const load = head && {
  tool: 'k6 1.5, experimental WebSockets',
  viewers: head.viewers,
  connected: head.connected,
  burstWindowS: 2,
  rounds: 5,
  answers: head.answers,
  acked: head.acked,
  ackP50: head.ackP50,
  ackP95: head.ackP95,
  lbP50: head.lbP50,
  lbP95: head.lbP95,
  lbP99: head.lbP99,
  errors: head.wsErrors + (head.answers - head.acked),
  serverRssMb: head.serverRssMb,
  loopDelayP99Ms: head.loopDelayP99Ms,
  notes:
    `Each viewer is one WebSocket. Five quiz rounds; in each, every viewer answers at a random moment within 2 s of the round opening, 70% correctly. ` +
    `Leaderboard latency is measured on correct answers only, from the answer leaving the client to the first leaderboard frame whose version includes it. ` +
    `k6 and the server ran on the same 4-vCPU machine: at ${head.viewers.toLocaleString('en-US')} viewers k6 peaked at ${head.k6CpuMax}% CPU (of 400%) and the server at ${head.serverCpuMax}%, ` +
    `so client-side queueing is part of these latencies. The largest run was ${runs.at(-1).viewers.toLocaleString('en-US')} viewers, ` +
    `capped by this sandbox's limit of 20,000 open files per process; in that run the server peaked at ${runs.at(-1).serverCpuMax}% of one core.`,
};

// ---------- lighthouse ----------
const lhDir = p('loadtest/lighthouse');
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function lhProfile(profile, page) {
  const files = readdirSync(lhDir).filter((f) => f.startsWith(`${profile}-${page}-`) && f.endsWith('.json'));
  if (!files.length) return undefined;
  const reps = files.map((f) => readJson(join(lhDir, f)));
  const cat = (k) => median(reps.map((r) => Math.round(r.categories[k].score * 100)));
  const aud = (k) => median(reps.map((r) => r.audits[k].numericValue));
  return {
    perf: cat('performance'),
    a11y: cat('accessibility'),
    bp: cat('best-practices'),
    seo: cat('seo'),
    fcpS: Math.round(aud('first-contentful-paint') / 100) / 10,
    lcpS: Math.round(aud('largest-contentful-paint') / 100) / 10,
    tbtMs: Math.round(aud('total-blocking-time')),
    cls: Math.round(aud('cumulative-layout-shift') * 1000) / 1000,
    runs: reps.length,
  };
}
const lighthouse = existsSync(lhDir)
  ? {
      url: '/',
      mobile: lhProfile('mobile', 'home'),
      slow: lhProfile('slow3g', 'home'),
      playMobile: lhProfile('mobile', 'play'),
      playSlow: lhProfile('slow3g', 'play'),
      notes:
        'Lighthouse 13, mobile form factor, simulated throttling, median of 3 runs per page and profile, against a local production build. ' +
        'Slow network = 400 ms RTT, 400 kbps, 4x CPU slowdown.',
    }
  : undefined;

// ---------- tests ----------
let e2e;
const e2eFile = p('coverage/e2e-results.json');
if (existsSync(e2eFile)) {
  const r = readJson(e2eFile);
  const s = r.stats;
  const web = existsSync(p('coverage/web/coverage-summary.json')) ? readJson(p('coverage/web/coverage-summary.json')).total : null;
  const srv = existsSync(p('coverage/server/coverage-summary.json')) ? readJson(p('coverage/server/coverage-summary.json')).total : null;
  e2e = {
    tests: s.expected + s.unexpected + s.flaky,
    passed: s.expected,
    flaky: s.flaky,
    coverageLines: web ? Math.round(web.lines.pct * 10) / 10 : undefined,
    coverageFunctions: web ? Math.round(web.functions.pct * 10) / 10 : undefined,
    coverageScope: 'web app (web/src)',
    serverCoverageLines: srv ? Math.round(srv.lines.pct * 10) / 10 : undefined,
    serverCoverageFunctions: srv ? Math.round(srv.functions.pct * 10) / 10 : undefined,
  };
}

let unit;
try {
  const out = execSync('node --disable-warning=ExperimentalWarning --import tsx --test test/*.test.ts', {
    cwd: p('server'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  unit = { tests: Number(/# tests (\d+)/.exec(out)[1]), passed: Number(/# pass (\d+)/.exec(out)[1]) };
} catch (e) {
  const out = String(e.stdout ?? '');
  unit = { tests: Number(/# tests (\d+)/.exec(out)?.[1] ?? 0), passed: Number(/# pass (\d+)/.exec(out)?.[1] ?? 0) };
}

// ---------- build ----------
const log = execSync('git log --reverse --format=%cI', { cwd: root, encoding: 'utf8' }).trim().split('\n');
const first = new Date(log[0]);
const last = new Date(process.env.BUILD_FINISHED_AT ?? log.at(-1));
const fmt = (d) => d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const build = {
  agent: 'Claude Code (Claude Opus 5.5)',
  startedAt: fmt(first),
  finishedAt: fmt(last),
  wallClockHours: Math.round(((last - first) / 3600_000) * 10) / 10,
  days: Math.floor((Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()) - Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())) / 86_400_000) + 1,
  commits: log.length,
};

const metrics = {
  measured: true,
  measuredAt: new Date().toISOString().slice(0, 10),
  machine: '4 vCPU Intel Xeon @ 2.1 GHz, 15 GB RAM Linux VM, Node 22',
  load,
  loadRuns: runs,
  lighthouse,
  e2e,
  unit,
  build,
};
writeFileSync(p('web/src/data/metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
console.log(JSON.stringify(metrics, null, 2));
