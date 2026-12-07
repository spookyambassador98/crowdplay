import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/db.ts';
import { Room } from '../src/room.ts';

/** A fake socket that records frames. */
const fakeWs = () => {
  const frames: any[] = [];
  return { frames, readyState: 1, bufferedAmount: 0, send: (d: string) => frames.push(JSON.parse(d)), close() {} } as any;
};

test('quiz answers score, rank and reach the leaderboard', async () => {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'cp-')), 'r.db'));
  const room = new Room(store, { code: 'T', hostKey: 'k', autopilot: false, tickMs: 20 });
  const wsA = fakeWs();
  const wsB = fakeWs();
  const a = room.join(wsA, store.createGuest('alice').account);
  const b = room.join(wsB, store.createGuest('bob').account);
  const started = room.startRound('quiz', 'q2'); // hexagon: answer index 1
  assert.ok(started.ok);
  room.answer(a, started.id, 1);
  room.answer(b, started.id, 0);
  room.answer(a, started.id, 1); // duplicate
  const ackA = wsA.frames.filter((f: any) => f.t === 'ack');
  assert.equal(ackA[0].correct, true);
  assert.equal(ackA[0].rank, 1);
  assert.equal(ackA[1].reason, 'duplicate');
  const ackB = wsB.frames.find((f: any) => f.t === 'ack');
  assert.equal(ackB.correct, false);
  assert.equal(ackB.rank, 2);
  assert.ok(wsA.frames.some((f: any) => f.t === 'ach' && f.a.id === 'first_answer'));
  await new Promise((r) => setTimeout(r, 60));
  const lb = wsB.frames.filter((f: any) => f.t === 'lb').at(-1);
  assert.equal(lb.top[0].n, 'alice');
  assert.ok(lb.v >= ackA[0].v);
  room.dispose();
  store.close();
});

test('pressing before GO is a false start', async () => {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'cp-')), 'r.db'));
  const room = new Room(store, { code: 'T', hostKey: 'k', autopilot: false });
  const ws = fakeWs();
  const p = room.join(ws, store.createGuest('eager').account);
  const r = room.startRound('buzz');
  assert.ok(r.ok);
  room.answer(p, r.id, 0);
  assert.equal(ws.frames.find((f: any) => f.t === 'ack').reason, 'false_start');
  assert.deepEqual(room.startRound('quiz'), { ok: false, error: 'round_in_progress' });
  room.dispose();
  store.close();
});

test('slow sockets skip frames instead of buffering', () => {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'cp-')), 'r.db'));
  const room = new Room(store, { code: 'T', hostKey: 'k', autopilot: false });
  const slow = fakeWs();
  room.join(slow, store.createGuest('slow').account);
  slow.bufferedAmount = 2 << 20;
  const before = slow.frames.length;
  room.broadcast({ t: 'x' });
  assert.equal(slow.frames.length, before);
  assert.equal(room.stats.framesDropped, 1);
  room.dispose();
  store.close();
});

test('leaderboard cadence stretches with audience size to stay inside the frame budget', () => {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'cp-')), 'r.db'));
  const room = new Room(store, { code: 'T', hostKey: 'k', autopilot: false, tickMs: 100, frameBudget: 100 });
  for (let i = 0; i < 5; i++) room.join(fakeWs(), store.createGuest(`p${i}`).account);
  assert.equal(room.leaderboardIntervalMs, 100);
  for (let i = 0; i < 45; i++) room.join(fakeWs(), store.createGuest(`q${i}`).account);
  assert.equal(room.leaderboardIntervalMs, 500); // 50 sockets / 100 frames per second
  room.dispose();
  store.close();
});
