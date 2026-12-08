'use client';

import { useEffect } from 'react';
import { setTarget } from '@/landing/sceneState';

const fmt = (n: number) => n.toLocaleString('en-US');
const count = (detail: string) => window.dispatchEvent(new CustomEvent('cp:count', { detail }));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/**
 * The landing page's choreography. Scroll only writes targets for the one
 * object on the page, the Button: where it sits, whether it is one button or
 * 1,000, how many are lit, which way they lean. The WebGL loop damps toward
 * them. Starts when the preloader hands over; ScrollTriggers are created in
 * page order, because pinned sections push everything below them down.
 */
export function LandingMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const still = () => setTarget({ x: 0.86, zoom: 0.84 });
      window.addEventListener('cp:ready', still, { once: true });
      return () => window.removeEventListener('cp:ready', still);
    }
    let cleanup = () => {};
    let cancelled = false;

    const start = async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
        import('lenis'),
      ]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.config({ ignoreMobileResize: true });
      const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9 });
      lenis.on('scroll', ScrollTrigger.update);
      // 4D scrolling: speed bends the scene (lens, roll, the fourth axis) and the type.
      const root = document.documentElement;
      let vel = 0;
      lenis.on('scroll', (l: { velocity: number }) => {
        vel = Math.max(-1, Math.min(1, l.velocity / 45));
      });
      let shownV = 0;
      const warpTick = () => {
        vel *= 0.9;
        shownV += (vel - shownV) * 0.18;
        if (Math.abs(shownV) < 0.001) shownV = 0;
        setTarget({ warp: shownV });
        root.style.setProperty('--cpx-v', shownV.toFixed(3));
      };
      gsap.ticker.add(warpTick);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      const mobile = matchMedia('(max-width: 640px)').matches;

      /** Scrubbed span: `fn(p)` with p 0..1 while `sel` moves from start to end. */
      const span = (sel: string, start: string, end: string, fn: (p: number) => void) =>
        ScrollTrigger.create({ trigger: sel, start, end, scrub: true, onUpdate: (st) => fn(st.progress) });

      const ctx = gsap.context(() => {
        // 00 · one button, off to the right of the headline.
        const heroZoom = mobile ? 0.7 : 0.84;
        setTarget({ x: 0.86, zoom: heroZoom, split: 0, glow: 0 });
        gsap.utils.toArray<HTMLElement>('[data-ignite]').forEach((el) => {
          gsap.fromTo(
            el.querySelectorAll('span[data-w]'),
            { opacity: 0.12, filter: 'blur(6px)' },
            {
              opacity: 1,
              filter: 'blur(0px)',
              stagger: 0.08,
              ease: 'none',
              scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 50%', scrub: true },
            },
          );
        });

        // 01 · Last One Standing: the button breaks into a thousand, then half go dark per stage.
        span('#cp-survive', 'top bottom', 'top top', (p) => setTarget({ hyper: 0, split: p, x: mix(0.86, 0, p), zoom: mix(heroZoom, 1, p), lit: 1, vote: 0, twist: 0 }));
        const sCount = document.getElementById('cp-survive-count')!;
        const sStage = document.getElementById('cp-survive-stage')!;
        const sBar = document.getElementById('cp-survive-bar')!;
        let lastStage = -1;
        ScrollTrigger.create({
          trigger: '#cp-survive',
          start: 'top top',
          end: '+=250%',
          pin: true,
          scrub: true,
          snap: { snapTo: 1 / 10, duration: { min: 0.15, max: 0.4 }, ease: 'power2.inOut' },
          onUpdate: (st) => {
            const stage = Math.min(10, Math.round(st.progress * 10));
            sBar.style.transform = `scaleX(${st.progress})`;
            if (stage === lastStage) return;
            lastStage = stage;
            const left = Math.max(1, Math.round(1000 * 0.5 ** stage));
            sCount.textContent = fmt(left);
            sStage.textContent = stage === 0 ? 'STAGE 0 · EVERYONE IN' : stage === 10 ? 'STAGE 10 · ONE LEFT STANDING' : `STAGE ${stage} · ${fmt(left)} LEFT`;
            setTarget({ lit: left / 1000 });
            count(fmt(left));
          },
          onLeaveBack: () => {
            lastStage = -1;
            setTarget({ lit: 1 });
            count('1,000,000');
          },
        });

        // 02 · Crowd vs Host: everyone back on, the field leans with the vote.
        span('#cp-crowd', 'top bottom', 'top 30%', (p) => setTarget({ lit: mix(0.001, 1, p), vote: p, split: 1, x: 0, hyper: Math.sin(p * Math.PI) }));
        ScrollTrigger.create({ trigger: '#cp-crowd', start: 'top 75%', onEnter: () => count('1,000,000') });
        const fills = gsap.utils.toArray<HTMLElement>('[data-vote]');
        span('#cp-crowd', 'top top', 'bottom bottom', (p) => {
          const t = Math.sin(p * Math.PI * 2) * 0.8;
          setTarget({ twist: t });
          const shares = [0.34 - t * 0.28, 0, 0.34 + t * 0.28];
          shares[1] = 1 - shares[0] - shares[2];
          const max = Math.max(...shares);
          fills.forEach((f, i) => {
            f.style.transform = `scaleY(${shares[i] / max})`;
            f.dataset.lead = shares[i] === max ? '1' : '0';
          });
        });

        // 03 · The Million Button: the thousand gather back into one.
        span('#cp-hold', 'top bottom', 'top 25%', (p) => setTarget({ split: 1 - p, vote: 1 - p, twist: 0, x: mix(0, 0.74, p), lit: 1, hyper: 0 }));

        // 04 · Built to hold: the button steps back, small, behind the numbers.
        // The thousand come back as one 4D figure turning round the numbers.
        span('#cp-ring', 'top bottom', 'top top', (p) => setTarget({ x: mix(0.74, 0, p), zoom: mix(1, 0.6, p), hyper: p }));
        const orbit = document.querySelector<HTMLElement>('.cpx-orbit');
        const cards = gsap.utils.toArray<HTMLElement>('.cpx-card');
        const data: { v: string; detail: string }[] = JSON.parse(document.getElementById('cp-ring-data')?.textContent || '[]');
        const n = cards.length;
        if (orbit && n > 1) {
          const step = 360 / n;
          const rN = document.getElementById('cp-ring-n');
          const rD = document.getElementById('cp-ring-detail');
          let active = -1;
          const place = (p: number) => {
            const rot = p * (n - 1) * step;
            orbit.style.transform = `translateZ(calc(var(--cpx-r) * -1)) rotateY(${-rot}deg)`;
            cards.forEach((c, i) => {
              const a = Math.abs(((((i * step - rot) % 360) + 540) % 360) - 180);
              c.style.opacity = a > 110 ? '0' : String(1 - (a / 110) * 0.75);
              c.dataset.front = a < step / 2 ? '1' : '0';
            });
            const idx = Math.round(p * (n - 1));
            if (idx !== active) {
              active = idx;
              if (rN) rN.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
              if (rD) rD.textContent = data[idx]?.detail ?? '';
            }
          };
          place(0);
          ScrollTrigger.create({
            trigger: '#cp-ring',
            start: 'top top',
            end: `+=${mobile ? 220 : 300}%`,
            pin: true,
            scrub: true,
            snap: { snapTo: 1 / (n - 1), duration: { min: 0.2, max: 0.5 }, ease: 'power2.inOut' },
            onUpdate: (st) => place(st.progress),
          });
        }

        // 05 · Your turn: one button, centre stage, lit up.
        span('#cp-finale', 'top bottom', 'center center', (p) => setTarget({ zoom: mix(0.6, mobile ? 0.8 : 0.9, p), glow: p, x: 0, hyper: 1 - p }));
      });

      ScrollTrigger.sort();
      requestAnimationFrame(() => ScrollTrigger.refresh());

      cleanup = () => {
        ctx.revert();
        gsap.ticker.remove(tick);
        gsap.ticker.remove(warpTick);
        root.style.removeProperty('--cpx-v');
        lenis.destroy();
      };
    };

    window.addEventListener('cp:ready', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('cp:ready', start);
      cleanup();
    };
  }, []);
  return null;
}
