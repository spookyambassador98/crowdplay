'use client';

import { useEffect, useRef, useState } from 'react';
import type { Glyph as GlyphT, LiveState, Survival } from '@/lib/useLive';

const GLYPH_FILL: Record<GlyphT['color'], string> = {
  volt: '#d4ff3a',
  sky: '#5cc8ff',
  hot: '#ff3d7f',
  sun: '#ffb020',
};

function Glyph({ g, size = 64 }: { g: GlyphT; size?: number }) {
  const fill = GLYPH_FILL[g.color];
  const c = 50;
  let shape;
  if (g.shape === 'circle') shape = <circle cx={c} cy={c} r={38} fill={fill} />;
  else if (g.shape === 'square') shape = <rect x={14} y={14} width={72} height={72} rx={8} fill={fill} />;
  else if (g.shape === 'triangle') shape = <polygon points="50,10 92,86 8,86" fill={fill} />;
  else shape = <polygon points="50,6 94,50 50,94 6,50" fill={fill} />;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`${g.color} ${g.shape}`}>
      {shape}
    </svg>
  );
}

/** Smoothly counts from the previous value to the new one. */
function useTween(value: number, ms = 900): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - (1 - k) ** 3;
      const v = Math.round(a + (value - a) * e);
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/**
 * The crowd as a field of dots, one per entrant (or per group of entrants
 * past 2,400). Eliminated dots flash red and go dark in a random order, so a
 * stage reads as half the arena switching off at once.
 */
function DotField({ entrants, alive, youAlive }: { entrants: number; alive: number; youAlive: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef<{ order: Float32Array; level: Float32Array; flash: Float32Array; n: number; own: number } | null>(null);
  const target = useRef(alive);
  target.current = alive;

  useEffect(() => {
    const n = Math.min(entrants, 2400);
    const order = new Float32Array(n);
    for (let i = 0; i < n; i++) order[i] = Math.random();
    // Dot 0 is yours: while you are alive it is the last to go.
    state.current = { order, level: new Float32Array(n).fill(1), flash: new Float32Array(n), n, own: order[0] };
  }, [entrants]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    const draw = (t: number) => {
      const st = state.current;
      if (!st) return;
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const { n, order, level, flash } = st;
      order[0] = youAlive ? -1 : st.own;
      const lit = Math.max(alive > 0 ? 1 : 0, Math.round((target.current / Math.max(1, entrants)) * n));
      // Rank of each dot's order value decides whether it is still lit.
      const cols = Math.ceil(Math.sqrt((n * w) / h));
      const rows = Math.ceil(n / cols);
      const cw = w / cols;
      const ch = h / rows;
      const r = Math.max(1, Math.min(cw, ch) * 0.32);
      const threshold = quantile(order, lit);
      let busy = false;
      for (let i = 0; i < n; i++) {
        const on = order[i] <= threshold;
        const goal = on ? 1 : 0.08;
        if (level[i] > goal + 0.01 && !on && flash[i] === 0) flash[i] = 1;
        level[i] += (goal - level[i]) * Math.min(1, dt * (on ? 6 : 2.2));
        if (flash[i] > 0) flash[i] = Math.max(0, flash[i] - dt * 1.4);
        if (Math.abs(level[i] - goal) > 0.01 || flash[i] > 0) busy = true;
        const x = (i % cols) * cw + cw / 2;
        const y = Math.floor(i / cols) * ch + ch / 2;
        ctx.globalAlpha = Math.max(level[i], flash[i]);
        ctx.fillStyle = flash[i] > 0.05 ? '#ff3d7f' : i === 0 && youAlive ? '#ffffff' : '#d4ff3a';
        ctx.beginPath();
        ctx.arc(x, y, i === 0 && youAlive ? r * 1.6 : r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (busy) raf = requestAnimationFrame(draw);
      else raf = 0;
    };
    raf = requestAnimationFrame(draw);
    const onResize = () => !raf && (raf = requestAnimationFrame(draw));
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [alive, entrants, youAlive]);

  return <canvas ref={ref} className="h-full w-full" aria-hidden />;
}

/** k-th smallest value (1-based) of a typed array, k <= length. */
function quantile(xs: Float32Array, k: number): number {
  if (k <= 0) return -Infinity;
  if (k >= xs.length) return Infinity;
  const sorted = Float32Array.from(xs).sort();
  return sorted[k - 1];
}

const REASON: Record<string, string> = {
  false_start: 'Too early',
  wrong: 'Wrong target',
  missed: 'No tap in time',
  too_slow: 'Not in the fastest half',
};

export function SurvivalStage({ state, onTap }: { state: LiveState; onTap: (s: number, c: number) => void }) {
  const sv = state.sv!;
  const aliveShown = useTween(sv.alive);
  const tappedNow = sv.phase === 'go' ? (state.lb?.sv?.tapped ?? 0) : 0;
  const youAlive = sv.you === 'alive' || (sv.you === 'spectator' && sv.phase === 'intro');

  return (
    <div className="relative flex min-h-[500px] flex-col sm:min-h-[396px]" data-testid="survival" data-sv-phase={sv.phase}>
      <div className="relative flex items-center justify-between font-mono text-[11px] tracking-wider text-mute">
        <span>LAST ONE STANDING{sv.stage ? ` · STAGE ${sv.stage.s}` : ''}</span>
        <span>{sv.entrants.toLocaleString('en-US')} ENTERED</span>
      </div>
      <div className="relative mt-2 flex items-end justify-between gap-4">
        <div>
          <p className="font-display text-5xl font-black leading-none tabular-nums sm:text-7xl" data-testid="sv-alive">
            {aliveShown.toLocaleString('en-US')}
          </p>
          <p className="mt-1 font-mono text-[11px] tracking-[0.3em] text-mute">{sv.phase === 'end' ? 'WINNER' : 'STILL STANDING'}</p>
        </div>
        {sv.phase === 'go' && (
          <p className="text-right font-mono text-xs text-mute">
            <b className="font-display text-2xl text-paper tabular-nums">{tappedNow.toLocaleString('en-US')}</b>
            <br />
            TAPPED
          </p>
        )}
      </div>
      <div className="relative mt-3 h-24 overflow-hidden rounded-2xl border border-line bg-ink/60 p-2 sm:h-28">
        <DotField entrants={sv.entrants} alive={sv.alive} youAlive={sv.you === 'alive' || sv.phase === 'intro'} />
      </div>
      <div className="relative mt-auto grid min-h-[230px] place-items-center pt-4">
        {sv.phase === 'intro' && <Intro sv={sv} />}
        {(sv.phase === 'armed' || sv.phase === 'go') && sv.stage && (
          sv.you === 'alive' ? (
            sv.stage.kind === 'reaction' ? (
              <Reaction sv={sv} onTap={onTap} />
            ) : (
              <Match sv={sv} onTap={onTap} />
            )
          ) : (
            <Spectating sv={sv} />
          )
        )}
        {sv.phase === 'result' && <Result sv={sv} />}
        {sv.phase === 'end' && sv.winner && <Winner sv={sv} youId={state.you?.id} />}
      </div>
      {sv.outInfo && sv.phase !== 'end' && (
        <p className="relative mt-3 text-center font-mono text-[11px] text-mute" data-testid="sv-out">
          You went out in stage {sv.outInfo.s} · finished #{sv.outInfo.place.toLocaleString('en-US')} of {sv.outInfo.of.toLocaleString('en-US')}
        </p>
      )}
      {!youAlive && sv.you === 'spectator' && sv.phase !== 'end' && (
        <p className="relative mt-3 text-center font-mono text-[11px] text-mute">You joined mid-show: watching this one, you are in the next.</p>
      )}
    </div>
  );
}

function Intro({ sv }: { sv: Survival }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil(((sv.startsAt ?? Date.now()) - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil(((sv.startsAt ?? Date.now()) - Date.now()) / 1000))), 200);
    return () => clearInterval(t);
  }, [sv.startsAt]);
  return (
    <div className="cp-rise max-w-md text-center">
      <p className="font-display text-3xl font-black sm:text-4xl">
        One <span className="font-serif font-normal italic cp-iris">survives</span>
      </p>
      <p className="mt-3 text-sm text-mute">
        Every stage: tap on green, or tap the exact match. Too early, wrong or late and you are out. Of the rest, only the fastest half go on.
      </p>
      <p className="mt-4 font-mono text-sm text-paper">STARTS IN {left}</p>
    </div>
  );
}

function Reaction({ sv, onTap }: { sv: Survival; onTap: (s: number, c: number) => void }) {
  const s = sv.stage!.s;
  const go = sv.phase === 'go';
  const done = sv.tapped?.s === s;
  const ack = sv.ack?.s === s ? sv.ack : null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !done) {
        e.preventDefault();
        onTap(s, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTap, s, done]);
  let label = go ? 'TAP!' : 'WAIT…';
  if (ack?.ok) label = `${ack.ms} ms`;
  else if (ack?.reason === 'false_start') label = 'TOO EARLY';
  return (
    <div className="text-center">
      <button
        onPointerDown={() => !done && onTap(s, 0)}
        data-testid="sv-tap"
        data-go={go ? '1' : '0'}
        className={`grid h-44 w-44 place-items-center rounded-full font-display text-3xl font-black transition sm:h-52 sm:w-52 ${
          ack?.reason === 'false_start'
            ? 'bg-ink-3 text-hot'
            : ack?.ok
              ? 'cp-pop bg-volt text-ink'
              : go
                ? 'scale-105 bg-volt text-ink shadow-[0_0_120px_-10px] shadow-volt'
                : 'bg-hot text-ink shadow-[0_0_80px_-20px] shadow-hot'
        }`}
      >
        {label}
      </button>
      <p className="mt-3 min-h-5 text-sm text-mute">{!done && !go ? 'Wait for green. Tap or press Space.' : ack?.ok ? 'Locked in. Waiting for the cut…' : ''}</p>
    </div>
  );
}

function Match({ sv, onTap }: { sv: Survival; onTap: (s: number, c: number) => void }) {
  const s = sv.stage!.s;
  const go = sv.phase === 'go' && sv.options && sv.target;
  const picked = sv.tapped?.s === s ? sv.tapped.choice : null;
  const ack = sv.ack?.s === s ? sv.ack : null;
  useEffect(() => {
    if (!go) return;
    const onKey = (e: KeyboardEvent) => {
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i >= 0 && picked === null) onTap(s, i);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onTap, s, picked]);
  if (!go) {
    return (
      <div className="text-center">
        <p className="font-display text-2xl font-bold">Find the exact match</p>
        <p className="mt-2 text-sm text-mute">Same shape and same colour. Decoys share one of them.</p>
        {picked !== null && ack?.reason === 'false_start' && <p className="mt-3 font-display text-hot">Too early</p>}
      </div>
    );
  }
  return (
    <div className="w-full text-center">
      <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-line bg-ink/70 px-4 py-2 backdrop-blur">
        <span className="font-mono text-[11px] tracking-widest text-mute">MATCH</span>
        <Glyph g={sv.target!} size={56} />
      </div>
      <div className="mx-auto mt-4 grid max-w-md grid-cols-4 gap-3">
        {sv.options!.map((g, i) => (
          <button
            key={i}
            disabled={picked !== null}
            onPointerDown={() => picked === null && onTap(s, i)}
            data-testid={`sv-opt-${i}`}
            className={`grid aspect-square place-items-center rounded-2xl border border-line bg-ink-2 transition active:scale-95 ${
              picked === i ? (ack && !ack.ok ? 'ring-4 ring-hot' : 'ring-4 ring-paper/80') : picked !== null ? 'opacity-30' : 'hover:-translate-y-0.5'
            }`}
          >
            <Glyph g={g} size={52} />
          </button>
        ))}
      </div>
      <p className="mt-3 min-h-5 text-sm">
        {ack?.ok && <span className="text-volt">{ack.ms} ms · locked in</span>}
        {ack?.reason === 'wrong' && <span className="text-hot">Wrong one</span>}
      </p>
    </div>
  );
}

function Spectating({ sv }: { sv: Survival }) {
  return (
    <div className="text-center">
      <p className="font-display text-2xl font-bold">{sv.phase === 'go' ? 'Taps are coming in…' : `Stage ${sv.stage!.s}: ${sv.stage!.kind === 'reaction' ? 'reaction' : 'find the match'}`}</p>
      <p className="mt-2 text-sm text-mute">You are watching. Half of the field is about to go.</p>
    </div>
  );
}

function Result({ sv }: { sv: Survival }) {
  const r = sv.result;
  const mine = sv.mine && sv.mine.s === r?.s ? sv.mine : null;
  if (!r) return null;
  return (
    <div className="cp-rise text-center" data-testid="sv-result">
      {r.replay ? (
        <p className="font-display text-2xl font-bold">Nobody made it. Stage replays.</p>
      ) : (
        <>
          <p className="font-display text-2xl font-bold sm:text-3xl">
            <span className="text-hot">{r.out.toLocaleString('en-US')} eliminated</span>
          </p>
          <p className="mt-1 font-mono text-xs text-mute">slowest survivor: {r.cutMs} ms</p>
        </>
      )}
      {mine && (
        <p className="cp-pop mt-4 font-display text-xl font-bold" data-testid="sv-mine">
          {mine.alive ? (
            <span className="text-volt">You survived · {mine.ms} ms</span>
          ) : (
            <span className="text-hot">
              Out · {REASON[mine.reason ?? 'missed'] ?? mine.reason}
              {mine.ms ? ` (${mine.ms} ms)` : ''}
            </span>
          )}
        </p>
      )}
      {r.fastest.length > 0 && (
        <p className="mt-3 font-mono text-[11px] text-mute">
          fastest: <span className="text-paper">{r.fastest[0].n}</span> {r.fastest[0].ms} ms
        </p>
      )}
    </div>
  );
}

function Winner({ sv, youId }: { sv: Survival; youId?: string }) {
  const you = sv.winner!.id === youId;
  return (
    <div className="cp-pop text-center" data-testid="sv-winner">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">LAST ONE STANDING</p>
      <p className="mt-2 font-display text-4xl font-black sm:text-5xl">
        {you ? <span className="cp-iris">You won</span> : sv.winner!.n}
      </p>
      <p className="mt-2 text-sm text-mute">
        Out of {sv.entrants.toLocaleString('en-US')} entrants{sv.winner!.sim ? ' (a simulated player this time)' : ''}. Regular rounds next.
      </p>
    </div>
  );
}
