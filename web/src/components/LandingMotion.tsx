'use client';

import { useEffect } from 'react';
import { setScreen, setTarget } from '@/landing/sceneState';

const fmt = (n: number) => n.toLocaleString('en-US');
const count = (detail: string) => window.dispatchEvent(new CustomEvent('cp:count', { detail }));

/**
 * The landing page's choreography, filmed like a broadcast. Scroll only writes
 * targets: the crane camera's place on its path (`cam`), the arena's effects
 * and what the host's big screen shows. The WebGL loop damps toward them.
 * Starts when the preloader hands over; ScrollTriggers are created in page
 * order, because pinned sections push everything below them down.
 */
export function LandingMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      const mobile = matchMedia('(max-width: 640px)').matches;

      /** The crane flies from shot i-1 to shot i while `sel` scrolls in. */
      const crane = (sel: string, i: number, end = 'top top') =>
        ScrollTrigger.create({
          trigger: sel,
          start: 'top bottom',
          end,
          scrub: true,
          onUpdate: (st) => setTarget({ cam: i - 1 + st.progress }),
        });
      /** While `sel` holds the middle of the screen, the big screen shows this. */
      const onAir = (sel: string, show: Parameters<typeof setScreen>[0], extra?: () => void) =>
        ScrollTrigger.create({
          trigger: sel,
          start: 'top 50%',
          end: 'bottom 50%',
          onToggle: (st) => {
            if (!st.isActive) return;
            setScreen(show);
            extra?.();
          },
        });

      const ctx = gsap.context(() => {
        // 00 · aerial: the arena from the sky.
        onAir('#cp-hero', { kicker: 'CROWDPLAY LIVE', big: 'ONE HOST', sub: 'A MILLION THUMBS · SAME SECOND' }, () => setTarget({ cam: 0 }));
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

        // 01 · Last One Standing: crane down over the stands; sectors go dark, half each stage.
        crane('#cp-survive', 1);
        const sCount = document.getElementById('cp-survive-count')!;
        const sStage = document.getElementById('cp-survive-stage')!;
        const sBar = document.getElementById('cp-survive-bar')!;
        let lastStage = -1;
        const survive = (stage: number) => {
          const left = Math.max(1, Math.round(1000 * 0.5 ** stage));
          const label = stage === 0 ? 'STAGE 0 · EVERYONE IN' : stage === 10 ? 'STAGE 10 · ONE LEFT STANDING' : `STAGE ${stage} · ${fmt(left)} LEFT`;
          sCount.textContent = fmt(left);
          sStage.textContent = label;
          setTarget({ lit: Math.max(0.0015, 0.5 ** stage) });
          setScreen({ kicker: 'LAST ONE STANDING', big: fmt(left), sub: label });
          count(fmt(left));
        };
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
            survive(stage);
          },
          onEnter: () => setTarget({ hue: 0, twist: 0 }),
          onLeaveBack: () => {
            lastStage = -1;
            setTarget({ lit: 1 });
            count('1,000,000');
          },
        });

        // 02 · Crowd vs Host: down on the field behind the runner; the vote steers it.
        crane('#cp-crowd', 2);
        ScrollTrigger.create({
          trigger: '#cp-crowd',
          start: 'top 75%',
          onEnter: () => {
            setTarget({ lit: 1, hue: 0.3 });
            count('1,000,000');
          },
          onLeaveBack: () => setTarget({ hue: 0 }),
        });
        const fills = gsap.utils.toArray<HTMLElement>('[data-vote]');
        const arrows = ['←', '↑', '→'];
        ScrollTrigger.create({
          trigger: '#cp-crowd',
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          onUpdate: (st) => {
            const t = Math.sin(st.progress * Math.PI * 2) * 0.8;
            setTarget({ twist: t });
            const shares = [0.34 - t * 0.28, 0, 0.34 + t * 0.28];
            shares[1] = 1 - shares[0] - shares[2];
            const max = Math.max(...shares);
            const lead = shares.indexOf(max);
            fills.forEach((f, i) => {
              f.style.transform = `scaleY(${shares[i] / max})`;
              f.dataset.lead = i === lead ? '1' : '0';
            });
            setScreen({ kicker: 'CROWD VS HOST', big: arrows[lead], sub: `${Math.round(max * 100)}% OF THE ROOM SAYS GO ${['LEFT', 'STRAIGHT', 'RIGHT'][lead]}` });
          },
          onLeave: () => setTarget({ twist: 0 }),
          onLeaveBack: () => setTarget({ twist: 0 }),
        });

        // 03 · The Million Button: up onto the stage, close on the button.
        crane('#cp-hold', 3, 'top 20%');
        onAir('#cp-hold', { kicker: 'THE MILLION BUTTON', big: 'HOLD', sub: 'LAST FINGER ON THE BUTTON WINS' }, () => setTarget({ hue: 0.6, lit: 1, twist: 0 }));

        // 04 · Built to hold: crane up and wide over the stands; the numbers orbit.
        crane('#cp-ring', 4);
        const orbit = document.querySelector<HTMLElement>('.cpx-orbit');
        const cards = gsap.utils.toArray<HTMLElement>('.cpx-card');
        const data: { v: string; l: string; detail: string }[] = JSON.parse(document.getElementById('cp-ring-data')?.textContent || '[]');
        const n = cards.length;
        if (orbit && n > 1) {
          const step = 360 / n;
          const rN = document.getElementById('cp-ring-n');
          const rD = document.getElementById('cp-ring-detail');
          let active = -1;
          const place = (p: number, live: boolean) => {
            const rot = p * (n - 1) * step;
            orbit.style.transform = `translateZ(calc(var(--cpx-r) * -1)) rotateY(${-rot}deg)`;
            cards.forEach((c, i) => {
              const a = Math.abs(((((i * step - rot) % 360) + 540) % 360) - 180);
              c.style.opacity = a > 110 ? '0' : String(1 - (a / 110) * 0.75);
              c.dataset.front = a < step / 2 ? '1' : '0';
            });
            const idx = Math.round(p * (n - 1));
            if (idx !== active || live) {
              active = idx;
              if (rN) rN.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
              if (rD) rD.textContent = data[idx]?.detail ?? '';
              if (live) setScreen({ kicker: 'MEASURED, NOT PROMISED', big: data[idx]?.v ?? '', sub: (data[idx]?.l ?? '').toUpperCase() });
            }
          };
          place(0, false);
          ScrollTrigger.create({
            trigger: '#cp-ring',
            start: 'top top',
            end: `+=${mobile ? 220 : 300}%`,
            pin: true,
            scrub: true,
            snap: { snapTo: 1 / (n - 1), duration: { min: 0.2, max: 0.5 }, ease: 'power2.inOut' },
            onUpdate: (st) => place(st.progress, true),
            onToggle: (st) => st.isActive && setTarget({ hue: 0, lit: 1, twist: 0 }),
          });
        }

        // 05 · Your turn: the crane flies into the host's screen, and the whole crowd follows.
        crane('#cp-finale', 5, 'bottom bottom');
        onAir('#cp-finale', { kicker: '', big: '', sub: '' });
        ScrollTrigger.create({
          trigger: '#cp-finale',
          start: 'top 60%',
          end: 'bottom bottom',
          scrub: true,
          onUpdate: (st) => setTarget({ collapse: st.progress }),
          onLeaveBack: () => setTarget({ collapse: 0 }),
        });
      });

      ScrollTrigger.sort();
      requestAnimationFrame(() => ScrollTrigger.refresh());

      cleanup = () => {
        ctx.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    };

    if (document.documentElement.classList.contains('cpx-ready')) start();
    else window.addEventListener('cp:ready', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('cp:ready', start);
      cleanup();
    };
  }, []);
  return null;
}
