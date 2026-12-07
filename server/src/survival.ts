/**
 * "Last One Standing": an elimination show. Every stage is a reflex challenge
 * for everyone still alive; anyone who jumps the gun, taps the wrong target or
 * misses the window is out, and of those who pass only the fastest half go on.
 * Stages repeat until one entrant is left.
 *
 * Timing is server-authoritative: the client only reports what it tapped, the
 * server stamps when. Simulated entrants are labelled "(sim)" everywhere and
 * draw their reaction times at GO, so the live "tapped" counter is honest
 * about what a crowd of that size would look like second by second.
 */

export type StageKind = 'reaction' | 'match';

export interface Entrant {
  id: string;
  name: string;
  sim: boolean;
  /** 0..1, higher is faster and more accurate. Sims only. */
  skill: number;
}

export type Outcome = { ok: true; ms: number } | { ok: false; reason: 'false_start' | 'wrong' | 'missed' };

export interface StageResult {
  survivors: string[];
  /** Eliminated ids in finishing order: slow passers first, then failures. */
  eliminated: string[];
  /** Slowest surviving time, ms. null when nobody passed. */
  cutMs: number | null;
  /** Nobody passed: the stage is replayed with everyone still in. */
  replay: boolean;
}

/**
 * Who goes through. At most half of the field (rounded up) survives a stage;
 * failures are always out. When nobody passes, everyone stays and the stage
 * is replayed, so a show can never end with zero players.
 */
export function judgeStage(alive: string[], outcomes: Map<string, Outcome>): StageResult {
  const passed: [string, number][] = [];
  const failed: string[] = [];
  for (const id of alive) {
    const o = outcomes.get(id) ?? { ok: false, reason: 'missed' as const };
    if (o.ok) passed.push([id, o.ms]);
    else failed.push(id);
  }
  if (passed.length === 0) return { survivors: [...alive], eliminated: [], cutMs: null, replay: true };
  passed.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const keep = Math.min(passed.length, Math.ceil(alive.length / 2));
  return {
    survivors: passed.slice(0, keep).map(([id]) => id),
    eliminated: [...passed.slice(keep).map(([id]) => id), ...failed],
    cutMs: passed[keep - 1][1],
    replay: false,
  };
}

export const SHAPES = ['circle', 'square', 'triangle', 'diamond'] as const;
export const COLORS = ['volt', 'sky', 'hot', 'sun'] as const;
export interface Glyph {
  shape: (typeof SHAPES)[number];
  color: (typeof COLORS)[number];
}

/**
 * A "match" challenge: four glyphs, exactly one equal to the target. The
 * decoys share either the shape or the colour with it, so a glance at one
 * attribute is not enough.
 */
export function makeMatch(rand: () => number = Math.random): { target: Glyph; options: Glyph[]; answer: number } {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  const target: Glyph = { shape: pick(SHAPES), color: pick(COLORS) };
  const otherShapes = SHAPES.filter((s) => s !== target.shape);
  const otherColors = COLORS.filter((c) => c !== target.color);
  const decoys: Glyph[] = [
    { shape: target.shape, color: pick(otherColors) },
    { shape: pick(otherShapes), color: target.color },
    { shape: pick(otherShapes), color: pick(otherColors) },
  ];
  const options = [target, ...decoys];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { target, options, answer: options.indexOf(target) };
}

/** A simulated entrant's outcome, drawn once at GO. */
export function simOutcome(kind: StageKind, skill: number, windowMs: number, rand: () => number = Math.random): Outcome {
  const failP = kind === 'reaction' ? 0.05 - skill * 0.03 : 0.08 - skill * 0.05;
  const r = rand();
  if (r < failP * 0.5) return { ok: false, reason: kind === 'reaction' ? 'false_start' : 'wrong' };
  if (r < failP) return { ok: false, reason: 'missed' };
  // Tuned to people on phones over a network (reaction ~300 ms plus 50-150 ms
  // of round trip), so a quick human survives the first cuts and the field
  // gets genuinely hard after that.
  const base = kind === 'reaction' ? 290 : 620;
  const spread = kind === 'reaction' ? 300 : 600;
  // Log-normal-ish: most cluster near the base, a long slow tail.
  const ms = Math.round(base + (1 - skill) * spread * 0.6 + -Math.log(1 - rand() * 0.98) * spread * 0.35);
  return ms > windowMs ? { ok: false, reason: 'missed' } : { ok: true, ms };
}

export const SV_ARM_MIN_MS = 1_500;
export const SV_ARM_JITTER_MS = 2_000;
export const SV_WINDOW_MS = 2_000;
export const SV_RESULT_MS = 3_800;
export const SV_INTRO_MS = 4_000;
export const SV_END_MS = 9_000;

export interface SurvivalHooks {
  broadcast(msg: object): void;
  /** Send to every socket of a real entrant. */
  sendTo(id: string, msg: object): void;
  later(fn: () => void, ms: number): void;
  onEnd(summary: SurvivalSummary): void;
}

export interface SurvivalSummary {
  game: number;
  entrants: number;
  stages: number;
  winner: Entrant;
  /** Real entrants only: stages survived. */
  depth: Map<string, number>;
}

interface Stage {
  n: number;
  kind: StageKind;
  armedAt: number;
  goAt: number | null;
  closesAt: number | null;
  match: ReturnType<typeof makeMatch> | null;
  outcomes: Map<string, Outcome>;
  /** Sim reaction times for the live counter, sorted ascending. */
  simTimes: number[];
  realTapped: number;
}

export class Survival {
  readonly entrants = new Map<string, Entrant>();
  private alive: string[];
  private aliveSet: Set<string>;
  private stage: Stage | null = null;
  private stageNo = 0;
  private depth = new Map<string, number>();
  phase: 'intro' | 'armed' | 'go' | 'result' | 'end' = 'intro';
  winner: Entrant | null = null;

  constructor(
    readonly game: number,
    entrants: Entrant[],
    private hooks: SurvivalHooks,
    private rand: () => number = Math.random,
  ) {
    for (const e of entrants) this.entrants.set(e.id, e);
    this.alive = entrants.map((e) => e.id);
    this.aliveSet = new Set(this.alive);
    for (const e of entrants) if (!e.sim) this.depth.set(e.id, 0);
  }

  start(): void {
    this.hooks.broadcast({ t: 'sv_start', g: this.game, entrants: this.entrants.size, startsIn: SV_INTRO_MS, ts: Date.now() });
    // Tell each real entrant they are in; everyone else watches.
    for (const e of this.entrants.values()) if (!e.sim) this.hooks.sendTo(e.id, { t: 'sv_you', g: this.game, s: 0, alive: true, ms: null });
    this.hooks.later(() => this.nextStage(), SV_INTRO_MS);
  }

  get aliveCount(): number {
    return this.alive.length;
  }

  isAlive(id: string): boolean {
    return this.aliveSet.has(id);
  }

  /** Live tap count for the leaderboard frame: real taps plus sims whose drawn time has elapsed. */
  tapped(now = Date.now()): number {
    const s = this.stage;
    if (!s || s.goAt === null) return 0;
    const t = now - s.goAt;
    let lo = 0;
    let hi = s.simTimes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s.simTimes[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return s.realTapped + lo;
  }

  private nextStage(): void {
    this.stageNo++;
    // Alternate challenges; the final duel is always a pure reaction test.
    const kind: StageKind = this.alive.length <= 2 || this.stageNo % 2 === 1 ? 'reaction' : 'match';
    const now = Date.now();
    const delay = SV_ARM_MIN_MS + Math.floor(this.rand() * SV_ARM_JITTER_MS);
    const st: Stage = {
      n: this.stageNo,
      kind,
      armedAt: now,
      goAt: null,
      closesAt: null,
      match: null,
      outcomes: new Map(),
      simTimes: [],
      realTapped: 0,
    };
    this.stage = st;
    this.phase = 'armed';
    this.hooks.broadcast(this.stageFrame());
    this.hooks.later(() => this.go(st), delay);
  }

  private go(st: Stage): void {
    if (this.stage !== st) return;
    st.goAt = Date.now();
    st.closesAt = st.goAt + SV_WINDOW_MS;
    if (st.kind === 'match') st.match = makeMatch(this.rand);
    for (const id of this.alive) {
      const e = this.entrants.get(id)!;
      if (!e.sim || st.outcomes.has(id)) continue;
      const o = simOutcome(st.kind, e.skill, SV_WINDOW_MS, this.rand);
      st.outcomes.set(id, o);
      if (o.ok) st.simTimes.push(o.ms);
    }
    st.simTimes.sort((a, b) => a - b);
    this.phase = 'go';
    this.hooks.broadcast({
      t: 'sv_go',
      g: this.game,
      s: st.n,
      target: st.match?.target ?? null,
      options: st.match?.options ?? null,
      windowMs: SV_WINDOW_MS,
      ts: st.goAt,
    });
    this.hooks.later(() => this.judge(st), SV_WINDOW_MS + 150);
  }

  /** A real entrant's tap. `choice` is the option index for match stages. */
  tap(id: string, stageNo: number, choice: number): void {
    const st = this.stage;
    const now = Date.now();
    const reply = (msg: object) => this.hooks.sendTo(id, { t: 'sv_ack', g: this.game, s: stageNo, ...msg });
    if (!st || st.n !== stageNo || this.phase === 'result' || this.phase === 'end') return reply({ ok: false, reason: 'closed' });
    if (!this.aliveSet.has(id)) return reply({ ok: false, reason: 'out' });
    if (st.outcomes.has(id)) return reply({ ok: false, reason: 'duplicate' });
    if (st.goAt === null) {
      st.outcomes.set(id, { ok: false, reason: 'false_start' });
      return reply({ ok: false, reason: 'false_start' });
    }
    const ms = now - st.goAt;
    if (now > st.closesAt! + 150) {
      st.outcomes.set(id, { ok: false, reason: 'missed' });
      return reply({ ok: false, reason: 'missed' });
    }
    if (st.kind === 'match' && choice !== st.match!.answer) {
      st.outcomes.set(id, { ok: false, reason: 'wrong' });
      st.realTapped++;
      return reply({ ok: false, reason: 'wrong', answer: st.match!.answer });
    }
    st.outcomes.set(id, { ok: true, ms });
    st.realTapped++;
    reply({ ok: true, ms });
  }

  private judge(st: Stage): void {
    if (this.stage !== st) return;
    this.phase = 'result';
    const before = this.alive.length;
    const res = judgeStage(this.alive, st.outcomes);
    this.alive = res.survivors;
    this.aliveSet = new Set(this.alive);
    if (!res.replay) for (const id of this.alive) if (this.depth.has(id)) this.depth.set(id, this.depth.get(id)! + 1);

    const fastest = res.survivors.slice(0, 5).map((id) => {
      const o = st.outcomes.get(id) as { ms: number };
      return { n: this.entrants.get(id)!.name, ms: o.ms };
    });
    this.hooks.broadcast({
      t: 'sv_result',
      g: this.game,
      s: st.n,
      kind: st.kind,
      before,
      alive: this.alive.length,
      out: res.eliminated.length,
      cutMs: res.cutMs,
      replay: res.replay,
      fastest,
      answer: st.match?.answer ?? null,
    });
    // Personal outcome for real entrants; eliminated ones learn their finishing place.
    res.eliminated.forEach((id, i) => {
      if (this.entrants.get(id)!.sim) return;
      const o = st.outcomes.get(id);
      this.hooks.sendTo(id, {
        t: 'sv_you',
        g: this.game,
        s: st.n,
        alive: false,
        place: this.alive.length + i + 1,
        of: this.entrants.size,
        ms: o?.ok ? o.ms : null,
        reason: o && !o.ok ? o.reason : o?.ok ? 'too_slow' : 'missed',
      });
    });
    for (const id of res.survivors) {
      if (this.entrants.get(id)!.sim) continue;
      const o = st.outcomes.get(id) as { ms: number };
      this.hooks.sendTo(id, { t: 'sv_you', g: this.game, s: st.n, alive: true, ms: o.ms, left: this.alive.length });
    }

    if (this.alive.length === 1) {
      this.hooks.later(() => this.end(), SV_RESULT_MS);
    } else {
      this.hooks.later(() => this.nextStage(), SV_RESULT_MS);
    }
  }

  private end(): void {
    this.phase = 'end';
    this.stage = null;
    this.winner = this.entrants.get(this.alive[0])!;
    this.hooks.broadcast({
      t: 'sv_end',
      g: this.game,
      winner: { id: this.winner.id, n: this.winner.name, sim: this.winner.sim },
      entrants: this.entrants.size,
      stages: this.stageNo,
    });
    this.hooks.later(
      () => this.hooks.onEnd({ game: this.game, entrants: this.entrants.size, stages: this.stageNo, winner: this.winner!, depth: this.depth }),
      SV_END_MS,
    );
  }

  private stageFrame() {
    const st = this.stage!;
    return { t: 'sv_stage', g: this.game, s: st.n, kind: st.kind, alive: this.alive.length, entrants: this.entrants.size, ts: st.armedAt };
  }

  /** State for a socket that connects mid-show. */
  snapshot(youId?: string) {
    const st = this.stage;
    return {
      g: this.game,
      phase: this.phase,
      entrants: this.entrants.size,
      alive: this.alive.length,
      stage: st ? { s: st.n, kind: st.kind } : null,
      winner: this.winner ? { id: this.winner.id, n: this.winner.name, sim: this.winner.sim } : null,
      you: youId ? (this.entrants.has(youId) ? (this.aliveSet.has(youId) ? 'alive' : 'out') : 'spectator') : 'spectator',
    };
  }
}
