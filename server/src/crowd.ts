/**
 * "Crowd vs Host": every viewer steers the same runner down a five-lane
 * course by voting left / stay / right each beat. The plurality move wins.
 * The host (or the autopilot host) drops walls in front of the runner, aimed
 * where the crowd is leaning. Reach the finish with a life left and the crowd
 * wins; lose three lives and the host does.
 *
 * Votes are tallied on the server. Simulated voters, labelled "(sim)", lean
 * towards the safe move but not unanimously, so a real crowd can outvote them.
 */

export const LANES = 5;
export const STEPS = 24;
export const VOTE_MS = 1_700;
export const MOVE_MS = 700;
export const LIVES = 3;
export const CR_INTRO_MS = 4_000;
export const CR_END_MS = 8_000;
const VISIBLE = 4;

export type Cell = 0 | 1 | 2; // empty, wall, coin
export type Dir = -1 | 0 | 1;

/**
 * Course rows 1..STEPS (row 0 is the start). Every row keeps a free lane next
 * to the previous row's, so the course is always winnable from the start.
 */
export function makeCourse(rand: () => number = Math.random): { rows: Cell[][]; safe: number[] } {
  const rows: Cell[][] = [[0, 0, 0, 0, 0]];
  const safeLanes = [2];
  let safe = 2;
  for (let r = 1; r <= STEPS; r++) {
    safe = Math.max(0, Math.min(LANES - 1, safe + Math.floor(rand() * 3) - 1));
    const row: Cell[] = [0, 0, 0, 0, 0];
    const walls = r < 3 ? 1 : 1 + Math.floor(rand() * 3); // 1..3 walls, never the safe lane
    for (let k = 0; k < walls; k++) {
      const lane = Math.floor(rand() * LANES);
      if (lane !== safe) row[lane] = 1;
    }
    if (rand() < 0.6) {
      const lane = Math.floor(rand() * LANES);
      if (row[lane] === 0) row[lane] = 2;
    }
    rows.push(row);
    safeLanes.push(safe);
  }
  return { rows, safe: safeLanes };
}

/** Plurality of a [left, stay, right] tally; ties go to staying, then to the first. */
export function pluralityMove(tally: [number, number, number]): Dir {
  const [l, s, r] = tally;
  if (s >= l && s >= r) return 0;
  return l >= r ? -1 : 1;
}

/** The move a sensible voter makes from `lane` given the next row. */
export function bestMove(lane: number, next: Cell[]): Dir {
  const score = (d: Dir) => {
    const to = lane + d;
    if (to < 0 || to >= LANES) return -10;
    return next[to] === 1 ? -5 : next[to] === 2 ? 2 : d === 0 ? 1 : 0;
  };
  const dirs: Dir[] = [0, -1, 1];
  return dirs.reduce((a, b) => (score(b) > score(a) ? b : a), 0 as Dir);
}

export interface CrowdHooks {
  broadcast(msg: object): void;
  sendTo(id: string, msg: object): void;
  later(fn: () => void, ms: number): void;
  onEnd(summary: CrowdSummary): void;
}

export interface CrowdSummary {
  game: number;
  winner: 'crowd' | 'host';
  coins: number;
  /** Real voters: how many of their votes matched the move the crowd made. */
  agreed: Map<string, number>;
}

export class CrowdRun {
  readonly course: Cell[][];
  private safe: number[];
  lane = 2;
  step = 0;
  lives = LIVES;
  coins = 0;
  phase: 'intro' | 'vote' | 'move' | 'end' = 'intro';
  winner: 'crowd' | 'host' | null = null;
  private votes = new Map<string, Dir>();
  private realTally: [number, number, number] = [0, 0, 0];
  private simTally: [number, number, number] = [0, 0, 0];
  private voteOpenedAt = 0;
  private agreed = new Map<string, number>();
  /** Walls the host dropped, as "row:lane", so the client can draw them differently. */
  private hostWalls = new Set<string>();
  hostTraps = 0;

  constructor(
    readonly game: number,
    private sims: number,
    private hooks: CrowdHooks,
    private autoHost: boolean,
    private rand: () => number = Math.random,
  ) {
    const c = makeCourse(rand);
    this.course = c.rows;
    this.safe = c.safe;
  }

  start(): void {
    this.hooks.broadcast({ t: 'cr_start', g: this.game, lanes: LANES, steps: STEPS, lives: LIVES, sims: this.sims, startsIn: CR_INTRO_MS, view: this.view() });
    this.hooks.later(() => this.openVote(), CR_INTRO_MS);
  }

  /** Rows the runner can see: the next VISIBLE rows. */
  private view() {
    const rows = [];
    for (let r = this.step + 1; r <= Math.min(STEPS, this.step + VISIBLE); r++) {
      rows.push({ r, cells: this.course[r], host: [...Array(LANES).keys()].filter((l) => this.hostWalls.has(`${r}:${l}`)) });
    }
    return { step: this.step, lane: this.lane, lives: this.lives, coins: this.coins, rows };
  }

  private openVote(): void {
    this.phase = 'vote';
    this.votes.clear();
    this.realTally = [0, 0, 0];
    this.voteOpenedAt = Date.now();
    // Sim voters: 55% pick the sensible move, the rest scatter.
    const best = bestMove(this.lane, this.course[this.step + 1]);
    this.simTally = [0, 0, 0];
    for (let i = 0; i < this.sims; i++) {
      const d: Dir = this.rand() < 0.55 ? best : ((Math.floor(this.rand() * 3) - 1) as Dir);
      this.simTally[d + 1]++;
    }
    this.hooks.broadcast({ t: 'cr_vote', g: this.game, endsIn: VOTE_MS, windowMs: VOTE_MS, view: this.view() });
    // The autopilot host strikes mid-vote, where the crowd is leaning.
    if (this.autoHost && this.step >= 1 && this.rand() < 0.45) this.hooks.later(() => this.autoTrap(), VOTE_MS * 0.45);
    this.hooks.later(() => this.resolve(), VOTE_MS);
  }

  /** Live tally: real votes plus sims, whose votes arrive over the first 70% of the window. */
  tally(now = Date.now()): [number, number, number] {
    if (this.phase !== 'vote') return [...this.realTally] as [number, number, number];
    const k = Math.min(1, (now - this.voteOpenedAt) / (VOTE_MS * 0.7));
    return [0, 1, 2].map((i) => this.realTally[i] + Math.round(this.simTally[i] * k)) as [number, number, number];
  }

  vote(id: string, dir: number): void {
    if (this.phase !== 'vote' || ![-1, 0, 1].includes(dir)) return;
    const prev = this.votes.get(id);
    if (prev !== undefined) this.realTally[prev + 1]--;
    this.votes.set(id, dir as Dir);
    this.realTally[dir + 1]++;
  }

  /**
   * Host trap: a wall two rows ahead. Refused on the row's safe lane (the
   * course's guaranteed path) and when it would leave fewer than two open
   * lanes, so the host can make it hard but never unwinnable.
   */
  trap(lane: number, row = this.step + 2): boolean {
    if (this.phase === 'end' || row > STEPS || row <= this.step || lane < 0 || lane >= LANES) return false;
    const cells = this.course[row];
    if (cells[lane] === 1 || lane === this.safe[row]) return false;
    if (cells.filter((c) => c !== 1).length <= 2) return false;
    cells[lane] = 1;
    this.hostWalls.add(`${row}:${lane}`);
    this.hostTraps++;
    this.hooks.broadcast({ t: 'cr_trap', g: this.game, row, lane, view: this.view() });
    return true;
  }

  private autoTrap(): void {
    if (this.phase !== 'vote') return;
    const lean = pluralityMove(this.tally());
    const target = Math.max(0, Math.min(LANES - 1, this.lane + lean));
    this.trap(target, this.step + 2) || this.trap(Math.floor(this.rand() * LANES), this.step + 2);
  }

  private resolve(): void {
    this.phase = 'move';
    const tally = this.tally();
    const dir = pluralityMove(tally);
    for (const [id, d] of this.votes) if (d === dir) this.agreed.set(id, (this.agreed.get(id) ?? 0) + 1);
    this.lane = Math.max(0, Math.min(LANES - 1, this.lane + dir));
    this.step++;
    const cell = this.course[this.step][this.lane];
    const hit = cell === 1;
    if (hit) this.lives--;
    if (cell === 2) {
      this.coins++;
      this.course[this.step][this.lane] = 0;
    }
    this.hooks.broadcast({ t: 'cr_move', g: this.game, dir, tally, hit, coin: cell === 2, view: this.view() });
    if (this.lives <= 0) this.hooks.later(() => this.end('host'), MOVE_MS);
    else if (this.step >= STEPS) this.hooks.later(() => this.end('crowd'), MOVE_MS);
    else this.hooks.later(() => this.openVote(), MOVE_MS);
  }

  private end(winner: 'crowd' | 'host'): void {
    this.phase = 'end';
    this.winner = winner;
    this.hooks.broadcast({ t: 'cr_end', g: this.game, winner, coins: this.coins, steps: this.step, lives: this.lives, traps: this.hostTraps });
    for (const [id, n] of this.agreed) this.hooks.sendTo(id, { t: 'cr_you', g: this.game, agreed: n });
    this.hooks.later(() => this.hooks.onEnd({ game: this.game, winner, coins: this.coins, agreed: this.agreed }), CR_END_MS);
  }

  snapshot() {
    return { g: this.game, phase: this.phase, lanes: LANES, steps: STEPS, lives: LIVES, sims: this.sims, view: this.view(), winner: this.winner };
  }
}
