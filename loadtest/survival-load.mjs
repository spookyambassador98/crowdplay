// Survival load test: N real WebSocket players in one host room plus S simulated
// entrants. Every player taps on GO after a human-like delay (and picks the
// right glyph on match stages). Prints acks, errors and per-stage cut sizes.
//   node loadtest/survival-load.mjs [players=2000] [sims=8000] [base=http://localhost:8787]
import WebSocket from 'ws';

const N = Number(process.argv[2] ?? 2000);
const SIMS = Number(process.argv[3] ?? 8000);
const BASE = process.argv[4] ?? 'http://localhost:8787';
const WS = BASE.replace(/^http/, 'ws') + '/ws';

const { code, hostKey } = await (await fetch(`${BASE}/api/rooms`, { method: 'POST' })).json();
let open = 0, errors = 0, acksOk = 0, acksBad = 0, ended = null;
const ackLat = [];
const stages = [];
const socks = [];
const sameGlyph = (a, b) => a.shape === b.shape && a.color === b.color;

await new Promise((resolve) => {
  let done = 0;
  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(`${WS}?room=${code}&name=lt${i}`);
    socks.push(ws);
    let sentAt = 0;
    ws.on('open', () => { open++; if (++done === N) resolve(); });
    ws.on('error', () => { errors++; if (++done === N) resolve(); });
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.t === 'sv_go') {
        const delay = 220 + Math.random() * 400;
        const c = m.options ? m.options.findIndex((g) => sameGlyph(g, m.target)) : 0;
        setTimeout(() => { sentAt = Date.now(); ws.send(JSON.stringify({ t: 'sv', s: m.s, c })); }, delay);
      } else if (m.t === 'sv_ack') {
        if (m.ok) { acksOk++; ackLat.push(Date.now() - sentAt); } else if (m.reason !== 'out') acksBad++;
      } else if (m.t === 'sv_result' && i === 0) {
        stages.push(`${m.s}:${m.kind} ${m.before}->${m.alive} cut ${m.cutMs}ms`);
      } else if (m.t === 'sv_end' && i === 0) {
        ended = m;
      }
    });
  }
});
console.log(`connected ${open}/${N}, errors ${errors}`);
const t0 = Date.now();
const r = await fetch(`${BASE}/api/rooms/${code}/survival`, { method: 'POST', headers: { 'x-host-key': hostKey, 'content-type': 'application/json' }, body: JSON.stringify({ sims: SIMS }) });
console.log('start', r.status, await r.text());
while (!ended && Date.now() - t0 < 240_000) await new Promise((res) => setTimeout(res, 500));
ackLat.sort((a, b) => a - b);
const pct = (p) => ackLat[Math.min(ackLat.length - 1, Math.floor(ackLat.length * p))];
console.log(stages.join('\n'));
console.log(`winner ${ended?.winner?.n} after ${ended?.stages} stages, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`acks ok ${acksOk}, rejected ${acksBad}, ack p50 ${pct(0.5)} ms, p95 ${pct(0.95)} ms, p99 ${pct(0.99)} ms, socket errors ${errors}`);
for (const ws of socks) ws.terminate();
process.exit(0);
