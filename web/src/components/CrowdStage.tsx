'use client';

import { useEffect, useState } from 'react';
import type { Crowd, LiveState } from '@/lib/useLive';

const DIRS: { d: -1 | 0 | 1; label: string; key: string }[] = [
  { d: -1, label: '←', key: 'LEFT' },
  { d: 0, label: '●', key: 'STAY' },
  { d: 1, label: '→', key: 'RIGHT' },
];

function useCountdown(until: number | null): number {
  const [left, setLeft] = useState(() => (until ? Math.max(0, until - Date.now()) : 0));
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setLeft(Math.max(0, until - Date.now())), 100);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

export function CrowdStage({ state, onVote }: { state: LiveState; onVote: (d: -1 | 0 | 1) => void }) {
  const cr = state.cr!;
  const tally = state.lb?.cr?.tally ?? cr.last?.tally ?? [0, 0, 0];
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (!cr.last?.hit) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 600);
    return () => clearTimeout(t);
  }, [cr.last?.key, cr.last?.hit]);

  useEffect(() => {
    if (cr.phase !== 'vote') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') onVote(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') onVote(1);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'Space') onVote(0);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cr.phase, onVote]);

  return (
    <div className={`relative flex min-h-[500px] flex-col sm:min-h-[396px] ${shake ? 'cp-shake' : ''}`} data-testid="crowd" data-cr-phase={cr.phase}>
      <div className="flex items-center justify-between font-mono text-[11px] tracking-wider text-mute">
        <span>
          CROWD <span className="text-volt">vs</span> HOST · STEP {cr.view.step}/{cr.steps}
        </span>
        <span className="flex items-center gap-3">
          <span aria-label={`${cr.view.lives} lives`} data-testid="cr-lives">
            {Array.from({ length: cr.livesMax }, (_, i) => (
              <span key={i} className={`text-sm ${i < cr.view.lives ? 'text-hot' : 'text-paper/20'}`}>
                ♥
              </span>
            ))}
          </span>
          <span className="text-sun">◉ {cr.view.coins}</span>
        </span>
      </div>
      <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_220px]">
        <Course cr={cr} />
        <div className="flex flex-col">
          {cr.phase === 'intro' && <Intro cr={cr} />}
          {(cr.phase === 'vote' || cr.phase === 'move') && <Vote cr={cr} tally={tally} onVote={onVote} />}
          {cr.phase === 'end' && <End cr={cr} />}
        </div>
      </div>
      <p className="mt-auto pt-3 text-center font-mono text-[11px] text-mute">
        Everyone steers the same runner. The host drops walls where the crowd is leaning. {cr.sims > 0 && `${cr.sims.toLocaleString('en-US')} simulated voters “(sim)” are in the tally.`}
      </p>
    </div>
  );
}

function Course({ cr }: { cr: Crowd }) {
  const lanes = cr.lanes;
  // Top row is the farthest; the runner sits on the bottom row.
  const rows = [...cr.view.rows].reverse();
  const pad = Math.max(0, 4 - rows.length);
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-ink/70 p-2" data-testid="cr-course">
      <div className="grid gap-1.5">
        {Array.from({ length: pad }, (_, i) => (
          <div key={`pad${i}`} className="grid h-12 place-items-center rounded-lg border border-dashed border-volt/40 font-mono text-[10px] tracking-[0.3em] text-volt sm:h-14">
            FINISH
          </div>
        ))}
        {rows.map((row) => (
          <div key={row.r} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${lanes}, 1fr)` }}>
            {row.cells.map((c, l) => {
              const host = row.host.includes(l);
              const fresh = cr.trap && cr.trap.row === row.r && cr.trap.lane === l;
              return (
                <div
                  key={`${row.r}-${l}`}
                  className={`grid h-12 place-items-center rounded-lg sm:h-14 ${
                    c === 1 ? (host ? 'bg-hot/85' : 'border border-paper/25 bg-paper/15 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgba(244,241,234,0.08)_6px_12px)]') : 'bg-ink-2'
                  } ${fresh ? 'cp-pop' : ''}`}
                >
                  {c === 1 && host && <span className="font-mono text-[9px] font-bold tracking-widest text-ink/80">HOST</span>}
                  {c === 2 && <span className="h-4 w-4 rounded-full bg-sun shadow-[0_0_16px] shadow-sun" />}
                </div>
              );
            })}
          </div>
        ))}
        <div className="relative h-14 sm:h-16">
          <div className="absolute inset-0 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${lanes}, 1fr)` }}>
            {Array.from({ length: lanes }, (_, l) => (
              <div key={l} className="rounded-lg border border-line/60" />
            ))}
          </div>
          <div
            className="absolute top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-volt font-display text-lg font-black text-ink shadow-[0_0_40px] shadow-volt transition-[left] duration-500 ease-out sm:h-12 sm:w-12"
            style={{ left: `${((cr.view.lane + 0.5) / lanes) * 100}%` }}
            data-testid="cr-runner"
            data-lane={cr.view.lane}
          >
            {cr.last?.hit && cr.phase === 'move' ? '✕' : '◆'}
          </div>
        </div>
      </div>
    </div>
  );
}

function Intro({ cr }: { cr: Crowd }) {
  const left = useCountdown(cr.startsAt);
  return (
    <div className="cp-rise my-auto">
      <p className="font-display text-2xl font-black">
        Steer it <span className="font-serif font-normal italic cp-iris">together</span>
      </p>
      <p className="mt-2 text-sm text-mute">Every beat, vote left, stay or right. The biggest side moves the runner. Three walls and the host wins.</p>
      <p className="mt-3 font-mono text-sm">STARTS IN {Math.ceil(left / 1000)}</p>
    </div>
  );
}

function Vote({ cr, tally, onVote }: { cr: Crowd; tally: [number, number, number]; onVote: (d: -1 | 0 | 1) => void }) {
  const left = useCountdown(cr.voteEndsAt);
  const total = Math.max(1, tally[0] + tally[1] + tally[2]);
  const voting = cr.phase === 'vote';
  const won = cr.phase === 'move' ? cr.last?.dir : null;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-baseline justify-between font-mono text-[11px] text-mute">
        <span>{voting ? 'VOTE NOW' : cr.last?.hit ? <span className="text-hot">WALL! −1 LIFE</span> : cr.last?.coin ? <span className="text-sun">COIN!</span> : 'MOVED'}</span>
        <span data-testid="cr-votes">{total.toLocaleString('en-US')} votes</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-3">
        {voting && <div className="h-full bg-volt transition-[width] duration-100" style={{ width: `${(left / 1700) * 100}%` }} />}
      </div>
      <div className="mt-3 grid flex-1 grid-cols-3 gap-2">
        {DIRS.map(({ d, label, key }, i) => {
          const pct = Math.round((tally[i] / total) * 100);
          const mine = cr.myVote === d;
          return (
            <button
              key={d}
              disabled={!voting}
              onPointerDown={() => voting && onVote(d)}
              data-testid={`cr-vote-${key.toLowerCase()}`}
              className={`relative flex min-h-28 flex-col items-center justify-end overflow-hidden rounded-2xl border pb-2 transition active:scale-95 ${
                mine ? 'border-paper' : 'border-line'
              } ${won === d ? 'ring-2 ring-volt' : ''}`}
            >
              <span className="absolute inset-x-0 bottom-0 bg-volt/25 transition-[height] duration-150" style={{ height: `${pct}%` }} />
              <span className="relative font-display text-3xl font-black">{label}</span>
              <span className="relative font-mono text-[10px] text-mute">
                {key} · {pct}%
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center font-mono text-[10px] text-mute">← / → / ↓ on a keyboard</p>
    </div>
  );
}

function End({ cr }: { cr: Crowd }) {
  const crowd = cr.winner === 'crowd';
  return (
    <div className="cp-pop my-auto text-center" data-testid="cr-winner">
      <p className="font-mono text-xs tracking-[0.3em] text-mute">{crowd ? 'FINISH LINE' : 'OUT OF LIVES'}</p>
      <p className={`mt-2 font-display text-4xl font-black ${crowd ? 'text-volt' : 'text-hot'}`}>{crowd ? 'Crowd wins' : 'Host wins'}</p>
      {cr.end && (
        <p className="mt-2 text-sm text-mute">
          {cr.end.coins} coins grabbed · {cr.end.traps} host walls dodged or hit
        </p>
      )}
      {cr.agreed !== null && <p className="mt-2 text-sm">You voted with the crowd {cr.agreed} times.</p>}
    </div>
  );
}
