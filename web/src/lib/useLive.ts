'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import { getToken, setToken, WS_URL, type Achievement } from './api';

export interface LbRow {
  id: string;
  n: string;
  s: number;
  b: string | null;
}

export interface Leaderboard {
  v: number;
  top: LbRow[];
  players: number;
  viewers: number;
  answers: number;
  ts: number;
}

export interface RoundFrame {
  r: number;
  kind: 'quiz' | 'buzz';
  q: string | null;
  choices: string[] | null;
  startedAt: number;
  endsAt: number | null;
  windowMs: number;
}

export interface Ack {
  r: number;
  ok: boolean;
  reason?: string;
  correct?: boolean;
  points?: number;
  score?: number;
  rank?: number;
  streak?: number;
  ms?: number;
  coins?: number;
  choice?: number;
}

export interface Reveal {
  r: number;
  kind: 'quiz' | 'buzz';
  answer: number | null;
  counts: number[];
  answered: number;
  falseStarts: number;
  fastest: { n: string; ms: number }[];
}

export interface HostStats {
  r: number;
  counts: number[];
  answered: number;
  falseStarts: number;
}

export type Phase = 'connecting' | 'idle' | 'question' | 'armed' | 'reveal';

export interface LiveState {
  status: 'connecting' | 'open' | 'closed';
  phase: Phase;
  room: string;
  show: number;
  roundsInShow: number;
  round: RoundFrame | null;
  goAt: number | null;
  lb: Leaderboard | null;
  you: { id: string; name: string; score: number; rank: number; streak: number } | null;
  ack: Ack | null;
  pending: { r: number; choice: number } | null;
  reveal: Reveal | null;
  toasts: (Achievement & { key: number })[];
  hostStats: HostStats | null;
  /** serverNow - clientNow, from the hello frame. */
  offset: number;
  bots: number;
}

type Action =
  | { type: 'status'; status: LiveState['status'] }
  | { type: 'msg'; m: Record<string, any>; at: number }
  | { type: 'answer'; r: number; choice: number }
  | { type: 'dismiss'; key: number };

const initial = (room: string): LiveState => ({
  status: 'connecting',
  phase: 'connecting',
  room,
  show: 1,
  roundsInShow: 0,
  round: null,
  goAt: null,
  lb: null,
  you: null,
  ack: null,
  pending: null,
  reveal: null,
  toasts: [],
  hostStats: null,
  offset: 0,
  bots: 0,
});

let toastKey = 0;

function reducer(s: LiveState, a: Action): LiveState {
  switch (a.type) {
    case 'status':
      return { ...s, status: a.status };
    case 'answer':
      return { ...s, pending: { r: a.r, choice: a.choice } };
    case 'dismiss':
      return { ...s, toasts: s.toasts.filter((t) => t.key !== a.key) };
    case 'msg': {
      const m = a.m;
      switch (m.t) {
        case 'hello': {
          const round = m.round as RoundFrame | null;
          return {
            ...s,
            status: 'open',
            phase: m.phase,
            room: m.room,
            show: m.show,
            roundsInShow: m.roundsInShow,
            round,
            goAt: round && m.phase === 'question' && round.kind === 'buzz' ? Date.now() : null,
            lb: m.lb,
            you: m.you ?? null,
            offset: m.serverNow - a.at,
            bots: m.bots ?? 0,
            ack: null,
            pending: null,
          };
        }
        case 'lb': {
          const lb = m as Leaderboard;
          let you = s.you;
          if (you) {
            const row = lb.top.find((r) => r.id === you!.id);
            if (row) you = { ...you, score: row.s };
          }
          return { ...s, lb, you };
        }
        case 'round':
          return {
            ...s,
            phase: m.kind === 'buzz' ? 'armed' : 'question',
            round: m as RoundFrame,
            roundsInShow: s.roundsInShow + 1,
            goAt: null,
            ack: null,
            pending: null,
            reveal: null,
            hostStats: null,
          };
        case 'go':
          return { ...s, phase: 'question', goAt: a.at };
        case 'ack': {
          const ack = { ...(m as Ack), choice: s.pending && s.pending.r === m.r ? s.pending.choice : undefined };
          const you =
            s.you && ack.ok
              ? { ...s.you, score: ack.score ?? s.you.score, rank: ack.rank ?? s.you.rank, streak: ack.streak ?? s.you.streak }
              : s.you;
          return { ...s, ack, you };
        }
        case 'reveal':
          return { ...s, phase: 'reveal', reveal: m as Reveal };
        case 'idle':
          return { ...s, phase: 'idle', round: null, roundsInShow: m.roundsInShow };
        case 'show':
          return {
            ...s,
            show: m.show,
            roundsInShow: 0,
            phase: 'idle',
            round: null,
            reveal: null,
            ack: null,
            you: s.you ? { ...s.you, score: 0, streak: 0 } : s.you,
          };
        case 'ach':
          return { ...s, toasts: [...s.toasts, { ...(m.a as Achievement), key: ++toastKey }] };
        case 'hoststats':
          return { ...s, hostStats: m as HostStats };
        default:
          return s;
      }
    }
  }
}

interface Options {
  room: string;
  hostKey?: string;
  enabled?: boolean;
}

/** One WebSocket per page, reconnecting with jittered backoff. */
export function useLive({ room, hostKey, enabled = true }: Options) {
  const [state, dispatch] = useReducer(reducer, room, initial);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      const params = new URLSearchParams({ room });
      if (hostKey) params.set('host', hostKey);
      else {
        const token = getToken();
        if (token) params.set('token', token);
      }
      const ws = new WebSocket(`${WS_URL}?${params}`);
      wsRef.current = ws;
      dispatch({ type: 'status', status: 'connecting' });
      ws.onopen = () => {
        attempt = 0;
      };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'token') setToken(m.token);
        dispatch({ type: 'msg', m, at: Date.now() });
      };
      ws.onclose = () => {
        dispatch({ type: 'status', status: 'closed' });
        if (stopped) return;
        const delay = Math.min(8000, 500 * 2 ** attempt++) * (0.5 + Math.random());
        timer = setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [room, hostKey, enabled]);

  const answer = useCallback((r: number, choice: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return;
    dispatch({ type: 'answer', r, choice });
    ws.send(JSON.stringify({ t: 'answer', r, c: choice }));
  }, []);

  const dismiss = useCallback((key: number) => dispatch({ type: 'dismiss', key }), []);

  return { state, answer, dismiss };
}
