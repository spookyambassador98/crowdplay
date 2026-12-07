import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RankIndex } from '../src/rank.ts';

test('rank counts strictly higher scores', () => {
  const r = new RankIndex(8);
  [0, 0, 100, 250, 250, 900].forEach((s) => r.add(s));
  assert.equal(r.rankOf(900), 1);
  assert.equal(r.rankOf(250), 2);
  assert.equal(r.rankOf(100), 4);
  assert.equal(r.rankOf(0), 5);
});

test('move and grow keep counts exact', () => {
  const r = new RankIndex(4);
  for (let i = 0; i < 100; i++) r.add(0);
  r.move(0, 50_000); // forces several doublings
  r.move(0, 10);
  assert.equal(r.count, 100);
  assert.equal(r.rankOf(50_000), 1);
  assert.equal(r.rankOf(10), 2);
  assert.equal(r.rankOf(0), 3);
});

test('matches a brute-force rank on random data', () => {
  const r = new RankIndex(16);
  const scores: number[] = [];
  for (let i = 0; i < 2000; i++) {
    scores.push(0);
    r.add(0);
  }
  for (let k = 0; k < 5000; k++) {
    const i = Math.floor(Math.random() * scores.length);
    const to = scores[i] + Math.floor(Math.random() * 1500);
    r.move(scores[i], to);
    scores[i] = to;
  }
  for (let k = 0; k < 200; k++) {
    const s = scores[Math.floor(Math.random() * scores.length)];
    assert.equal(r.rankOf(s), 1 + scores.filter((x) => x > s).length);
  }
});
