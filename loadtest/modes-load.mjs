// Load test for Crowd vs Host and the Million Button: N real WebSocket players
// in one host room plus S simulated voters/holders.
//   node loadtest/modes-load.mjs [players=2000] [sims=8000] [base=http://localhost:8787]
import WebSocket from 'ws';

const N = Number(process.argv[2] ?? 2000);
const SIMS = Number(process.argv[3] ?? 8000);
const BASE = process.argv[4] ?? 'http://localhost:8787';
const WS = BASE.replace(/^http/, 'ws') + '/ws';
const post = (path, body, key) =>
  fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-host-key': key } : {}) }, body: JSON.stringify(body ?? {}) }).then((r) => r.json());

const { code, hostKey } = await post('/api/rooms');
let errors = 0;
let votes = 0;
let moves = 0;
let crowdEnd = null;
let holdEnd = null;
let releasesAcked = 0;
let maxTally = 0;
const socks = [];

await new Promise((resolve) => {
  let done = 0;
  for (let i = 0; i < N; i++) {
    const ws = new WebSocket(`${WS}?room=${code}&name=lt${i}`);
    socks.push(ws);
    ws.on('open', () => ++done === N && resolve());
    ws.on('error', () => (errors++, ++done === N && resolve()));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.t === 'cr_vote') {
        setTimeout(() => (ws.send(JSON.stringify({ t: 'cv', c: Math.floor(Math.random() * 3) - 1 })), votes++), 150 + Math.random() * 1200);
      } else if (m.t === 'cr_move' && i === 0) moves++;
      else if (m.t === 'lb' && i === 0 && m.cr) maxTally = Math.max(maxTally, m.cr.tally[0] + m.cr.tally[1] + m.cr.tally[2]);
      else if (m.t === 'cr_end' && i === 0) crowdEnd = m;
      else if (m.t === 'hd_start') {
        setTimeout(() => ws.send(JSON.stringify({ t: 'hd', c: 1 })), 500 + Math.random() * 3000);
      } else if (m.t === 'hd_go') {
        // Real players let go somewhere between 2 and 40 seconds in.
        setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'hd', c: 0 })), 2000 + Math.random() * 38_000);
      } else if (m.t === 'hd_you' && m.in === false) releasesAcked++;
      else if (m.t === 'hd_end' && i === 0) holdEnd = m;
    });
  }
});
console.log(`connected ${N - errors}/${N}`);

let t0 = Date.now();
console.log('crowd', JSON.stringify(await post(`/api/rooms/${code}/crowd`, { sims: SIMS, autoHost: true }, hostKey)));
while (!crowdEnd && Date.now() - t0 < 120_000) await new Promise((r) => setTimeout(r, 300));
console.log(`crowd: ${crowdEnd?.winner} after ${crowdEnd?.steps} steps, ${moves} moves seen, ${votes} real votes sent, peak tally ${maxTally}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);

await new Promise((r) => setTimeout(r, 9_000)); // end screen
t0 = Date.now();
console.log('hold', JSON.stringify(await post(`/api/rooms/${code}/hold`, { sims: SIMS, autoHost: true }, hostKey)));
while (!holdEnd && Date.now() - t0 < 150_000) await new Promise((r) => setTimeout(r, 300));
console.log(`hold: winner ${holdEnd?.winners?.[0]?.n} (${holdEnd?.shared} sharing) at ${(holdEnd?.ms / 1000).toFixed(1)} s, ${releasesAcked} real releases acknowledged, socket errors ${errors}`);
for (const ws of socks) ws.terminate();
process.exit(0);
