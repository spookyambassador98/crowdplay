// k6 load test for the live round.
//
// VIEWERS simulated viewers each hold one WebSocket to a fresh room. A host
// starts ROUNDS quiz rounds; on each round every viewer answers at a random
// moment inside the first BURST_MS milliseconds, so the whole crowd answers in
// one burst. We measure, per answer:
//   answer_ack_ms         answer sent -> server ack (with exact rank) received
//   answer_to_lb_ms       answer sent -> first leaderboard frame that includes it
//                         (frame version >= the version the ack reported).
//                         Counted for correct answers only, because only they
//                         change the board and bump the version.
//   round_delivery_ms     server send time of the round frame -> received
//                         (k6 and the server share one machine and one clock)
//
// Run: k6 run -e VIEWERS=10000 loadtest/live.js
import http from 'k6/http';
import { sleep } from 'k6';
import { setTimeout } from 'k6/timers';
import { WebSocket } from 'k6/experimental/websockets';
import { Counter, Gauge, Trend } from 'k6/metrics';
import exec from 'k6/execution';

const API = __ENV.API ?? 'http://localhost:8787';
const WS = API.replace(/^http/, 'ws') + '/ws';
const VIEWERS = Number(__ENV.VIEWERS ?? 1000);
const VUS = Number(__ENV.VUS ?? Math.min(200, Math.ceil(VIEWERS / 50)));
const PER_VU = Math.ceil(VIEWERS / VUS);
const RAMP_S = Number(__ENV.RAMP_S ?? 30);
const ROUNDS = Number(__ENV.ROUNDS ?? 5);
const BURST_MS = Number(__ENV.BURST_MS ?? 2000);
const ROUND_GAP_S = 17; // 10 s answer window + 4.5 s reveal + slack
const CORRECT_RATE = Number(__ENV.CORRECT_RATE ?? 0.7);
const HOLD_S = RAMP_S + 5 + ROUNDS * ROUND_GAP_S + 5;
// Spread connections across loopback addresses so we never run out of ports.
const HOSTS = (__ENV.WS_HOSTS ?? '').split(',').filter(Boolean);

// Questions the host will ask, with the index of the right answer.
const QUESTIONS = [
  ['q2', 1], ['q3', 3], ['q5', 1], ['q8', 2], ['q11', 2], ['q13', 2], ['q15', 1], ['q16', 2],
];

const ackMs = new Trend('answer_ack_ms', true);
const lbMs = new Trend('answer_to_lb_ms', true);
const roundMs = new Trend('round_delivery_ms', true);
const connectMs = new Trend('ws_connect_ms', true);
const sent = new Counter('answers_sent');
const acked = new Counter('answers_acked');
const rejected = new Counter('answers_rejected');
const lbMatched = new Counter('lb_matched');
const wsErrors = new Counter('ws_errors');
const opened = new Counter('ws_opened');
const peak = new Gauge('server_sockets_peak');

export const options = {
  setupTimeout: '60s',
  teardownTimeout: '60s',
  scenarios: {
    viewers: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: `${HOLD_S + 60}s`,
      exec: 'viewers',
    },
    host: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: 1,
      startTime: `${RAMP_S + 5}s`,
      maxDuration: `${ROUNDS * ROUND_GAP_S + 60}s`,
      exec: 'host',
    },
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  http.post(`${API}/api/metrics/reset`);
  const res = http.post(`${API}/api/rooms`);
  if (res.status !== 201) throw new Error(`could not create room: ${res.status} ${res.body}`);
  return res.json();
}

export function host(room) {
  for (let i = 0; i < ROUNDS; i++) {
    const [questionId] = QUESTIONS[i % QUESTIONS.length];
    const r = http.post(`${API}/api/rooms/${room.code}/round`, JSON.stringify({ kind: 'quiz', questionId }), {
      headers: { 'content-type': 'application/json', 'x-host-key': room.hostKey },
    });
    if (r.status !== 200) console.error(`round ${i} failed: ${r.status} ${r.body}`);
    const m = http.get(`${API}/api/metrics`).json();
    peak.add(m.sockets);
    sleep(ROUND_GAP_S);
  }
}

const LB_RE = /^\{"t":"lb","v":(\d+)/;

export function viewers(room) {
  // 0-based index of this VU inside the viewers scenario (one iteration per VU).
  const vu = exec.scenario.iterationInTest;
  const answerFor = {};
  QUESTIONS.forEach(([, a], i) => (answerFor[i] = a));
  let roundIndex = -1;

  const open = (n) => {
    const base = HOSTS.length ? `ws://${HOSTS[(vu * PER_VU + n) % HOSTS.length]}/ws` : WS;
    const url = `${base}?room=${room.code}&name=vu${vu}-${n}`;
    const t0 = Date.now();
    const ws = new WebSocket(url);
    // Per-socket state for the answer in flight.
    let sentAt = 0;
    let ackV = -1;
    let waitingLb = false;
    let seenRounds = 0;

    ws.onopen = () => {
      connectMs.add(Date.now() - t0);
      opened.add(1);
    };
    ws.onerror = () => wsErrors.add(1);
    ws.onmessage = (e) => {
      const data = e.data;
      const now = Date.now();
      // Leaderboard frames are 10 per second per socket: read the version
      // with a regex instead of parsing the whole frame.
      const lb = LB_RE.exec(data);
      if (lb) {
        if (waitingLb && Number(lb[1]) >= ackV) {
          lbMs.add(now - sentAt);
          lbMatched.add(1);
          waitingLb = false;
        }
        return;
      }
      const m = JSON.parse(data);
      if (m.t === 'round') {
        roundMs.add(now - m.ts);
        const idx = seenRounds++;
        const right = answerFor[idx % QUESTIONS.length];
        const correct = Math.random() < CORRECT_RATE;
        const choice = correct ? right : (right + 1 + Math.floor(Math.random() * 3)) % 4;
        setTimeout(() => {
          sentAt = Date.now();
          waitingLb = false;
          ws.send(JSON.stringify({ t: 'answer', r: m.r, c: choice }));
          sent.add(1);
        }, Math.random() * BURST_MS);
      } else if (m.t === 'ack') {
        if (!m.ok) {
          rejected.add(1);
          return;
        }
        ackMs.add(now - sentAt);
        acked.add(1);
        if (m.points > 0) {
          ackV = m.v;
          waitingLb = true;
        }
      }
    };
    setTimeout(() => ws.close(), (HOLD_S - (Date.now() - startedAt) / 1000) * 1000);
  };

  const startedAt = Date.now();
  // Spread this VU's connections across the ramp window.
  for (let n = 0; n < PER_VU; n++) {
    const id = vu * PER_VU + n;
    if (id >= VIEWERS) break;
    setTimeout(() => open(n), (id / VIEWERS) * RAMP_S * 1000);
  }
}

export function teardown() {
  const m = http.get(`${API}/api/metrics`).json();
  console.log(`SERVER_METRICS ${JSON.stringify(m)}`);
  return m;
}

export function handleSummary(data) {
  const out = __ENV.OUT ?? `loadtest/results/k6-${VIEWERS}.json`;
  return { [out]: JSON.stringify(data, null, 2), stdout: textSummary(data) };
}

function textSummary(data) {
  const m = data.metrics;
  const t = (k) => (m[k] ? m[k].values : {});
  const c = (k) => (m[k] ? m[k].values.count : 0);
  const f = (v) => (v === undefined ? '-' : Math.round(v * 10) / 10);
  const line = (k) => `${k.padEnd(20)} p50 ${f(t(k).med)}  p95 ${f(t(k)['p(95)'])}  p99 ${f(t(k)['p(99)'])}  max ${f(t(k).max)} ms`;
  return [
    `viewers ${VIEWERS} (vus ${VUS} x ${PER_VU}), rounds ${ROUNDS}, burst ${BURST_MS} ms`,
    `ws opened ${c('ws_opened')}, ws errors ${c('ws_errors')}, server sockets peak ${t('server_sockets_peak').max ?? '-'}`,
    `answers sent ${c('answers_sent')}, acked ${c('answers_acked')}, rejected ${c('answers_rejected')}, lb matched ${c('lb_matched')}`,
    line('ws_connect_ms'),
    line('round_delivery_ms'),
    line('answer_ack_ms'),
    line('answer_to_lb_ms'),
    '',
  ].join('\n');
}
