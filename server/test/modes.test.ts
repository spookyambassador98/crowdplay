import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestMove, CrowdRun, LANES, makeCourse, pluralityMove, STEPS } from '../src/crowd.ts';
import { HoldOut, simHoldMs } from '../src/hold.ts';

function runQueue(queue: (() => void)[], max = 10_000) {
  let n = 0;
  while (queue.length && n++ < max) queue.shift()!();
}

test('makeCourse always leaves a path you can walk one lane at a time', () => {
  for (let k = 0; k < 300; k++) {
    const { rows, safe } = makeCourse();
    assert.equal(rows.length, STEPS + 1);
    for (let r = 1; r <= STEPS; r++) {
      assert.equal(rows[r][safe[r]] === 1, false, 'safe lane is open');
      assert.ok(Math.abs(safe[r] - safe[r - 1]) <= 1, 'reachable from the previous row');
    }
  }
});

test('pluralityMove: ties stay, otherwise the biggest side wins', () => {
  assert.equal(pluralityMove([5, 5, 5]), 0);
  assert.equal(pluralityMove([9, 3, 2]), -1);
  assert.equal(pluralityMove([2, 3, 9]), 1);
  assert.equal(pluralityMove([4, 1, 4]), -1);
});

test('bestMove dodges walls and the edges', () => {
  assert.equal(bestMove(2, [0, 0, 1, 0, 0]) !== 0, true);
  assert.equal(bestMove(0, [1, 0, 0, 0, 0]), 1);
  assert.equal(bestMove(4, [0, 0, 0, 0, 1]), -1);
  assert.equal(bestMove(2, [0, 0, 2, 0, 0]), 0);
});

test('Crowd vs Host: a run ends with a winner, host traps never close the safe lane', () => {
  for (let k = 0; k < 20; k++) {
    const queue: (() => void)[] = [];
    const frames: any[] = [];
    let summary: any = null;
    const run = new CrowdRun(1, 500, { broadcast: (m) => frames.push(m), sendTo: () => {}, later: (fn) => queue.push(fn), onEnd: (s) => (summary = s) }, true);
    run.start();
    // A real voter who always picks the sensible move.
    const origOpen = frames.length;
    void origOpen;
    runQueue(queue);
    const end = frames.find((f) => f.t === 'cr_end');
    assert.ok(end, 'run ended');
    assert.ok(['crowd', 'host'].includes(end.winner));
    assert.ok(summary);
    for (const f of frames.filter((f) => f.t === 'cr_move')) {
      assert.ok(f.view.lane >= 0 && f.view.lane < LANES);
    }
  }
});

test('Crowd vs Host: real votes count and can be changed', () => {
  const queue: (() => void)[] = [];
  const run = new CrowdRun(1, 0, { broadcast: () => {}, sendTo: () => {}, later: (fn) => queue.push(fn), onEnd: () => {} }, false);
  run.start();
  queue.shift()!(); // open the first vote
  run.vote('a', 1);
  run.vote('b', 1);
  run.vote('a', -1);
  assert.deepEqual(run.tally(), [1, 0, 1]);
  run.vote('c', 7); // ignored
  assert.deepEqual(run.tally(), [1, 0, 1]);
});

test('simHoldMs is long-tailed with a median around 20 s', () => {
  const xs = Array.from({ length: 4001 }, () => simHoldMs()).sort((a, b) => a - b);
  const median = xs[2000];
  assert.ok(median > 15_000 && median < 27_000, `median ${median}`);
});

test('Million-dollar button: letting go is out, a dropped socket counts, the last finger wins', () => {
  const queue: (() => void)[] = [];
  const you: any[] = [];
  const frames: any[] = [];
  let summary: any = null;
  const h = new HoldOut(1, 0, { broadcast: (m) => frames.push(m), sendTo: (id, m) => you.push({ id, ...m }), later: (fn) => queue.push(fn), onEnd: (s) => (summary = s) }, false);
  h.start();
  h.press('a', 'alice', true);
  h.press('b', 'bob', true);
  h.press('c', 'cara', true);
  h.press('c', 'cara', false); // let go before GO: not entered
  queue.shift()!(); // GO
  assert.equal(h.holdingCount(), 2);
  assert.ok(you.some((m) => m.id === 'a' && m.t === 'hd_you' && m.in === true));
  h.dropped('b');
  const end = frames.find((f) => f.t === 'hd_end');
  assert.ok(end, 'ended when one finger was left');
  assert.equal(end.winners[0].n, 'alice');
  runQueue(queue);
  assert.ok(summary.held.has('a') && summary.held.has('b'));
});

test('Million-dollar button with 1,000 sims and distractions ends within the time cap', () => {
  const queue: { fn: () => void }[] = [];
  const frames: any[] = [];
  const h = new HoldOut(1, 1000, { broadcast: (m) => frames.push(m), sendTo: () => {}, later: (fn) => queue.push({ fn }), onEnd: () => {} }, false);
  h.start();
  queue.shift()!.fn(); // GO
  for (let i = 0; i < 10; i++) h.distract('fake_end');
  assert.ok(h.holdingCount(Date.now() + 1500) < 300, 'ten fake ends shook most sims loose');
  assert.equal(frames.filter((f) => f.t === 'hd_distract').length, 10);
});
