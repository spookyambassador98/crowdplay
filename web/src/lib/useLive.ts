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
  sv?: { alive: number; tapped: number } | null;
  cr?: { tally: [number, number, number] } | null;
  hd?: { holding: number } | null;
  ts: number;
}

export interface Glyph {
  shape: 'circle' | 'square' | 'triangle' | 'diamond';
  color: 'volt' | 'sky' | 'hot' | 'sun';
}

export interface SvResult {
  s: number;
  kind: 'reaction' | 'match';
  before: number;
  alive: number;
  out: number;
  cutMs: number | null;
  replay: boolean;
  fastest: { n: string; ms: number }[];
  answer: number | null;
}

export interface Survival {
  g: number;
  phase: 'intro' | 'armed' | 'go' | 'result' | 'end';
  entrants: number;
  alive: number;
  /** Client clock time the intro countdown ends. */
  startsAt: number | null;
  stage: { s: number; kind: 'reaction' | 'match' } | null;
  goAt: number | null;
  target: Glyph | null;
  options: Glyph[] | null;
  windowMs: number;
  you: 'alive' | 'out' | 'spectator';
  tapped: { s: number; choice: number } | null;
  ack: { s: number; ok: boolean; ms?: number; reason?: string; answer?: number } | null;
  result: SvResult | null;
  /** Your personal outcome of the last stage. */
  mine: { s: number; alive: boolean; ms: number | null; place?: number; of?: number; reason?: string; left?: number } | null;
  /** How you went out, kept for the rest of the show. */
  outInfo: { place: number; of: number; s: number } | null;
  winner: { id: string; n: string; sim: boolean } | null;
}

export interface CrowdView {
  step: number;
  lane: number;
  lives: number;
  coins: number;
  rows: { r: number; cells: (0 | 1 | 2)[]; host: number[] }[];
}

export interface Crowd {
  g: number;
  phase: 'intro' | 'vote' | 'move' | 'end';
  lanes: number;
  steps: number;
  livesMax: number;
  sims: number;
  view: CrowdView;
  startsAt: number | null;
  voteEndsAt: number | null;
  myVote: -1 | 0 | 1 | null;
  last: { dir: -1 | 0 | 1; tally: [number, number, number]; hit: boolean; coin: boolean; key: number } | null;
  trap: { row: number; lane: number; key: number } | null;
  winner: 'crowd' | 'host' | null;
  agreed: number | null;
  end: { coins: number; steps: number; lives: number; traps: number } | null;
}

export interface Hold {
  g: number;
  phase: 'ready' | 'live' | 'end';
  readyAt: number | null;
  goAt: number | null;
  entrants: number;
  pressing: boolean;
  you: 'in' | 'out' | 'spectator';
  result: { ms: number; place: number; of: number } | null;
  distraction: { kind: 'bait' | 'fake_end' | 'quake' | 'countdown'; key: number } | null;
  winners: { id: string; n: string; sim: boolean }[];
  shared: number;
  endMs: number | null;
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

export type Phase = 'connecting' | 'idle' | 'question' | 'armed' | 'reveal' | 'survival' | 'crowd' | 'hold';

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
  roundsPerShow: number;
  sv: Survival | null;
  cr: Crowd | null;
  hd: Hold | null;
}

type Action =
  | { type: 'status'; status: LiveState['status'] }
  | { type: 'msg'; m: Record<string, any>; at: number }
  | { type: 'answer'; r: number; choice: number }
  | { type: 'svtap'; s: number; choice: number }
  | { type: 'cvote'; dir: -1 | 0 | 1 }
  | { type: 'hpress'; down: boolean }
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
  roundsPerShow: 6,
  sv: null,
  cr: null,
  hd: null,
});

let fxKey = 0;

function crowdFromSnapshot(m: any): Crowd | null {
  if (!m) return null;
  return {
    g: m.g,
    phase: m.phase,
    lanes: m.lanes,
    steps: m.steps,
    livesMax: m.lives,
    sims: m.sims,
    view: m.view,
    startsAt: null,
    voteEndsAt: null,
    myVote: null,
    last: null,
    trap: null,
    winner: m.winner,
    agreed: null,
    end: null,
  };
}

function crowdReduce(c: Crowd | null, m: Record<string, any>, at: number): Crowd | null {
  if (m.t === 'cr_start') {
    return {
      g: m.g,
      phase: 'intro',
      lanes: m.lanes,
      steps: m.steps,
      livesMax: m.lives,
      sims: m.sims,
      view: m.view,
      startsAt: at + m.startsIn,
      voteEndsAt: null,
      myVote: null,
      last: null,
      trap: null,
      winner: null,
      agreed: null,
      end: null,
    };
  }
  if (!c || c.g !== m.g) return c;
  switch (m.t) {
    case 'cr_vote':
      return { ...c, phase: 'vote', view: m.view, voteEndsAt: at + m.endsIn, myVote: null };
    case 'cr_trap':
      return { ...c, view: m.view, trap: { row: m.row, lane: m.lane, key: ++fxKey } };
    case 'cr_move':
      return { ...c, phase: 'move', view: m.view, last: { dir: m.dir, tally: m.tally, hit: m.hit, coin: m.coin, key: ++fxKey } };
    case 'cr_end':
      return { ...c, phase: 'end', winner: m.winner, end: { coins: m.coins, steps: m.steps, lives: m.lives, traps: m.traps } };
    case 'cr_you':
      return { ...c, agreed: m.agreed };
    default:
      return c;
  }
}

function holdFromSnapshot(m: any): Hold | null {
  if (!m) return null;
  return {
    g: m.g,
    phase: m.phase,
    readyAt: null,
    goAt: m.phase === 'live' ? Date.now() - m.elapsed : null,
    entrants: m.entrants,
    pressing: false,
    you: m.you === 'in' ? 'in' : 'spectator',
    result: null,
    distraction: null,
    winners: m.winners ?? [],
    shared: m.winners?.length ?? 0,
    endMs: null,
  };
}

function holdReduce(h: Hold | null, m: Record<string, any>, at: number): Hold | null {
  if (m.t === 'hd_start') {
    return {
      g: m.g,
      phase: 'ready',
      readyAt: at + m.readyIn,
      goAt: null,
      entrants: 0,
      pressing: h?.pressing ?? false,
      you: 'spectator',
      result: null,
      distraction: null,
      winners: [],
      shared: 0,
      endMs: null,
    };
  }
  if (!h || h.g !== m.g) return h;
  switch (m.t) {
    case 'hd_go':
      return { ...h, phase: 'live', goAt: at, entrants: m.entrants };
    case 'hd_you':
      return m.in ? { ...h, you: 'in' } : { ...h, you: 'out', result: { ms: m.ms, place: m.place, of: m.of } };
    case 'hd_distract':
      return { ...h, distraction: { kind: m.kind, key: ++fxKey } };
    case 'hd_end':
      return { ...h, phase: 'end', winners: m.winners, shared: m.shared, endMs: m.ms, entrants: m.entrants };
    default:
      return h;
  }
}

function svFromSnapshot(snap: any): Survival | null {
  if (!snap) return null;
  return {
    g: snap.g,
    phase: snap.phase,
    entrants: snap.entrants,
    alive: snap.alive,
    startsAt: null,
    stage: snap.stage,
    goAt: null,
    target: null,
    options: null,
    windowMs: 2000,
    you: snap.you,
    tapped: null,
    ack: null,
    result: null,
    mine: null,
    outInfo: null,
    winner: snap.winner,
  };
}

function svReduce(sv: Survival | null, m: Record<string, any>, at: number): Survival | null {
  if (m.t === 'sv_start') {
    return {
      g: m.g,
      phase: 'intro',
      entrants: m.entrants,
      alive: m.entrants,
      startsAt: at + m.startsIn,
      stage: null,
      goAt: null,
      target: null,
      options: null,
      windowMs: 2000,
      you: 'spectator',
      tapped: null,
      ack: null,
      result: null,
      mine: null,
      outInfo: null,
      winner: null,
    };
  }
  if (!sv || sv.g !== m.g) return sv;
  switch (m.t) {
    case 'sv_stage':
      return {
        ...sv,
        phase: 'armed',
        stage: { s: m.s, kind: m.kind },
        alive: m.alive,
        goAt: null,
        target: null,
        options: null,
        tapped: null,
        ack: null,
        mine: null,
      };
    case 'sv_go':
      return { ...sv, phase: 'go', goAt: at, target: m.target, options: m.options, windowMs: m.windowMs };
    case 'sv_ack':
      return sv.stage?.s === m.s ? { ...sv, ack: { s: m.s, ok: m.ok, ms: m.ms, reason: m.reason, answer: m.answer } } : sv;
    case 'sv_result':
      return { ...sv, phase: 'result', alive: m.alive, result: m as SvResult };
    case 'sv_you':
      return {
        ...sv,
        you: m.alive ? 'alive' : 'out',
        mine: m as Survival['mine'],
        outInfo: m.alive ? sv.outInfo : { place: m.place, of: m.of, s: m.s },
      };
    case 'sv_end':
      return { ...sv, phase: 'end', winner: m.winner, alive: 1 };
    default:
      return sv;
  }
}

let toastKey = 0;

function reducer(s: LiveState, a: Action): LiveState {
  switch (a.type) {
    case 'status':
      return { ...s, status: a.status };
    case 'answer':
      return { ...s, pending: { r: a.r, choice: a.choice } };
    case 'cvote':
      return s.cr ? { ...s, cr: { ...s.cr, myVote: a.dir } } : s;
    case 'hpress':
      return s.hd ? { ...s, hd: { ...s.hd, pressing: a.down } } : s;
    case 'svtap':
      return s.sv ? { ...s, sv: { ...s.sv, tapped: { s: a.s, choice: a.choice } } } : s;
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
            roundsPerShow: m.roundsPerShow ?? 6,
            sv: svFromSnapshot(m.sv),
            cr: crowdFromSnapshot(m.cr),
            hd: holdFromSnapshot(m.hd),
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
          return { ...s, phase: 'idle', round: null, roundsInShow: m.roundsInShow, sv: null, cr: null, hd: null };
        case 'cr_start':
          return { ...s, phase: 'crowd', round: null, reveal: null, cr: crowdReduce(s.cr, m, a.at) };
        case 'cr_vote':
        case 'cr_trap':
        case 'cr_move':
        case 'cr_end':
        case 'cr_you':
          return { ...s, cr: crowdReduce(s.cr, m, a.at) };
        case 'hd_start':
          return { ...s, phase: 'hold', round: null, reveal: null, hd: holdReduce(s.hd, m, a.at) };
        case 'hd_go':
        case 'hd_you':
        case 'hd_distract':
        case 'hd_end':
          return { ...s, hd: holdReduce(s.hd, m, a.at) };
        case 'sv_start':
          return { ...s, phase: 'survival', round: null, reveal: null, sv: svReduce(s.sv, m, a.at) };
        case 'sv_stage':
        case 'sv_go':
        case 'sv_ack':
        case 'sv_result':
        case 'sv_you':
        case 'sv_end':
          return { ...s, sv: svReduce(s.sv, m, a.at) };
        case 'show':
          return {
            ...s,
            show: m.show,
            roundsInShow: 0,
            phase: 'idle',
            round: null,
            reveal: null,
            sv: null,
            cr: null,
            hd: null,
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

  const tap = useCallback((stage: number, choice: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return;
    dispatch({ type: 'svtap', s: stage, choice });
    ws.send(JSON.stringify({ t: 'sv', s: stage, c: choice }));
  }, []);

  const vote = useCallback((dir: -1 | 0 | 1) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return;
    dispatch({ type: 'cvote', dir });
    ws.send(JSON.stringify({ t: 'cv', c: dir }));
  }, []);

  const hold = useCallback((down: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return;
    dispatch({ type: 'hpress', down });
    ws.send(JSON.stringify({ t: 'hd', c: down ? 1 : 0 }));
  }, []);

  const dismiss = useCallback((key: number) => dispatch({ type: 'dismiss', key }), []);

  return { state, answer, tap, vote, hold, dismiss };
}
