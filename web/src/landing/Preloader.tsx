'use client';

import { useEffect, useRef, useState } from 'react';
import { scene, setTarget } from './sceneState';

const MIN_MS = 2_400;
const MIN_MS_REDUCED = 700;
/** Past this the ring is closed whatever is still loading, so nobody waits forever. */
const SAFETY_MS = 7_000;

type Phase = 'load' | 'ready' | 'exit' | 'done';

/**
 * The page starts as one big Button. A ring of light closes round it as real
 * loading (fonts, then the WebGL scene) completes; then it waits for you. Press
 * it (click, tap, Enter, Space, or just try to scroll) and the button goes down,
 * light bursts out of it and the site flies out of the button in depth: every
 * layer of the first screen comes out of the cap, from far behind the screen,
 * tilted, and settles in place while the button slides aside.
 */
export function Preloader() {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<Phase>('load');
  const shown = useRef(0);
  const enterRef = useRef<() => void>(() => {});

  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const min = reduced ? MIN_MS_REDUCED : MIN_MS;
    let fonts = false;
    let sceneReady = scene.ready;
    const root = document.documentElement;
    root.classList.remove('cpx-ready', 'cpx-in');
    root.classList.add('cpx-locked');
    setTarget({ x: 0, zoom: 1, split: 0, glow: 0 });
    document.fonts?.ready.then(() => (fonts = true));
    const onScene = () => (sceneReady = true);
    window.addEventListener('cp:scene', onScene);

    let raf = 0;
    let lastPct = -1;
    let ready = false;
    let entered = false;
    let forced = false;
    const timers: number[] = [];

    /** The intro: hero layers fly out of the button (screen centre) in depth. */
    const intro = async () => {
      const hero = document.getElementById('cp-hero');
      const layers = hero ? Array.from(hero.querySelectorAll<HTMLElement>('[data-intro]')) : [];
      if (!hero || !layers.length) return;
      const { gsap } = await import('gsap');
      if (reduced) {
        gsap.fromTo(layers, { opacity: 0 }, { opacity: 1, duration: 0.6, stagger: 0.08, clearProps: 'opacity' });
        return;
      }
      const cx = innerWidth / 2;
      const cy = innerHeight * 0.52;
      hero.style.perspective = '1100px';
      hero.style.perspectiveOrigin = `${cx}px ${cy}px`;
      const tl = gsap.timeline({
        onComplete: () => {
          hero.style.perspective = '';
          hero.style.perspectiveOrigin = '';
        },
      });
      layers.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const dx = cx - (r.left + r.width / 2);
        const dy = cy - (r.top + r.height / 2);
        tl.fromTo(
          el,
          { x: dx, y: dy, z: -2600 - i * 500, rotationX: 62, rotationY: (i % 2 ? -1 : 1) * 18, scale: 0.35, opacity: 0, filter: 'blur(14px)' },
          {
            x: 0, y: 0, z: 0, rotationX: 0, rotationY: 0, scale: 1, opacity: 1, filter: 'blur(0px)',
            duration: 1.9, ease: 'power3.out', clearProps: 'transform,opacity,filter',
          },
          0.22 + i * 0.14,
        );
      });
    };

    const enter = () => {
      if (!ready || entered) return;
      entered = true;
      setPhase('exit');
      // The press: cap goes down, light bursts, one shockwave across the floor.
      setTarget({ press: 1, load: 1, glow: 1, pulse: 0 });
      scene.shock++;
      timers.push(window.setTimeout(() => setTarget({ press: 0, glow: 0 }), 260));
      root.classList.remove('cpx-locked');
      root.classList.add('cpx-ready', 'cpx-in');
      intro();
      // LandingMotion takes over the button (slides it beside the headline).
      timers.push(window.setTimeout(() => window.dispatchEvent(new Event('cp:ready')), 420));
      timers.push(window.setTimeout(() => setPhase('done'), 1600));
    };
    enterRef.current = enter;

    const becomeReady = () => {
      if (ready) return;
      ready = true;
      setPhase('ready');
      setTarget({ load: 1 });
    };

    const tick = (now: number) => {
      const t = now - start;
      // Real readiness caps how far the ring may close; time paces it so it never jumps.
      const cap = forced ? 1 : 0.25 + (fonts ? 0.3 : 0) + (sceneReady ? 0.45 : 0);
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
        becomeReady();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    timers.push(window.setTimeout(() => (forced = true), SAFETY_MS));

    // Trying to scroll or pressing a key counts as pressing the button.
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab') return;
      if (ready && !entered) {
        e.preventDefault();
        enter();
      }
    };
    const onWheel = () => enter();
    addEventListener('keydown', onKey);
    addEventListener('wheel', onWheel, { passive: true });
    addEventListener('touchmove', onWheel, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      window.removeEventListener('cp:scene', onScene);
      removeEventListener('keydown', onKey);
      removeEventListener('wheel', onWheel);
      removeEventListener('touchmove', onWheel);
      root.classList.remove('cpx-locked');
    };
  }, []);

  if (phase === 'done') return null;
  const isReady = phase === 'ready';
  return (
    <div className={`cpx-loader ${isReady ? 'cpx-loader-ready' : ''} ${phase === 'exit' ? 'cpx-loader-exit' : ''}`}>
      <p className="cpx-loader-top font-mono">
        <span>CROWDPLAY</span>
        <span>ONE BUTTON · A MILLION THUMBS</span>
      </p>
      <button
        type="button"
        className="cpx-press"
        data-testid="press"
        aria-label={isReady ? 'Press the button to enter' : 'Loading'}
        disabled={!isReady}
        onClick={() => enterRef.current()}
        onPointerEnter={() => isReady && setTarget({ pulse: 0.3 })}
        onPointerLeave={() => setTarget({ pulse: 0 })}
      />
      <span className="cpx-flash" aria-hidden />
      <p className="cpx-loader-count font-display tabular-nums" aria-live="polite">{Math.round(progress * 100)}</p>
      <p className="cpx-loader-hint font-mono">{isReady ? 'PRESS THE BUTTON' : 'LOADING THE ROOM'}</p>
    </div>
  );
}
