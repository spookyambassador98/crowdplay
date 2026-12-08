'use client';

import { useLayoutEffect, useRef } from 'react';
import type { Leaderboard as Lb } from '@/lib/useLive';

/** Top-10 list that animates rank changes with FLIP transforms. */
export function Leaderboard({ lb, youId, compact = false }: { lb: Lb | null; youId?: string; compact?: boolean }) {
  const listRef = useRef<HTMLOListElement>(null);
  const prev = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const listTop = list.getBoundingClientRect().top;
    const next = new Map<string, number>();
    for (const el of Array.from(list.children) as HTMLElement[]) {
      const id = el.dataset.id!;
      const top = el.offsetTop; // layout position inside the list (the list is positioned), ignores transforms
      // Offset of a still-running animation, so a new move starts where the row is drawn now.
      const running = el.getBoundingClientRect().top - listTop - top;
      el.getAnimations().forEach((a) => a.cancel());
      next.set(id, top);
      const prevTop = prev.current.get(id);
      const before = prevTop === undefined ? undefined : prevTop + running;
      if (before !== undefined && Math.abs(before - top) > 0.5 && !reduced) {
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], {
          duration: 300,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
      }
    }
    prev.current = next;
  }, [lb?.v]);

  const top = lb?.top ?? [];
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-display text-xs font-bold tracking-[0.2em] text-mute">LIVE LEADERBOARD</h2>
        <span className="font-mono text-[11px] text-mute" data-testid="lb-players">
          {lb ? lb.players.toLocaleString('en-US') : '—'} players
        </span>
      </div>
      {top.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-4 text-sm text-mute">Scores appear after the first answer.</p>
      ) : (
        <ol ref={listRef} className="relative space-y-1.5" data-testid="leaderboard">
          {top.slice(0, compact ? 5 : 10).map((row, i) => {
            const you = row.id === youId;
            return (
              <li
                key={row.id}
                data-id={row.id}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${
                  you ? 'bg-volt text-ink' : i < 3 ? 'bg-ink-3' : 'bg-ink-2'
                }`}
              >
                <span className={`w-6 font-mono text-xs ${you ? 'text-ink' : i < 3 ? 'text-volt' : 'text-mute'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {row.b && <span className="mr-1">{row.b}</span>}
                  {row.n}
                  {you && <span className="ml-1 font-mono text-[10px]">(you)</span>}
                </span>
                <span className="font-mono text-xs tabular-nums">{row.s.toLocaleString('en-US')}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
