export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
export const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws';

const TOKEN_KEY = 'crowdplay.token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (init.json !== undefined) headers.set('content-type', 'application/json');
  const res = await fetch(API_URL + path, {
    ...init,
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? res.statusText);
  return body as T;
}

export interface Level {
  level: number;
  into: number;
  need: number;
}

export interface Account {
  id: string;
  name: string;
  coins: number;
  xp: number;
  dayStreak: number;
  bestDayStreak: number;
  correct: number;
  answered: number;
  bestAnswerStreak: number;
  achievements: string[];
  inventory: string[];
  equipped: string | null;
  level: Level;
}

export interface Achievement {
  id: string;
  title: string;
  desc: string;
}

export interface Item {
  sku: string;
  name: string;
  desc: string;
  price: number;
  kind: 'coins' | 'stripe';
  badge?: string;
  grantsCoins?: number;
}

export interface Order {
  id: string;
  sku: string;
  kind: 'coins' | 'stripe';
  amount: number;
  status: 'pending' | 'paid';
  createdAt: number;
}

/** Returns a token, creating a guest account on first visit. */
export async function ensureGuest(): Promise<string> {
  const existing = getToken();
  if (existing) return existing;
  const { token } = await api<{ token: string }>('/api/guest', { method: 'POST', json: {} });
  setToken(token);
  return token;
}
