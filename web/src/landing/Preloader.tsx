'use client';

import { useEffect, useRef, useState } from 'react';
import { scene, setTarget } from './sceneState';

const MIN_MS = 2_400;
const MIN_MS_REDUCED = 700;
const SAFETY_MS = 7_000;
const GOAL = 1_000_000;

/**
 * The count of the crowd, tied to real loading: fonts, then the WebGL scene.
 * One point becomes a grid of 256 as progress goes 0 → 100, the counter runs
 * 1 → 1,000,000, then the shutters split and the stadium is born from the
 * same point. A safety timeout means nobody is ever stuck here.
 */
export function Preloader() {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'load' | 'exit' | 'done'>('load');
  const shown = useRef(0);
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const min = reduced ? MIN_MS_REDUCED : MIN_MS;
    let fonts = false;
    let sceneReady = scene.ready;
    document.documentElement.classList.add('cpx-locked');
    document.fonts?.ready.then(() => (fonts = true));
    const onScene = () => (sceneReady = true);
    window.addEventListener('cp:scene', onScene);

    let raf = 0;
    let lastPct = -1;
    let exited = false;
    const exit = () => {
      if (exited) return;
      exited = true;
      setPhase('exit');
      setTarget({ birth: 1 });
      document.documentElement.classList.remove('cpx-locked');
      document.documentElement.classList.add('cpx-ready');
      window.dispatchEvent(new Event('cp:ready'));
      setTimeout(() => setPhase('done'), 1_300);
    };
    const tick = (now: number) => {
      const t = now - start;
      // Real readiness caps how far the bar may go; time paces it so it never jumps.
      const cap = 0.25 + (fonts ? 0.3 : 0) + (sceneReady ? 0.45 : 0);
      const paced = Math.min(1, t / min);
      const goal = Math.min(cap, paced);
      shown.current += (goal - shown.current) * 0.12;
      if (goal >= 1 && shown.current > 0.995) shown.current = 1;
      const pct = Math.round(shown.current * 100) / 100;
      if (pct !== lastPct) {
        lastPct = pct;
        setProgress(pct);
      }
      if (countRef.current) countRef.current.textContent = Math.max(1, Math.round(GOAL ** shown.current)).toLocaleString('en-US');
      if (shown.current >= 1) {
        setTimeout(exit, 250);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const safety = setTimeout(exit, SAFETY_MS);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(safety);
      window.removeEventListener('cp:scene', onScene);
      document.documentElement.classList.remove('cpx-locked');
    };
  }, []);

  if (phase === 'done') return null;
  // 1, 4, 16, 64, 256 dots as progress climbs.
  const level = Math.min(4, Math.floor(progress * 5));
  const side = 2 ** level;
  return (
    <div className={`cpx-loader ${phase === 'exit' ? 'cpx-loader-exit' : ''}`} aria-live="polite" aria-label="Loading">
      <div className="cpx-shutter cpx-shutter-top" />
      <div className="cpx-shutter cpx-shutter-bottom" />
      <div className="cpx-loader-inner">
        <div className="cpx-loader-grid" style={{ gridTemplateColumns: `repeat(${side}, 1fr)` }}>
          {Array.from({ length: side * side }, (_, i) => (
            <span key={`${side}-${i}`} style={{ animationDelay: `${(i % 17) * 18}ms` }} />
          ))}
        </div>
        <p className="cpx-loader-count font-display">
          <span ref={countRef}>1</span>
        </p>
        <p className="cpx-loader-meta font-mono">
          <span>THUMBS IN THE ROOM</span>
          <span>{Math.round(progress * 100).toString().padStart(3, '0')}%</span>
        </p>
      </div>
    </div>
  );
}
