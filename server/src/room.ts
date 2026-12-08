import type { WebSocket } from 'ws';
import { RankIndex } from './rank.js';
import { pickQuestion, QUESTIONS, type Question } from './questions.js';
import type { Account, Store } from './db.js';
import { buzzPoints, grant, markPlayedToday, quizPoints, type Achievement } from './progression.js';
import { Survival, type Entrant } from './survival.js';
import { CrowdRun } from './crowd.js';
import { HoldOut, type Distraction } from './hold.js';

export type RoundKind = 'quiz' | 'buzz';

export interface Player {
  id: string;
  name: string;
  score: number;
  streak: number;
  bot: boolean;
  account: Account | null;
  sockets: Set<WebSocket>;
  /** Equipped cosmetic shown next to the name on the leaderboard. */
  badge: string | null;
}

interface Answer {
  choice: number;
  at: number;
  points: number;
  correct: boolean;
}

interface Round {
  id: number;
  kind: RoundKind;
  question: Question | null;
  startedAt: number;
  /** Buzz rounds: when GO is sent. Quiz rounds: same as startedAt. */
  goAt: number;
  endsAt: number;
  answers: Map<string, Answer>;
  counts: number[];
  falseStarts: Set<string>;
  goSent: boolean;
}

export const QUIZ_WINDOW_MS = 10_000;
const BUZZ_WINDOW_MS = 3_000;
const REVEAL_MS = 4_500;
export const ROUNDS_PER_SHOW = 6;
const MAX_BUFFERED = 1 << 20;
/** Text frames, no per-message compression. */
const SEND_OPTS = { binary: false, compress: false } as const;

/** What a room's autopilot runs: every headline mode in turn, or one game only. */
export type ShowMode = 'mix' | 'survival' | 'crowd' | 'hold' | 'quiz';

export interface RoomOptions {
  code: string;
  /** Autopilot programme; default 'mix'. */
  mode?: ShowMode;
  hostKey: string;
  autopilot: boolean;
  bots?: number;
  tickMs?: number;
  /** Upper bound on leaderboard frames per second across all sockets. */
  frameBudget?: number;
  /** Simulated entrants added to each Last One Standing show (on top of real players and bots). */
  survivalSims?: number;
}

export class Room {
  readonly code: string;
  readonly hostKey: string;
  readonly mode: ShowMode;
  autopilot: boolean;
  readonly createdAt = Date.now();
  lastActivity = Date.now();

  private players = new Map<string, Player>();
  private viewers = new Set<WebSocket>();
  private hosts = new Set<WebSocket>();
  private rank = new RankIndex();
  private top: Player[] = [];
  private round: Round | null = null;
  private roundSeq = 0;
  private usedQuestions = new Set<string>();
  private version = 0;
  private lastSentVersion = -1;
  private lastViewerCount = -1;
  private lastAnswerCount = -1;
  private phase: 'idle' | 'question' | 'armed' | 'reveal' | 'survival' | 'crowd' | 'hold' = 'idle';
  private crowd: CrowdRun | null = null;
  private hold: HoldOut | null = null;
  private lastLiveSig = '';
  private survival: Survival | null = null;
  private survivalSeq = 0;
  private survivalThisShow = false;
  private survivalSims: number;
  private lastTapped = -1;
  private timers = new Set<NodeJS.Timeout>();
  private tickTimer: NodeJS.Timeout;
  private tickMs: number;
  private frameBudget: number;
  private lastFlush = 0;
  private autopilotTimer: NodeJS.Timeout | null = null;
  private botCount: number;
  show = 1;
  roundsInShow = 0;

  /** Counters exposed on /api/metrics for the load test report. */
  stats = { answers: 0, broadcasts: 0, framesSent: 0, framesDropped: 0 };

  constructor(
    private store: Store,
    opts: RoomOptions,
  ) {
    this.code = opts.code;
    this.hostKey = opts.hostKey;
    this.mode = opts.mode ?? 'mix';
    this.autopilot = opts.autopilot;
    this.botCount = opts.bots ?? 0;
    this.tickMs = opts.tickMs ?? 100;
    this.frameBudget = opts.frameBudget ?? 50_000;
    this.survivalSims = opts.survivalSims ?? 0;
    this.tickTimer = setInterval(() => this.tick(), 20);
    for (let i = 0; i < this.botCount; i++) this.addBot(i);
    if (this.autopilot) this.scheduleAutopilot(2_000);
  }

  // ---------- membership ----------

  join(ws: WebSocket, account: Account): Player {
    this.lastActivity = Date.now();
    let p = this.players.get(account.id);
    if (!p) {
      p = {
        id: account.id,
        name: account.name,
        score: 0,
        streak: 0,
        bot: false,
        account,
        sockets: new Set(),
        badge: account.equipped,
      };
      this.players.set(p.id, p);
      this.rank.add(0);
    }
    p.name = account.name;
    p.badge = account.equipped;
    p.sockets.add(ws);
    this.viewers.add(ws);
    this.send(ws, this.helloFor(p));
    return p;
  }

  joinHost(ws: WebSocket): void {
    this.hosts.add(ws);
    this.viewers.add(ws);
    this.send(ws, { ...this.snapshot(), t: 'hello', host: true });
  }

  leave(ws: WebSocket, player: Player | null): void {
    this.viewers.delete(ws);
    this.hosts.delete(ws);
    if (player) {
      player.sockets.delete(ws);
      if (player.sockets.size === 0) this.hold?.dropped(player.id);
    }
    // Players stay on the leaderboard for the rest of the show after they disconnect.
  }

  get viewerCount(): number {
    return this.viewers.size - this.hosts.size;
  }

  get playerCount(): number {
    return this.players.size;
  }

  private addBot(i: number): void {
    const names = ['nova', 'pixel', 'blaze', 'echo', 'zest', 'orbit', 'jinx', 'comet', 'rune', 'dash'];
    const id = `bot-${i}`;
    const p: Player = {
      id,
      name: `${names[i % names.length]}_${100 + i} (sim)`,
      score: 0,
      streak: 0,
      bot: true,
      account: null,
      sockets: new Set(),
      badge: null,
    };
    this.players.set(id, p);
    this.rank.add(0);
  }

  // ---------- rounds ----------

  startRound(kind: RoundKind, questionId?: string): { ok: true; id: number } | { ok: false; error: string } {
    if (this.phase !== 'idle' && this.phase !== 'reveal') return { ok: false, error: 'round_in_progress' };
    this.clearTimers();
    this.lastActivity = Date.now();
    const now = Date.now();
    const id = ++this.roundSeq;
    this.roundsInShow++;
    if (kind === 'quiz') {
      const question =
        (questionId && QUESTIONS.find((q) => q.id === questionId)) || pickQuestion(this.usedQuestions);
      this.usedQuestions.add(question.id);
      if (this.usedQuestions.size > 30) this.usedQuestions.clear();
      this.round = {
        id,
        kind,
        question,
        startedAt: now,
        goAt: now,
        endsAt: now + QUIZ_WINDOW_MS,
        answers: new Map(),
        counts: question.choices.map(() => 0),
        falseStarts: new Set(),
        goSent: true,
      };
      this.phase = 'question';
      this.broadcast(this.roundFrame());
      this.later(() => this.reveal(), QUIZ_WINDOW_MS);
    } else {
      const delay = 1_500 + Math.floor(Math.random() * 2_500);
      this.round = {
        id,
        kind,
        question: null,
        startedAt: now,
        goAt: now + delay,
        endsAt: now + delay + BUZZ_WINDOW_MS,
        answers: new Map(),
        counts: [],
        falseStarts: new Set(),
        goSent: false,
      };
      this.phase = 'armed';
      this.broadcast(this.roundFrame());
      this.later(() => {
        if (!this.round || this.round.id !== id) return;
        this.round.goAt = Date.now();
        this.round.endsAt = this.round.goAt + BUZZ_WINDOW_MS;
        this.round.goSent = true;
        this.phase = 'question';
        this.broadcast({ t: 'go', r: id, ts: this.round.goAt });
        this.later(() => this.reveal(), BUZZ_WINDOW_MS);
      }, delay);
    }
    this.scheduleBots();
    return { ok: true, id };
  }

  answer(player: Player, roundId: number, choice: number): void {
    const r = this.round;
    const now = Date.now();
    const ws = [...player.sockets];
    const reply = (msg: object) => ws.forEach((s) => this.send(s, msg));
    if (!r || r.id !== roundId || now > r.endsAt + 250) {
      reply({ t: 'ack', r: roundId, ok: false, reason: 'closed' });
      return;
    }
    if (r.answers.has(player.id) || r.falseStarts.has(player.id)) {
      reply({ t: 'ack', r: roundId, ok: false, reason: 'duplicate' });
      return;
    }
    if (r.kind === 'buzz' && !r.goSent) {
      r.falseStarts.add(player.id);
      player.streak = 0;
      reply({ t: 'ack', r: roundId, ok: false, reason: 'false_start' });
      return;
    }

    let correct: boolean;
    let points: number;
    const elapsed = now - r.goAt;
    if (r.kind === 'quiz') {
      if (!Number.isInteger(choice) || choice < 0 || choice >= r.counts.length) {
        reply({ t: 'ack', r: roundId, ok: false, reason: 'bad_choice' });
        return;
      }
      correct = choice === r.question!.answer;
      r.counts[choice]++;
      player.streak = correct ? player.streak + 1 : 0;
      points = correct ? quizPoints(elapsed, QUIZ_WINDOW_MS, player.streak) : 0;
    } else {
      correct = true;
      points = buzzPoints(elapsed);
    }
    r.answers.set(player.id, { choice, at: now, points, correct });
    this.stats.answers++;

    if (points > 0) this.addScore(player, points);
    const unlocked = player.account ? this.progress(player.account, player, correct, elapsed, points) : [];

    reply({
      t: 'ack',
      r: roundId,
      ok: true,
      correct,
      points,
      score: player.score,
      rank: this.rank.rankOf(player.score),
      streak: player.streak,
      ms: elapsed,
      v: this.version,
      coins: player.account?.coins,
    });
    for (const a of unlocked) reply({ t: 'ach', a });
  }

  private progress(account: Account, player: Player, correct: boolean, elapsed: number, points: number): Achievement[] {
    const out: Achievement[] = [];
    const push = (a: Achievement | null) => a && out.push(a);
    out.push(...markPlayedToday(account));
    account.answered++;
    if (correct) account.correct++;
    account.coins += Math.round(points / 10);
    account.xp += points;
    account.bestAnswerStreak = Math.max(account.bestAnswerStreak, player.streak);
    push(grant(account, 'first_answer'));
    if (player.streak >= 3) push(grant(account, 'streak_3'));
    if (player.streak >= 5) push(grant(account, 'streak_5'));
    if (correct && this.round?.kind === 'quiz' && elapsed < 1000) push(grant(account, 'lightning'));
    this.store.touch(account);
    return out;
  }

  private addScore(player: Player, points: number): void {
    const before = player.score;
    player.score += points;
    this.rank.move(before, player.score);
    this.version++;
    // Keep a sorted top-10. Scores only grow, so a player can only move up.
    const idx = this.top.indexOf(player);
    if (idx === -1) {
      if (this.top.length < 10 || player.score > this.top[this.top.length - 1].score) {
        this.top.push(player);
      } else return;
    }
    this.top.sort((a, b) => b.score - a.score);
    if (this.top.length > 10) this.top.length = 10;
  }

  private reveal(): void {
    const r = this.round;
    if (!r || this.phase === 'reveal') return;
    this.phase = 'reveal';
    // Anyone who skipped a quiz question loses their streak.
    if (r.kind === 'quiz') {
      for (const p of this.players.values()) if (!r.answers.has(p.id)) p.streak = 0;
    }
    const fastest = [...r.answers.entries()]
      .filter(([, a]) => a.correct)
      .sort((a, b) => a[1].at - b[1].at)
      .slice(0, 5)
      .map(([id, a]) => ({ n: this.players.get(id)?.name ?? '?', ms: a.at - r.goAt }));
    this.flushLeaderboard();
    this.broadcast({
      t: 'reveal',
      r: r.id,
      kind: r.kind,
      answer: r.question?.answer ?? null,
      counts: r.counts,
      answered: r.answers.size,
      falseStarts: r.falseStarts.size,
      fastest,
    });
    // Achievements that depend on the final standings.
    this.top.slice(0, 3).forEach((p) => {
      if (!p.account) return;
      const a = grant(p.account, 'podium');
      if (a) {
        this.store.touch(p.account);
        p.sockets.forEach((s) => this.send(s, { t: 'ach', a }));
      }
    });
    if (r.kind === 'buzz') {
      const first = [...r.answers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      const p = first && this.players.get(first[0]);
      if (p?.account) {
        const a = grant(p.account, 'buzz_first');
        if (a) {
          this.store.touch(p.account);
          p.sockets.forEach((s) => this.send(s, { t: 'ach', a }));
        }
      }
    }
    this.later(() => {
      this.phase = 'idle';
      this.round = null;
      this.broadcast({ t: 'idle', show: this.show, roundsInShow: this.roundsInShow });
    }, REVEAL_MS);
  }

  resetShow(): void {
    this.clearTimers();
    this.round = null;
    this.survival = null;
    this.crowd = null;
    this.hold = null;
    this.survivalThisShow = false;
    this.phase = 'idle';
    this.show++;
    this.roundsInShow = 0;
    this.rank.clear();
    for (const p of this.players.values()) {
      p.score = 0;
      p.streak = 0;
      this.rank.add(0);
    }
    this.top = [];
    this.version++;
    this.broadcast({ t: 'show', show: this.show });
    this.flushLeaderboard();
    if (this.autopilot) this.scheduleAutopilot(3_000);
  }

  // ---------- Last One Standing ----------

  startSurvival(sims = 0): { ok: true; game: number; entrants: number } | { ok: false; error: string } {
    if (this.phase !== 'idle') return { ok: false, error: 'round_in_progress' };
    this.clearTimers();
    this.lastActivity = Date.now();
    const entrants: Entrant[] = [];
    for (const p of this.players.values()) {
      if (p.bot) entrants.push({ id: p.id, name: p.name, sim: true, skill: 0.3 + Math.random() * 0.6 });
      else if (p.sockets.size > 0) entrants.push({ id: p.id, name: p.name, sim: false, skill: 0 });
    }
    const names = ['nova', 'pixel', 'blaze', 'echo', 'zest', 'orbit', 'jinx', 'comet', 'rune', 'dash', 'flux', 'volt'];
    const n = Math.max(0, Math.min(100_000, Math.floor(sims)));
    for (let i = 0; i < n; i++) {
      entrants.push({ id: `sim-${i}`, name: `${names[i % names.length]}_${1000 + i} (sim)`, sim: true, skill: Math.random() });
    }
    if (entrants.length < 2) return { ok: false, error: 'need_two_players' };
    const game = ++this.survivalSeq;
    this.phase = 'survival';
    this.survivalThisShow = true;
    this.survival = new Survival(game, entrants, {
      broadcast: (m) => this.broadcast(m),
      sendTo: (id, m) => this.players.get(id)?.sockets.forEach((s) => this.send(s, m)),
      later: (fn, ms) => this.later(fn, ms),
      onEnd: (sum) => {
        if (this.survival?.game !== sum.game) return;
        for (const [id, depth] of sum.depth) {
          const p = this.players.get(id);
          if (!p) continue;
          const won = sum.winner.id === id;
          const points = depth * 100 + (won ? 500 : 0);
          if (points > 0) this.addScore(p, points);
          if (p.account) {
            p.account.coins += depth * 5 + (won ? 50 : 0);
            p.account.xp += points;
            const unlocked = [...markPlayedToday(p.account), grant(p.account, 'first_answer')];
            if (depth >= 5) unlocked.push(grant(p.account, 'survivor_5'));
            if (won) unlocked.push(grant(p.account, 'last_standing'));
            this.store.touch(p.account);
            for (const a of unlocked) if (a) p.sockets.forEach((s) => this.send(s, { t: 'ach', a }));
          }
        }
        this.finishEvent();
      },
    });
    this.survival.start();
    return { ok: true, game, entrants: entrants.length };
  }

  survivalTap(player: Player, stage: number, choice: number): void {
    if (!this.survival) {
      player.sockets.forEach((s) => this.send(s, { t: 'sv_ack', s: stage, ok: false, reason: 'closed' }));
      return;
    }
    this.stats.answers++;
    this.survival.tap(player.id, stage, choice);
  }

  // ---------- Crowd vs Host ----------

  private eventHooks() {
    return {
      broadcast: (m: object) => this.broadcast(m),
      sendTo: (id: string, m: object) => this.players.get(id)?.sockets.forEach((s) => this.send(s, m)),
      later: (fn: () => void, ms: number) => this.later(fn, ms),
    };
  }

  /** Points, coins and XP for a real player at the end of a headline mode. */
  private reward(p: Player, points: number, coins: number, achievement?: string): void {
    if (points > 0) this.addScore(p, points);
    if (!p.account) return;
    p.account.coins += coins;
    p.account.xp += points;
    const unlocked = [...markPlayedToday(p.account), grant(p.account, 'first_answer')];
    if (achievement) unlocked.push(grant(p.account, achievement));
    this.store.touch(p.account);
    for (const a of unlocked) if (a) p.sockets.forEach((s) => this.send(s, { t: 'ach', a }));
  }

  private finishEvent(): void {
    this.survival = null;
    this.crowd = null;
    this.hold = null;
    this.phase = 'idle';
    this.flushLeaderboard();
    this.broadcast({ t: 'idle', show: this.show, roundsInShow: this.roundsInShow });
    if (this.autopilot) this.scheduleAutopilot(2_000);
  }

  startCrowd(sims = 0, autoHost = false): { ok: true; game: number } | { ok: false; error: string } {
    if (this.phase !== 'idle') return { ok: false, error: 'round_in_progress' };
    this.clearTimers();
    this.lastActivity = Date.now();
    const game = ++this.survivalSeq;
    this.phase = 'crowd';
    this.survivalThisShow = true;
    const voters = Math.max(0, Math.min(100_000, Math.floor(sims))) + this.botCount;
    this.crowd = new CrowdRun(
      game,
      voters,
      {
        ...this.eventHooks(),
        onEnd: (sum) => {
          if (this.crowd?.game !== sum.game) return;
          const won = sum.winner === 'crowd';
          for (const [id, n] of sum.agreed) {
            const p = this.players.get(id);
            if (p) this.reward(p, n * 20 + (won ? 300 + sum.coins * 20 : 0), n + (won ? 30 : 0), won ? 'crowd_win' : undefined);
          }
          this.finishEvent();
        },
      },
      autoHost,
    );
    this.crowd.start();
    return { ok: true, game };
  }

  crowdVote(player: Player, dir: number): void {
    if (!this.crowd) return;
    this.stats.answers++;
    this.crowd.vote(player.id, dir);
  }

  crowdTrap(lane: number): boolean {
    return this.crowd?.trap(lane) ?? false;
  }

  // ---------- Million-dollar button ----------

  startHold(sims = 0, autoHost = false): { ok: true; game: number } | { ok: false; error: string } {
    if (this.phase !== 'idle') return { ok: false, error: 'round_in_progress' };
    this.clearTimers();
    this.lastActivity = Date.now();
    const game = ++this.survivalSeq;
    this.phase = 'hold';
    this.survivalThisShow = true;
    const n = Math.max(0, Math.min(100_000, Math.floor(sims))) + this.botCount;
    this.hold = new HoldOut(
      game,
      n,
      {
        ...this.eventHooks(),
        onEnd: (sum) => {
          if (this.hold?.game !== sum.game) return;
          const winnerIds = new Set(sum.winners.map((w) => w.id));
          for (const [id, ms] of sum.held) {
            const p = this.players.get(id);
            const won = winnerIds.has(id);
            if (p) this.reward(p, Math.round(ms / 100) + (won ? 500 : 0), Math.round(ms / 2000) + (won ? 50 : 0), won ? 'iron_grip' : undefined);
          }
          this.finishEvent();
        },
      },
      autoHost,
    );
    this.hold.start();
    return { ok: true, game };
  }

  holdPress(player: Player, down: boolean): void {
    if (!this.hold) return;
    this.stats.answers++;
    this.hold.press(player.id, player.name, down);
  }

  holdDistract(kind: string): boolean {
    return this.hold?.distract(kind as Distraction) ?? false;
  }

  // ---------- autopilot + simulated crowd ----------

  private scheduleAutopilot(delay: number): void {
    if (this.autopilotTimer) clearTimeout(this.autopilotTimer);
    this.autopilotTimer = setTimeout(() => this.autopilotStep(), delay);
  }

  private autopilotStep(): void {
    if (!this.autopilot) return;
    if (this.phase !== 'idle') return this.scheduleAutopilot(1_000);
    const single = this.mode === 'survival' || this.mode === 'crowd' || this.mode === 'hold';
    // A one-game room runs its headline mode back to back: a short break, then the next show.
    if (single && this.survivalThisShow) {
      this.resetShow();
      return;
    }
    if (this.mode !== 'quiz' && !this.survivalThisShow && this.roundsInShow === 0) {
      // A mixed show opens with a headline mode, rotating, then regular rounds.
      const pick = single ? this.mode : (['hold', 'survival', 'crowd'] as const)[this.show % 3];
      const out =
        pick === 'survival' ? this.startSurvival(this.survivalSims) : pick === 'crowd' ? this.startCrowd(this.survivalSims, true) : this.startHold(this.survivalSims, true);
      if (out.ok) return this.scheduleAutopilot(5_000);
      this.survivalThisShow = true;
      if (single) return this.scheduleAutopilot(5_000);
    }
    if (this.roundsInShow >= ROUNDS_PER_SHOW) {
      this.resetShow();
      return;
    }
    const kind: RoundKind = this.roundsInShow % 3 === 2 ? 'buzz' : 'quiz';
    this.startRound(kind);
    const roundLen = kind === 'quiz' ? QUIZ_WINDOW_MS : 4_000 + BUZZ_WINDOW_MS;
    this.scheduleAutopilot(roundLen + REVEAL_MS + 3_000);
  }

  setAutopilot(on: boolean): void {
    this.autopilot = on;
    if (on) this.scheduleAutopilot(1_000);
    else if (this.autopilotTimer) clearTimeout(this.autopilotTimer);
  }

  private scheduleBots(): void {
    const r = this.round;
    if (!r || !this.botCount) return;
    for (const p of this.players.values()) {
      if (!p.bot || Math.random() < 0.15) continue;
      const skill = 0.45 + ((p.id.charCodeAt(p.id.length - 1) % 5) / 10);
      if (r.kind === 'quiz') {
        const delay = 900 + Math.random() * (QUIZ_WINDOW_MS - 1_500);
        const choice = Math.random() < skill ? r.question!.answer : Math.floor(Math.random() * r.counts.length);
        this.later(() => this.answer(p, r.id, choice), delay);
      } else {
        const reaction = 260 + Math.random() * 900;
        this.later(() => this.answer(p, r.id, 0), r.goAt - Date.now() + reaction);
      }
    }
  }

  // ---------- frames ----------

  private roundFrame() {
    const r = this.round!;
    return {
      t: 'round',
      r: r.id,
      kind: r.kind,
      q: r.question?.q ?? null,
      choices: r.question?.choices ?? null,
      startedAt: r.startedAt,
      endsAt: r.kind === 'quiz' ? r.endsAt : null,
      windowMs: r.kind === 'quiz' ? QUIZ_WINDOW_MS : BUZZ_WINDOW_MS,
      ts: Date.now(),
    };
  }

  private helloFor(p: Player) {
    return {
      ...this.snapshot(),
      t: 'hello',
      sv: this.survival?.snapshot(p.id) ?? null,
      hd: this.hold?.snapshot(p.id) ?? null,
      you: { id: p.id, name: p.name, score: p.score, rank: this.rank.rankOf(p.score), streak: p.streak },
    };
  }

  snapshot() {
    const r = this.round;
    return {
      room: this.code,
      show: this.show,
      roundsInShow: this.roundsInShow,
      phase: this.phase,
      serverNow: Date.now(),
      round: r && (this.phase === 'question' || this.phase === 'armed') ? this.roundFrame() : null,
      lb: this.leaderboardFrame(),
      autopilot: this.autopilot,
      bots: this.botCount,
      roundsPerShow: ROUNDS_PER_SHOW,
      sv: this.survival?.snapshot() ?? null,
      cr: this.crowd?.snapshot() ?? null,
      hd: this.hold?.snapshot() ?? null,
    };
  }

  private leaderboardFrame() {
    return {
      t: 'lb',
      v: this.version,
      top: this.top.map((p) => ({ id: p.id, n: p.name, s: p.score, b: p.badge })),
      players: this.players.size,
      viewers: this.viewerCount,
      answers: this.round?.answers.size ?? 0,
      sv: this.survival ? { alive: this.survival.aliveCount, tapped: this.survival.tapped() } : null,
      cr: this.crowd ? { tally: this.crowd.tally() } : null,
      hd: this.hold ? { holding: this.hold.holdingCount() } : null,
      ts: Date.now(),
    };
  }

  /**
   * Leaderboard cadence: every tickMs for small rooms, stretched for big ones so
   * total fan-out stays under frameBudget frames per second (10k viewers at a
   * 50k budget = one frame every 200 ms). Bounded work per second is what keeps
   * the server responsive in a burst.
   */
  get leaderboardIntervalMs(): number {
    return Math.max(this.tickMs, Math.ceil((this.viewers.size / this.frameBudget) * 1000));
  }

  private tick(): void {
    if (Date.now() - this.lastFlush < this.leaderboardIntervalMs) return;
    const viewers = this.viewerCount;
    const answers = this.round?.answers.size ?? 0;
    const tapped = this.survival?.tapped() ?? -1;
    const sig = this.liveSig();
    if (
      this.version === this.lastSentVersion &&
      viewers === this.lastViewerCount &&
      answers === this.lastAnswerCount &&
      tapped === this.lastTapped &&
      sig === this.lastLiveSig
    )
      return;
    this.flushLeaderboard();
  }

  /** Changes in the crowd tally or the holder count also warrant a frame. */
  private liveSig(): string {
    if (this.crowd) return this.crowd.tally().join(',');
    if (this.hold) return String(this.hold.holdingCount());
    return '';
  }

  private flushLeaderboard(): void {
    this.lastFlush = Date.now();
    this.lastSentVersion = this.version;
    this.lastViewerCount = this.viewerCount;
    this.lastAnswerCount = this.round?.answers.size ?? 0;
    this.lastTapped = this.survival?.tapped() ?? -1;
    this.lastLiveSig = this.liveSig();
    this.broadcast(this.leaderboardFrame());
    if (this.hosts.size && this.round) {
      const frame = Buffer.from(JSON.stringify({
        t: 'hoststats',
        r: this.round.id,
        counts: this.round.counts,
        answered: this.round.answers.size,
        falseStarts: this.round.falseStarts.size,
      }));
      for (const h of this.hosts) this.sendRaw(h, frame);
    }
  }

  /**
   * Serializes and UTF-8 encodes once, then fans out the same buffer to every
   * socket. Sending a string would re-encode it once per socket.
   */
  broadcast(msg: object): void {
    const data = Buffer.from(JSON.stringify(msg));
    this.stats.broadcasts++;
    for (const ws of this.viewers) this.sendRaw(ws, data);
  }

  private sendRaw(ws: WebSocket, data: string | Buffer): void {
    if (ws.readyState !== 1) return;
    // Slow consumers skip frames instead of growing server memory. Leaderboard
    // frames are full snapshots, so the next one fixes a skipped one.
    if (ws.bufferedAmount > MAX_BUFFERED) {
      this.stats.framesDropped++;
      return;
    }
    ws.send(data, SEND_OPTS);
    this.stats.framesSent++;
  }

  send(ws: WebSocket, msg: object): void {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  private later(fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, Math.max(0, ms));
    this.timers.add(t);
  }

  private clearTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  info() {
    return {
      code: this.code,
      mode: this.mode,
      viewers: this.viewerCount,
      players: this.players.size,
      phase: this.phase,
      show: this.show,
      roundsInShow: this.roundsInShow,
      autopilot: this.autopilot,
      bots: this.botCount,
      leaderboardIntervalMs: this.leaderboardIntervalMs,
    };
  }

  dispose(): void {
    this.clearTimers();
    clearInterval(this.tickTimer);
    if (this.autopilotTimer) clearTimeout(this.autopilotTimer);
    for (const ws of this.viewers) ws.close(1001, 'room closed');
  }
}
