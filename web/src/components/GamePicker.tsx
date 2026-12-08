'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

/** The public rooms, one per game. LIVE runs every game in turn. */
export const GAMES = [
  { code: 'LIVE', title: 'The live show', rule: 'Every game in turn, the full show.', glyph: 'mix' },
  { code: 'SURVIVE', title: 'Last One Standing', rule: 'A thousand in. Half go out every stage.', glyph: 'survive' },
  { code: 'STEER', title: 'Crowd vs Host', rule: 'Vote left, up or right. The crowd steers one runner.', glyph: 'steer' },
  { code: 'HOLD', title: 'The Million Button', rule: 'Hold the button longer than everyone else.', glyph: 'hold' },
  { code: 'QUIZ', title: 'Quick quiz', rule: 'Fast questions and press‑first rounds.', glyph: 'quiz' },
] as const;

interface LobbyRoom {
  code: string;
  viewers: number;
  players: number;
  phase: string;
}

function Glyph({ kind, on }: { kind: (typeof GAMES)[number]['glyph']; on: boolean }) {
  const c = on ? 'var(--color-volt)' : 'currentColor';
  if (kind === 'survive')
    return (
      <svg viewBox="0 0 40 24" className="h-6 w-10" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => (
          <circle key={i} cx={4 + (i % 8) * 4.6} cy={4 + Math.floor(i / 8) * 8} r="1.6" fill={c} opacity={[3, 9, 14, 20].includes(i) ? 1 : 0.22} />
        ))}
      </svg>
    );
  if (kind === 'steer')
    return (
      <svg viewBox="0 0 40 24" className="h-6 w-10" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M11 12H3m3-3-3 3 3 3M20 20V4m-3 3 3-3 3 3M29 12h8m-3-3 3 3-3 3" />
      </svg>
    );
  if (kind === 'hold')
    return (
      <svg viewBox="0 0 40 24" className="h-6 w-10" aria-hidden>
        <ellipse cx="20" cy="16" rx="13" ry="5" fill="none" stroke={c} strokeWidth="1.6" opacity="0.6" />
        <ellipse cx="20" cy="12" rx="9" ry="4.5" fill={c} />
      </svg>
    );
  if (kind === 'quiz')
    return (
      <svg viewBox="0 0 40 24" className="h-6 w-10" aria-hidden>
        {['A', 'B', 'C', 'D'].map((l, i) => (
          <text key={l} x={5 + i * 10} y="16" textAnchor="middle" fontSize="11" fontWeight="700" fill={c} opacity={i === 1 ? 1 : 0.35} fontFamily="var(--font-mono)">
            {l}
          </text>
        ))}
      </svg>
    );
  return (
    <svg viewBox="0 0 40 24" className="h-6 w-10" aria-hidden>
      <circle cx="8" cy="12" r="4" fill="#ff3d7f" />
      <circle cx="20" cy="12" r="4" fill="#38e1ff" />
      <circle cx="32" cy="12" r="4" fill={on ? 'var(--color-volt)' : '#c8f000'} />
    </svg>
  );
}

/**
 * Pick what to play: one card per public room, with who is in it right now.
 * Picking a card switches the live connection to that room.
 */
export function GamePicker({ room }: { room: string }) {
  const [lobby, setLobby] = useState<Record<string, LobbyRoom>>({});
  const known = GAMES.some((g) => g.code === room);
  const list = useRef<HTMLUListElement>(null);

  // On phones the row scrolls sideways: bring the game you are in into view.
  useEffect(() => {
    const ul = list.current;
    const li = ul?.querySelector<HTMLElement>('[aria-current="page"]')?.parentElement;
    if (ul && li && ul.scrollWidth > ul.clientWidth) ul.scrollTo({ left: li.offsetLeft - 16, behavior: 'smooth' });
  }, [room]);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api<{ rooms: LobbyRoom[] }>('/api/lobby')
        .then((r) => !stop && setLobby(Object.fromEntries(r.rooms.map((x) => [x.code, x]))))
        .catch(() => {});
    load();
    const t = setInterval(load, 5_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  if (!known)
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-ink-2 px-5 py-3 font-mono text-[11px] tracking-wider text-mute">
        <span>
          PRIVATE ROOM <b className="text-paper">{room}</b>
        </span>
        <Link href="/play" className="text-paper underline underline-offset-4 hover:text-volt">
          BACK TO PUBLIC GAMES
        </Link>
      </div>
    );

  return (
    <nav aria-label="Pick a game" className="mb-6">
      <h2 className="mb-3 font-mono text-[11px] font-normal tracking-[0.3em] text-mute">PICK A GAME</h2>
      <ul ref={list} className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
        {GAMES.map((g) => {
          const on = g.code === room;
          const live = lobby[g.code];
          return (
            <li key={g.code} className="w-[62vw] shrink-0 snap-start sm:w-auto">
              <Link
                href={g.code === 'LIVE' ? '/play' : `/play?room=${g.code}`}
                scroll={false}
                aria-current={on ? 'page' : undefined}
                data-testid={`game-${g.code}`}
                className={`group flex h-full flex-col rounded-2xl border p-4 transition ${
                  on ? 'border-volt bg-volt/10 text-paper shadow-[0_0_40px_-12px_rgba(215,255,58,0.6)]' : 'border-line bg-ink-2 text-paper/80 hover:border-paper/40 hover:text-paper'
                }`}
              >
                <span className="flex items-center justify-between">
                  <Glyph kind={g.glyph} on={on} />
                  <span className="font-mono text-[10px] tracking-wider text-mute">
                    {live ? (
                      <>
                        <b className="text-paper">{live.players.toLocaleString('en-US')}</b> IN
                      </>
                    ) : (
                      g.code
                    )}
                  </span>
                </span>
                <span className="mt-3 font-display text-sm font-bold leading-tight">{g.title}</span>
                <span className="mt-1 text-xs leading-snug text-mute">{g.rule}</span>
                <span className={`mt-3 font-mono text-[10px] tracking-[0.2em] ${on ? 'text-volt' : 'text-paper/50 group-hover:text-paper'}`}>
                  {on ? '● PLAYING' : 'PLAY ▸'}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
