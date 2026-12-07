import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';

export interface Account {
  id: string;
  name: string;
  coins: number;
  xp: number;
  dayStreak: number;
  bestDayStreak: number;
  lastDay: string | null;
  correct: number;
  answered: number;
  bestAnswerStreak: number;
  achievements: string[];
  inventory: string[];
  equipped: string | null;
  createdAt: number;
}

export interface Order {
  id: string;
  accountId: string;
  sku: string;
  kind: 'coins' | 'stripe';
  amount: number;
  status: 'pending' | 'paid';
  createdAt: number;
  extId?: string | null;
}

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');

/**
 * Accounts live in memory while their owner is connected and are flushed to
 * SQLite in one transaction per second. A burst of 10k answers costs one
 * write transaction instead of 10k fsyncs.
 */
export class Store {
  private db: DatabaseSync;
  private cache = new Map<string, Account>();
  private dirty = new Set<string>();
  private created = new Set<string>();
  private flushTimer: NodeJS.Timeout;
  flushes = 0;

  constructor(path = process.env.DB_PATH ?? 'crowdplay.db') {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        token_hash TEXT UNIQUE NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        sku TEXT NOT NULL,
        kind TEXT NOT NULL,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        ext_id TEXT
      );
      CREATE INDEX IF NOT EXISTS orders_account ON orders(account_id, created_at);
    `);
    this.flushTimer = setInterval(() => this.flush(), 1000);
    this.flushTimer.unref();
  }

  createGuest(name?: string): { account: Account; token: string } {
    const token = randomBytes(24).toString('base64url');
    const id = newId();
    const account: Account = {
      id,
      name: sanitizeName(name) || `fan-${randomBytes(2).toString('hex')}`,
      coins: 250,
      xp: 0,
      dayStreak: 0,
      bestDayStreak: 0,
      lastDay: null,
      correct: 0,
      answered: 0,
      bestAnswerStreak: 0,
      achievements: [],
      inventory: [],
      equipped: null,
      createdAt: Date.now(),
    };
    this.cache.set(id, account);
    this.tokenIndex.set(hashToken(token), id);
    this.created.add(id);
    this.pendingTokens.set(id, hashToken(token));
    this.dirty.add(id);
    return { account, token };
  }

  private tokenIndex = new Map<string, string>();
  private pendingTokens = new Map<string, string>();

  byToken(token: string | null | undefined): Account | null {
    if (!token) return null;
    const h = hashToken(token);
    const cachedId = this.tokenIndex.get(h);
    if (cachedId) return this.cache.get(cachedId) ?? null;
    const row = this.db.prepare('SELECT id, data FROM accounts WHERE token_hash = ?').get(h) as
      | { id: string; data: string }
      | undefined;
    if (!row) return null;
    const account = JSON.parse(row.data) as Account;
    this.cache.set(account.id, account);
    this.tokenIndex.set(h, account.id);
    return account;
  }

  byId(id: string): Account | null {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const row = this.db.prepare('SELECT data FROM accounts WHERE id = ?').get(id) as { data: string } | undefined;
    if (!row) return null;
    const account = JSON.parse(row.data) as Account;
    this.cache.set(id, account);
    return account;
  }

  touch(account: Account): void {
    this.dirty.add(account.id);
  }

  flush(): number {
    if (!this.dirty.size) return 0;
    const now = Date.now();
    const insert = this.db.prepare(
      'INSERT INTO accounts (id, token_hash, data, updated_at) VALUES (?, ?, ?, ?)',
    );
    const update = this.db.prepare('UPDATE accounts SET data = ?, updated_at = ? WHERE id = ?');
    const ids = [...this.dirty];
    this.dirty.clear();
    this.db.exec('BEGIN');
    try {
      for (const id of ids) {
        const a = this.cache.get(id);
        if (!a) continue;
        if (this.created.has(id)) {
          insert.run(id, this.pendingTokens.get(id)!, JSON.stringify(a), now);
          this.created.delete(id);
          this.pendingTokens.delete(id);
        } else {
          update.run(JSON.stringify(a), now, id);
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      for (const id of ids) this.dirty.add(id);
      throw err;
    }
    this.flushes++;
    return ids.length;
  }

  createOrder(o: Omit<Order, 'createdAt'>): Order {
    const order = { ...o, createdAt: Date.now() };
    this.db
      .prepare(
        'INSERT INTO orders (id, account_id, sku, kind, amount, status, created_at, ext_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(order.id, order.accountId, order.sku, order.kind, order.amount, order.status, order.createdAt, order.extId ?? null);
    return order;
  }

  getOrder(id: string): Order | null {
    const r = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return r ? rowToOrder(r) : null;
  }

  /** Marks an order paid exactly once. Returns false if it was already paid. */
  markPaid(id: string): boolean {
    const res = this.db.prepare("UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending'").run(id);
    return Number(res.changes) === 1;
  }

  ordersFor(accountId: string): Order[] {
    return (
      this.db
        .prepare('SELECT * FROM orders WHERE account_id = ? ORDER BY created_at DESC LIMIT 20')
        .all(accountId) as Record<string, unknown>[]
    ).map(rowToOrder);
  }

  close(): void {
    clearInterval(this.flushTimer);
    this.flush();
    this.db.close();
  }
}

function rowToOrder(r: Record<string, unknown>): Order {
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    sku: String(r.sku),
    kind: r.kind as Order['kind'],
    amount: Number(r.amount),
    status: r.status as Order['status'],
    createdAt: Number(r.created_at),
    extId: (r.ext_id as string | null) ?? null,
  };
}

export function sanitizeName(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name
    .replace(/[^\p{L}\p{N}_\- .]/gu, '')
    .trim()
    .slice(0, 20);
}
