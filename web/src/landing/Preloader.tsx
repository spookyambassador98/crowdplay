'use client';

import { useEffect, useRef, useState } from 'react';
import { scene, setTarget } from './sceneState';

const MIN_MS = 2_400;
const MIN_MS_REDUCED = 700;
const SAFETY_MS = 7_000;
const BANKS = 4;
const LAMPS = 12;

/**
 * Stand by: four banks of floodlight lamps strike one by one as real loading
 * (fonts, then the WebGL arena) completes. When the last lamp is on, the
 * shutters split and the arena's four towers switch on for real. A safety
 * timeout means nobody is ever stuck here.
 */
export function Preloader() {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'load' | 'exit' | 'done'>('load');
  const shown = useRef(0);
  const tcRef = useRef<HTMLSpanElement>(null);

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
      setTarget({ birth: 1, lights: 4 });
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
      if (tcRef.current) {
        const f = Math.floor(t / 40);
        const p2 = (n: number) => String(n).padStart(2, '0');
        tcRef.current.textContent = `00:00:${p2(Math.floor(f / 25) % 60)}:${p2(f % 25)}`;
      }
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
  const lit = Math.floor(progress * BANKS * LAMPS);
  return (
    <div className={`cpx-loader ${phase === 'exit' ? 'cpx-loader-exit' : ''}`} aria-live="polite" aria-label="Loading">
      <div className="cpx-shutter cpx-shutter-top" />
      <div className="cpx-shutter cpx-shutter-bottom" />
      <div className="cpx-loader-inner">
        <div className="cpx-banks" aria-hidden>
          {Array.from({ length: BANKS }, (_, b) => (
            <div key={b} className="cpx-bank">
              {Array.from({ length: LAMPS }, (_, l) => (
                <span key={l} className={b * LAMPS + l < lit ? 'cpx-lamp-on' : ''} />
              ))}
            </div>
          ))}
        </div>
        <p className="cpx-loader-title font-display">
          {progress < 1 ? 'STAND BY' : 'ON AIR'}
        </p>
        <p className="cpx-loader-meta font-mono">
          <span>
            <i className="cpx-rec" /> CROWDPLAY LIVE · <span ref={tcRef}>00:00:00:00</span>
          </span>
          <span>LIGHTS {Math.min(BANKS, Math.floor(progress * BANKS + 0.001))}/{BANKS} · {Math.round(progress * 100).toString().padStart(3, '0')}%</span>
        </p>
      </div>
    </div>
  );
}
