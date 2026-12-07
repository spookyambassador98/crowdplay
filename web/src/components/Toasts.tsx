'use client';

import { useEffect } from 'react';
import type { Achievement } from '@/lib/api';

export function Toasts({ toasts, dismiss }: { toasts: (Achievement & { key: number })[]; dismiss: (k: number) => void }) {
  useEffect(() => {
    if (!toasts.length) return;
    const t = setTimeout(() => dismiss(toasts[0].key), 3800);
    return () => clearTimeout(t);
  }, [toasts, dismiss]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.slice(0, 3).map((t) => (
        <div
          key={t.key}
          className="cp-pop pointer-events-auto flex items-center gap-3 rounded-2xl border border-volt/40 bg-ink-2/95 px-4 py-3 shadow-[0_0_40px_-10px] shadow-volt backdrop-blur"
          data-testid="toast"
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-volt font-display text-sm font-black text-ink">★</span>
          <div>
            <p className="font-mono text-[10px] tracking-widest text-volt">ACHIEVEMENT UNLOCKED</p>
            <p className="text-sm font-semibold">{t.title}</p>
            <p className="text-xs text-mute">{t.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
