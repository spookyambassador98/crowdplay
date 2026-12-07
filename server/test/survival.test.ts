import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeStage, makeMatch, simOutcome, Survival, type Outcome, type Entrant } from '../src/survival.ts';

const ok = (ms: number): Outcome => ({ ok: true, ms });
const out = (reason: 'false_start' | 'wrong' | 'missed'): Outcome => ({ ok: false, reason });

test('judgeStage keeps at most the fastest half and always drops failures', () => {
  const alive = ['a', 'b', 'c', 'd', 'e'];
  const o = new Map<string, Outcome>([
    ['a', ok(300)],
    ['b', ok(200)],
    ['c', out('false_start')],
    ['d', ok(250)],
    ['e', ok(900)],
  ]);
  const r = judgeStage(alive, o);
  assert.deepEqual(r.survivors, ['b', 'd', 'a']); // ceil(5/2) = 3
  assert.deepEqual(r.eliminated, ['e', 'c']); // slow passer first, then failures
  assert.equal(r.cutMs, 300);
  assert.equal(r.replay, false);
});

test('judgeStage: fewer passers than half means all passers survive', () => {
  const r = judgeStage(['a', 'b', 'c', 'd'], new Map([['a', ok(400)]]));
  assert.deepEqual(r.survivors, ['a']);
  assert.deepEqual(r.eliminated, ['b', 'c', 'd']);
});

test('judgeStage replays when nobody passes, so a show never ends empty', () => {
  const r = judgeStage(['a', 'b'], new Map([['a', out('wrong')]]));
  assert.equal(r.replay, true);
  assert.deepEqual(r.survivors, ['a', 'b']);
});

test('judgeStage final duel: exactly one winner, ties broken deterministically', () => {
  const r = judgeStage(['x', 'y'], new Map([['x', ok(250)], ['y', ok(250)]]));
  assert.deepEqual(r.survivors, ['x']);
});

test('makeMatch: one exact target, decoys share one attribute', () => {
  for (let i = 0; i < 200; i++) {
    const m = makeMatch();
    const same = m.options.filter((g) => g.shape === m.target.shape && g.color === m.target.color);
    assert.equal(same.length, 1);
    assert.equal(m.options[m.answer], m.target);
    assert.ok(m.options.some((g) => g !== m.target && g.shape === m.target.shape));
    assert.ok(m.options.some((g) => g !== m.target && g.color === m.target.color));
  }
});

test('simOutcome stays inside the window and fails rarely', () => {
  let fails = 0;
  for (let i = 0; i < 5000; i++) {
    const o = simOutcome('reaction', 0.5, 2000);
    if (!o.ok) fails++;
    else assert.ok(o.ms > 250 && o.ms <= 2000);
  }
  assert.ok(fails / 5000 < 0.08, `fail rate ${fails / 5000}`);
});

test('a full show of 1,000 sims plus one idle human ends with one winner in ~10 stages', () => {
  const entrants: Entrant[] = Array.from({ length: 1000 }, (_, i) => ({ id: `s${i}`, name: `s${i} (sim)`, sim: true, skill: Math.random() }));
  entrants.push({ id: 'human', name: 'human', sim: false, skill: 0 });
  const frames: any[] = [];
  const personal: any[] = [];
  const queue: (() => void)[] = [];
  let summary: any = null;
  const sv = new Survival(1, entrants, {
    broadcast: (m) => frames.push(m),
    sendTo: (_id, m) => personal.push(m),
    later: (fn) => queue.push(fn),
    onEnd: (s) => (summary = s),
  });
  sv.start();
  while (queue.length) queue.shift()!();
  const end = frames.find((f) => f.t === 'sv_end');
  assert.ok(end, 'show ended');
  assert.equal(sv.aliveCount, 1);
  assert.ok(end.stages >= 10 && end.stages <= 16, `stages ${end.stages}`);
  // The human never tapped, so they went out in stage 1 and were told their place.
  const you = personal.find((m) => m.t === 'sv_you' && m.s > 0);
  assert.equal(you.alive, false);
  assert.equal(you.reason, 'missed');
  assert.equal(summary.depth.get('human'), 0);
  // Survivor counts only ever shrink, by at most half (rounded up) per stage.
  const results = frames.filter((f) => f.t === 'sv_result' && !f.replay);
  for (const r of results) assert.ok(r.alive <= Math.ceil(r.before / 2));
});

test('a human who taps before GO is out with a false start', () => {
  const entrants: Entrant[] = [
    { id: 'h', name: 'h', sim: false, skill: 0 },
    { id: 's', name: 's (sim)', sim: true, skill: 1 },
  ];
  const acks: any[] = [];
  const queue: (() => void)[] = [];
  const sv = new Survival(1, entrants, {
    broadcast: () => {},
    sendTo: (_id, m) => acks.push(m),
    later: (fn) => queue.push(fn),
    onEnd: () => {},
  });
  sv.start();
  queue.shift()!(); // intro -> stage 1 armed
  sv.tap('h', 1, 0);
  assert.equal(acks.find((m) => m.t === 'sv_ack').reason, 'false_start');
  sv.tap('h', 1, 0);
  assert.equal(acks.filter((m) => m.t === 'sv_ack')[1].reason, 'duplicate');
});
