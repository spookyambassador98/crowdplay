'use client';

import { useEffect, useRef, useState } from 'react';
import type { Hold, LiveState } from '@/lib/useLive';

function useNow(active: boolean, ms = 100): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}

const fmt = (ms: number) => `${Math.floor(ms / 1000)}.${Math.floor((ms % 1000) / 100)}`;

export function HoldStage({ state, onHold }: { state: LiveState; onHold: (down: boolean) => void }) {
  const hd = state.hd!;
  const now = useNow(hd.phase !== 'end');
  const holding = state.lb?.hd?.holding ?? 0;
  const pressingRef = useRef(hd.pressing);
  pressingRef.current = hd.pressing;
  const canPlay = hd.phase === 'ready' || (hd.phase === 'live' && hd.you === 'in');

  // Letting go anywhere counts: pointer up, pointer cancel, Space up, tab hidden, window blur.
  useEffect(() => {
    const up = () => pressingRef.current && onHold(false);
    const keyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !pressingRef.current && canPlay) {
        e.preventDefault();
        onHold(true);
      }
    };
    const keyUp = (e: KeyboardEvent) => e.code === 'Space' && up();
    const vis = () => document.hidden && up();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', up);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', up);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [onHold, canPlay]);

  const elapsed = hd.phase === 'live' && hd.goAt ? now - hd.goAt : hd.endMs ?? 0;
  const readyLeft = hd.readyAt ? Math.max(0, hd.readyAt - now) : 0;
  const d = hd.distraction && hd.phase === 'live' ? hd.distraction : null;
  const [fx, setFx] = useState<Hold['distraction']>(null);
  // The final screen belongs to the winner: no distraction over or after the reveal.
  useEffect(() => {
    if (hd.phase !== 'live') setFx(null);
  }, [hd.phase]);
  useEffect(() => {
    if (!d) return;
    setFx(d);
    const t = setTimeout(() => setFx(null), d.kind === 'countdown' ? 3_600 : 2_600);
    return () => clearTimeout(t);
  }, [d?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className={`relative flex min-h-[500px] flex-col items-center sm:min-h-[396px] ${fx?.kind === 'quake' && hd.phase === 'live' ? 'cp-quake' : ''}`}
      data-testid="hold"
      data-hd-phase={hd.phase}
      data-you={hd.you}
    >
      <div className="flex w-full items-center justify-between font-mono text-[11px] tracking-wider text-mute">
        <span>THE MILLION BUTTON · LAST FINGER WINS</span>
        <span>{hd.entrants ? `${hd.entrants.toLocaleString('en-US')} STARTED` : 'GET READY'}</span>
      </div>
      <div className="mt-2 flex w-full items-end justify-between">
        <div>
          <p className="font-display text-5xl font-black leading-none tabular-nums sm:text-7xl" data-testid="hd-holding">
            {(hd.phase === 'end' ? hd.shared : holding).toLocaleString('en-US')}
          </p>
          <p className="mt-1 font-mono text-[11px] tracking-[0.3em] text-mute">{hd.phase === 'end' ? 'WINNERS' : 'STILL HOLDING'}</p>
        </div>
        <p className="font-mono text-3xl font-bold tabular-nums text-paper sm:text-4xl">{hd.phase === 'ready' ? '0.0' : fmt(elapsed)}s</p>
      </div>

      <div className="relative my-auto grid w-full place-items-center py-4">
        {hd.phase !== 'end' && (
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              if (canPlay && !hd.pressing) onHold(true);
            }}
            onContextMenu={(e) => e.preventDefault()}
            data-testid="hd-button"
            data-pressing={hd.pressing ? '1' : '0'}
            disabled={!canPlay}
            className={`grid h-52 w-52 touch-none select-none place-items-center rounded-full font-display text-2xl font-black transition sm:h-60 sm:w-60 ${
              !canPlay
                ? 'bg-ink-3 text-mute'
                : hd.pressing
                  ? 'scale-95 bg-volt text-ink shadow-[0_0_140px_-10px] shadow-volt'
                  : 'bg-hot text-ink shadow-[0_0_80px_-20px] shadow-hot'
            }`}
          >
            {!canPlay ? (hd.you === 'out' ? 'OUT' : 'WATCHING') : hd.pressing ? 'HOLDING' : 'PRESS & HOLD'}
          </button>
        )}
        {hd.phase === 'end' && <Winners hd={hd} youId={state.you?.id} />}
        {fx && hd.phase === 'live' && <Distraction kind={fx.kind} onBait={() => onHold(false)} />}
      </div>

      <p className="min-h-10 text-center text-sm text-mute" data-testid="hd-status">
        {hd.phase === 'ready' &&
          (hd.pressing ? `Keep holding. Starts in ${Math.ceil(readyLeft / 1000)}…` : `Press and hold before it starts (${Math.ceil(readyLeft / 1000)} s). Space works too.`)}
        {hd.phase === 'live' && hd.you === 'in' && 'Do not let go. Whatever happens on screen.'}
        {hd.phase === 'live' && hd.you === 'spectator' && 'You were not holding at the start. Watch this one; next show you are in.'}
        {hd.you === 'out' && hd.result && (
          <span className="text-hot">
            You let go at {fmt(hd.result.ms)} s · finished #{hd.result.place.toLocaleString('en-US')} of {hd.result.of.toLocaleString('en-US')}
          </span>
        )}
      </p>
    </div>
  );
}

function Distraction({ kind, onBait }: { kind: NonNullable<Hold['distraction']>['kind']; onBait: () => void }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (kind !== 'countdown') return;
    const t = setInterval(() => setN((x) => x - 1), 800);
    return () => clearInterval(t);
  }, [kind]);
  const [pos] = useState(() => ({ x: 10 + Math.random() * 60, y: 5 + Math.random() * 60 }));
  if (kind === 'bait') {
    return (
      <button
        onPointerDown={onBait}
        className="cp-pop absolute z-10 rounded-2xl bg-sun px-5 py-4 font-display text-lg font-black text-ink shadow-[0_0_60px] shadow-sun"
        style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
        data-testid="hd-bait"
      >
        TAP TO CLAIM 500 COINS
      </button>
    );
  }
  const text =
    kind === 'fake_end' ? 'TIME! YOU CAN LET GO 🎉' : kind === 'quake' ? 'EARTHQUAKE' : n > 0 ? `RELEASE IN ${n}…` : '…just kidding';
  return (
    <div className="cp-pop pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <p className="max-w-[90%] rounded-3xl bg-ink/85 px-6 py-5 text-center font-display text-3xl font-black text-paper backdrop-blur sm:text-5xl" data-testid="hd-distraction">
        {text}
      </p>
    </div>
  );
}

function Winners({ hd, youId }: { hd: Hold; youId?: string }) {
  const you = hd.winners.some((w) => w.id === youId);
  return (
    <div className="cp-pop text-center" data-testid="hd-winner">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">LAST FINGER ON THE BUTTON</p>
      <p className="mt-2 font-display text-4xl font-black sm:text-5xl">
        {you ? <span className="cp-iris">You won</span> : (hd.winners[0]?.n ?? 'Nobody')}
      </p>
      <p className="mt-2 text-sm text-mute">
        {hd.shared > 1 ? `${hd.shared} still holding at the time limit split the pot. ` : ''}Held {fmt(hd.endMs ?? 0)} s, out of {hd.entrants.toLocaleString('en-US')}.
      </p>
    </div>
  );
}
