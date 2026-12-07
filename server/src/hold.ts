/**
 * "Million-dollar button": press and hold. Let go and you are out; the last
 * finger on the button wins. Every few seconds the host throws a distraction:
 * a bait button, a fake "time's up", an earthquake, a fake countdown. Some
 * people always fall for it.
 *
 * The server stamps every release. A dropped connection counts as letting go.
 * Simulated holders, labelled "(sim)", draw a release time up front, and each
 * distraction shakes a share of them loose, so the counter drops in jolts.
 */

export const HD_READY_MS = 6_000;
export const HD_MAX_MS = 120_000;
export const HD_END_MS = 9_000;
export const DISTRACTIONS = ['bait', 'fake_end', 'quake', 'countdown'] as const;
export type Distraction = (typeof DISTRACTIONS)[number];

/** Share of still-holding sims that fall for each distraction. */
const FALL_FOR: Record<Distraction, number> = { bait: 0.18, fake_end: 0.25, quake: 0.1, countdown: 0.15 };

/** A sim's natural release time, ms after GO: long-tailed, median ~21 s. */
export function simHoldMs(rand: () => number = Math.random): number {
  return Math.round(-Math.log(1 - rand() * 0.999) * 30_000);
}

export interface HoldHooks {
  broadcast(msg: object): void;
  sendTo(id: string, msg: object): void;
  later(fn: () => void, ms: number): void;
  onEnd(summary: HoldSummary): void;
}

export interface HoldSummary {
  game: number;
  winners: { id: string; n: string; sim: boolean }[];
  /** Real players who held at GO: ms held. */
  held: Map<string, number>;
}

export class HoldOut {
  phase: 'ready' | 'live' | 'end' = 'ready';
  private pressed = new Set<string>(); // real players pressing before GO
  private holding = new Set<string>(); // real players still in after GO
  private held = new Map<string, number>();
  private simRelease: Float64Array;
  private goAt = 0;
  private outCount = 0;
  private entrants = 0;
  private lastOut: { id: string; n: string; sim: boolean } | null = null;
  winners: { id: string; n: string; sim: boolean }[] = [];
  private names = new Map<string, string>();

  constructor(
    readonly game: number,
    sims: number,
    private hooks: HoldHooks,
    private autoHost: boolean,
    private rand: () => number = Math.random,
  ) {
    this.simRelease = new Float64Array(sims);
  }

  start(): void {
    this.hooks.broadcast({ t: 'hd_start', g: this.game, readyIn: HD_READY_MS, sims: this.simRelease.length });
    this.hooks.later(() => this.go(), HD_READY_MS);
  }

  /** Real player presses (down) or lets go (up). */
  press(id: string, name: string, down: boolean): void {
    this.names.set(id, name);
    if (this.phase === 'ready') {
      if (down) this.pressed.add(id);
      else this.pressed.delete(id);
      return;
    }
    if (this.phase === 'live' && !down && this.holding.has(id)) this.release(id, false);
  }

  private go(): void {
    this.phase = 'live';
    this.goAt = Date.now();
    for (let i = 0; i < this.simRelease.length; i++) this.simRelease[i] = simHoldMs(this.rand);
    this.holding = new Set(this.pressed);
    this.entrants = this.holding.size + this.simRelease.length;
    for (const id of this.holding) this.hooks.sendTo(id, { t: 'hd_you', g: this.game, in: true });
    this.hooks.broadcast({ t: 'hd_go', g: this.game, entrants: this.entrants, ts: this.goAt });
    if (this.autoHost) this.scheduleDistraction();
    this.tickCheck();
  }

  private scheduleDistraction(): void {
    this.hooks.later(() => {
      if (this.phase !== 'live') return;
      this.distract(DISTRACTIONS[Math.floor(this.rand() * DISTRACTIONS.length)]);
      this.scheduleDistraction();
    }, this.distractionGap());
  }

  /** Distractions come faster as the show goes on: every 6-11 s at first, every 3-5 s after a minute. */
  private distractionGap(): number {
    const t = Date.now() - this.goAt;
    return t > 60_000 ? 3_000 + this.rand() * 2_000 : 6_000 + this.rand() * 5_000;
  }

  /** Host-triggered distraction. Sims fall for it over the next second; tired fingers fall more often. */
  distract(kind: Distraction): boolean {
    if (this.phase !== 'live' || !DISTRACTIONS.includes(kind)) return false;
    const t = Date.now() - this.goAt;
    const p = Math.min(0.6, FALL_FOR[kind] * (1 + t / 40_000));
    for (let i = 0; i < this.simRelease.length; i++) {
      if (this.simRelease[i] > t && this.rand() < p) this.simRelease[i] = t + 250 + this.rand() * 900;
    }
    this.hooks.broadcast({ t: 'hd_distract', g: this.game, kind, ts: Date.now() });
    return true;
  }

  private simsHolding(t: number): number {
    let n = 0;
    for (let i = 0; i < this.simRelease.length; i++) if (this.simRelease[i] > t) n++;
    return n;
  }

  /** Live count of fingers still on the button. */
  holdingCount(now = Date.now()): number {
    if (this.phase === 'ready') return this.pressed.size + this.simRelease.length;
    if (this.phase === 'end') return this.winners.length;
    return this.holding.size + this.simsHolding(now - this.goAt);
  }

  private release(id: string, sim: boolean): void {
    const ms = Date.now() - this.goAt;
    this.holding.delete(id);
    this.outCount++;
    this.held.set(id, ms);
    this.lastOut = { id, n: this.names.get(id) ?? '?', sim };
    const left = this.holdingCount();
    this.hooks.sendTo(id, { t: 'hd_you', g: this.game, in: false, ms, place: left + 1, of: this.entrants });
    this.checkEnd();
  }

  private tickCheck(): void {
    if (this.phase !== 'live') return;
    this.checkEnd();
    if (this.phase === 'live') this.hooks.later(() => this.tickCheck(), 250);
  }

  private checkEnd(): void {
    if (this.phase !== 'live') return;
    const t = Date.now() - this.goAt;
    const left = this.holdingCount();
    if (left > 1 && t < HD_MAX_MS) return;
    if (left >= 1) {
      // One left, or time ran out: everyone still holding wins (and shares the prize).
      this.winners = [...this.holding].map((id) => ({ id, n: this.names.get(id) ?? '?', sim: false }));
      for (let i = 0; i < this.simRelease.length; i++) {
        if (this.simRelease[i] > t) this.winners.push({ id: `hsim-${i}`, n: `holder_${1000 + i} (sim)`, sim: true });
      }
    } else {
      // The last fingers left between two checks: the last one out wins.
      const sim = this.lastSimOut(t);
      const realMs = this.lastOut ? (this.held.get(this.lastOut.id) ?? -1) : -1;
      const w = sim && sim.ms >= realMs ? sim.w : this.lastOut;
      this.winners = w ? [w] : [];
    }
    this.end(t);
  }

  private lastSimOut(t: number): { ms: number; w: { id: string; n: string; sim: boolean } } | null {
    let bi = -1;
    for (let i = 0; i < this.simRelease.length; i++) if (this.simRelease[i] <= t && (bi < 0 || this.simRelease[i] > this.simRelease[bi])) bi = i;
    return bi < 0 ? null : { ms: this.simRelease[bi], w: { id: `hsim-${bi}`, n: `holder_${1000 + bi} (sim)`, sim: true } };
  }

  private end(t: number): void {
    this.phase = 'end';
    for (const id of this.holding) this.held.set(id, t);
    this.hooks.broadcast({ t: 'hd_end', g: this.game, winners: this.winners.slice(0, 5), shared: this.winners.length, ms: t, entrants: this.entrants });
    this.hooks.later(() => this.hooks.onEnd({ game: this.game, winners: this.winners, held: this.held }), HD_END_MS);
  }

  /** A real player's socket went away: that is letting go. */
  dropped(id: string): void {
    if (this.phase === 'ready') this.pressed.delete(id);
    else if (this.phase === 'live' && this.holding.has(id)) this.release(id, false);
  }

  snapshot(youId?: string) {
    return {
      g: this.game,
      phase: this.phase,
      entrants: this.entrants,
      holding: this.holdingCount(),
      elapsed: this.phase === 'live' ? Date.now() - this.goAt : 0,
      winners: this.winners.slice(0, 5),
      you: youId && this.holding.has(youId) ? 'in' : 'out',
    };
  }
}
