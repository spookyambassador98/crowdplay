'use client';

import { useEffect, useRef, useState } from 'react';
import { scene, setTarget } from './sceneState';

const MIN_MS = 2_400;
const MIN_MS_REDUCED = 700;
const SAFETY_MS = 7_000;

/**
 * The page loads around the Button: a ring of light closes round it as real
 * loading (fonts, then the WebGL scene) completes. At 100% the button is
 * pressed, a shockwave runs out across the floor and the page is handed over.
 * A safety timeout means nobody is ever stuck here.
 */
export function Preloader() {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'load' | 'exit' | 'done'>('load');
  const shown = useRef(0);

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
      setTarget({ press: 1, load: 1 });
      scene.shock++;
      setTimeout(() => setTarget({ press: 0 }), 220);
      document.documentElement.classList.remove('cpx-locked');
      document.documentElement.classList.add('cpx-ready');
      window.dispatchEvent(new Event('cp:ready'));
      setTimeout(() => setPhase('done'), 900);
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
      setTarget({ load: shown.current });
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
  return (
    <div className={`cpx-loader ${phase === 'exit' ? 'cpx-loader-exit' : ''}`} aria-live="polite" aria-label="Loading">
      <p className="cpx-loader-top font-mono">
        <span>CROWDPLAY</span>
        <span>ONE BUTTON · A MILLION THUMBS</span>
      </p>
      <p className="cpx-loader-count font-display tabular-nums">{Math.round(progress * 100)}</p>
      <p className="cpx-loader-hint font-mono">{progress < 1 ? 'LOADING THE ROOM' : 'PRESS'}</p>
    </div>
  );
}
