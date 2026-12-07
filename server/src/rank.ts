/**
 * Rank index over integer scores.
 *
 * A Fenwick (binary indexed) tree keyed by score counts how many players
 * hold each score, so "how many players are ahead of me" is O(log maxScore)
 * instead of a scan over every player. During a burst of thousands of answers
 * per second each answer gets its exact rank in its ack without sorting.
 * Scores only grow inside a show, so the tree doubles in size when needed.
 */
export class RankIndex {
  private tree: Int32Array;
  private size: number;
  private total = 0;

  constructor(initialMaxScore = 16_384) {
    this.size = initialMaxScore + 1;
    this.tree = new Int32Array(this.size + 1);
  }

  get count(): number {
    return this.total;
  }

  private grow(minScore: number): void {
    let size = this.size;
    while (size <= minScore) size *= 2;
    const counts = new Int32Array(size);
    // Recover per-score counts from the old tree, then rebuild.
    for (let s = 0; s < this.size; s++) counts[s] = this.pointCount(s);
    this.size = size;
    this.tree = new Int32Array(size + 1);
    for (let s = 0; s < size; s++) if (counts[s]) this.update(s, counts[s]);
  }

  private update(score: number, delta: number): void {
    for (let i = score + 1; i <= this.size; i += i & -i) this.tree[i] += delta;
  }

  /** Number of players with score <= s. */
  private prefix(score: number): number {
    let sum = 0;
    for (let i = Math.min(score, this.size - 1) + 1; i > 0; i -= i & -i) sum += this.tree[i];
    return sum;
  }

  private pointCount(score: number): number {
    return this.prefix(score) - (score > 0 ? this.prefix(score - 1) : 0);
  }

  add(score: number): void {
    if (score >= this.size) this.grow(score);
    this.update(score, 1);
    this.total++;
  }

  remove(score: number): void {
    this.update(score, -1);
    this.total--;
  }

  move(from: number, to: number): void {
    if (from === to) return;
    if (to >= this.size) this.grow(to);
    this.update(from, -1);
    this.update(to, 1);
  }

  /** 1-based competition rank: 1 + number of players with a strictly higher score. */
  rankOf(score: number): number {
    return 1 + (this.total - this.prefix(score));
  }

  clear(): void {
    this.tree.fill(0);
    this.total = 0;
  }
}
