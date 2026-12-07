import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buzzPoints, levelFor, markPlayedToday, quizPoints } from '../src/progression.ts';
import type { Account } from '../src/db.ts';

const acct = (): Account => ({
  id: 'a', name: 'a', coins: 0, xp: 0, dayStreak: 0, bestDayStreak: 0, lastDay: null, correct: 0, answered: 0,
  bestAnswerStreak: 0, achievements: [], inventory: [], equipped: null, createdAt: 0,
});

test('quiz points reward speed and streaks', () => {
  assert.equal(quizPoints(0, 10_000, 1), 1000);
  assert.equal(quizPoints(10_000, 10_000, 1), 500);
  assert.ok(quizPoints(2000, 10_000, 4) > quizPoints(2000, 10_000, 1));
  assert.equal(quizPoints(0, 10_000, 99), 1500); // multiplier caps at 1.5x
});

test('buzz points fall with reaction time', () => {
  assert.equal(buzzPoints(100), 1000);
  assert.equal(buzzPoints(2000), 100);
  assert.ok(buzzPoints(400) > buzzPoints(900));
});

test('levels cost 500 more each', () => {
  assert.deepEqual(levelFor(0), { level: 1, into: 0, need: 500 });
  assert.deepEqual(levelFor(500), { level: 2, into: 0, need: 1000 });
  assert.equal(levelFor(1499).level, 2);
  assert.equal(levelFor(1500).level, 3);
});

test('daily streak counts consecutive UTC days and unlocks day_3', () => {
  const a = acct();
  const d = Date.UTC(2026, 11, 1, 12);
  markPlayedToday(a, d);
  markPlayedToday(a, d + 3600_000); // same day: no change
  assert.equal(a.dayStreak, 1);
  markPlayedToday(a, d + 86_400_000);
  const unlocked = markPlayedToday(a, d + 2 * 86_400_000);
  assert.equal(a.dayStreak, 3);
  assert.equal(unlocked[0]?.id, 'day_3');
  markPlayedToday(a, d + 5 * 86_400_000); // gap resets
  assert.equal(a.dayStreak, 1);
  assert.equal(a.bestDayStreak, 3);
});
