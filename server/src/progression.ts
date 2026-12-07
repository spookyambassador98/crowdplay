import type { Account } from './db.js';

export interface Achievement {
  id: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_answer', title: 'In the game', desc: 'Answer your first live question' },
  { id: 'streak_3', title: 'Heating up', desc: '3 correct answers in a row' },
  { id: 'streak_5', title: 'On fire', desc: '5 correct answers in a row' },
  { id: 'lightning', title: 'Lightning', desc: 'Correct answer in under 1 second' },
  { id: 'podium', title: 'Podium', desc: 'Be top 3 on a live leaderboard' },
  { id: 'buzz_first', title: 'Fastest finger', desc: 'Win a “press first” round' },
  { id: 'survivor_5', title: 'Hard to kill', desc: 'Survive 5 stages of Last One Standing' },
  { id: 'last_standing', title: 'Last one standing', desc: 'Win a Last One Standing show' },
  { id: 'crowd_win', title: 'Hive mind', desc: 'Steer the crowd past the host to the finish' },
  { id: 'iron_grip', title: 'Iron grip', desc: 'Be the last finger on the million-dollar button' },
  { id: 'day_3', title: 'Regular', desc: 'Play 3 days in a row' },
  { id: 'collector', title: 'Collector', desc: 'Redeem your first reward' },
  { id: 'supporter', title: 'Supporter', desc: 'Complete a test-mode checkout' },
];

const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

/** Grants an achievement once. Returns it if it is new. */
export function grant(account: Account, id: string): Achievement | null {
  if (account.achievements.includes(id)) return null;
  const a = byId.get(id);
  if (!a) return null;
  account.achievements.push(id);
  return a;
}

/** XP needed to reach level n is 500 * n * (n - 1) / 2, so each level costs 500 more than the last. */
export function levelFor(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let floor = 0;
  while (xp >= floor + level * 500) {
    floor += level * 500;
    level++;
  }
  return { level, into: xp - floor, need: level * 500 };
}

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Updates the daily streak on first play of a UTC day. Returns achievements unlocked. */
export function markPlayedToday(account: Account, now = Date.now()): Achievement[] {
  const today = dayKey(now);
  if (account.lastDay === today) return [];
  const yesterday = dayKey(now - 86_400_000);
  account.dayStreak = account.lastDay === yesterday ? account.dayStreak + 1 : 1;
  account.bestDayStreak = Math.max(account.bestDayStreak, account.dayStreak);
  account.lastDay = today;
  const out: Achievement[] = [];
  if (account.dayStreak >= 3) {
    const a = grant(account, 'day_3');
    if (a) out.push(a);
  }
  return out;
}

/** Speed-weighted quiz score: 500 for a correct answer plus up to 500 for speed, times a streak bonus. */
export function quizPoints(elapsedMs: number, windowMs: number, streak: number): number {
  const speed = Math.max(0, 1 - elapsedMs / windowMs);
  const base = 500 + Math.round(500 * speed);
  const mult = 1 + 0.1 * Math.min(Math.max(streak - 1, 0), 5);
  return Math.round(base * mult);
}

/** “Press first” score: reaction under 150 ms earns the max, falling to 100 at 2 s. */
export function buzzPoints(reactionMs: number): number {
  const t = Math.min(Math.max(reactionMs - 150, 0) / 1850, 1);
  return Math.round(1000 - 900 * t);
}
