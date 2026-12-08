'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { setScreen, setTarget } from './sceneState';

/**
 * A local, single-player taste of the Million Button: hold, and the stadium
 * glows with you. After four seconds the "host" tries a fake time's-up.
 */
export function HoldToy() {
  const [holding, setHolding] = useState(false);
  const [ms, setMs] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [bait, setBait] = useState(false);
  const startRef = useRef(0);
  const holdingRef = useRef(false);

  useEffect(() => {
    if (!holding) return;
    let raf = 0;
    const tick = () => {
      const t = performance.now() - startRef.current;
      setMs(t);
      setBait(t > 4_000 && t < 6_500);
      setTarget({ pulse: Math.min(1, 0.35 + t / 12_000) });
      setScreen({ big: `${(t / 1000).toFixed(1)} S`, sub: t > 4_000 && t < 6_500 ? 'TIME! YOU CAN LET GO' : 'DON’T LET GO' });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [holding]);

  useEffect(() => {
    const up = () => {
      if (!holdingRef.current) return;
      holdingRef.current = false;
      setHolding(false);
      setBait(false);
      setTarget({ pulse: 0 });
      const t = performance.now() - startRef.current;
      setScreen({ big: `${(t / 1000).toFixed(1)} S`, sub: 'YOU LET GO · NOW TRY IT AGAINST EVERYONE' });
      setBest((b) => (b === null || t > b ? t : b));
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    return () => {
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('blur', up);
    };
  }, []);

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    startRef.current = performance.now();
    holdingRef.current = true;
    setMs(0);
    setHolding(true);
  };

  return (
    <div className="relative flex flex-col items-center">
      <button
        onPointerDown={down}
        onContextMenu={(e) => e.preventDefault()}
        data-cursor="Hold"
        className={`cpx-bigbutton touch-none select-none font-display font-black ${holding ? 'cpx-bigbutton-on' : ''}`}
        aria-label="Press and hold"
      >
        <span className="text-4xl tabular-nums sm:text-5xl">{(ms / 1000).toFixed(1)}</span>
        <span className="mt-1 font-mono text-[10px] font-normal tracking-[0.3em]">{holding ? 'DON’T LET GO' : 'PRESS & HOLD'}</span>
      </button>
      <p className={`cpx-bait font-display ${bait ? 'cpx-bait-on' : ''}`} aria-live="polite">
        {bait ? 'TIME! YOU CAN LET GO 🎉' : ''}
      </p>
      <p className="mt-6 h-5 font-mono text-[11px] tracking-[0.2em] text-mute">
        {best !== null && !holding && (
          <>
            YOU HELD {(best / 1000).toFixed(1)} S ·{' '}
            <Link href="/play" className="text-paper underline underline-offset-4" data-cursor="Play">
              NOW AGAINST EVERYONE
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
