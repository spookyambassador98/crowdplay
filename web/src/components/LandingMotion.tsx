'use client';

import { useEffect } from 'react';
import { setTarget } from '@/landing/sceneState';

const fmt = (n: number) => n.toLocaleString('en-US');
const count = (detail: string) => window.dispatchEvent(new CustomEvent('cp:count', { detail }));

/**
 * The landing page's choreography. Scroll only writes targets (DOM text and
 * `sceneState`); the WebGL loop damps toward them, so nothing jumps.
 * Starts when the preloader hands over. ScrollTriggers are created in page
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

      const ctx = gsap.context(() => {
        // 00 · words ignite as they reach the reading line.
        gsap.utils.toArray<HTMLElement>('[data-ignite]').forEach((el) => {
          gsap.fromTo(
            el.querySelectorAll('span[data-w]'),
            { opacity: 0.12, filter: 'blur(6px)', y: 12 },
            {
              opacity: 1,
              filter: 'blur(0px)',
              y: 0,
              stagger: 0.08,
              ease: 'none',
              scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 50%', scrub: true },
            },
          );
        });

        // 01 · Last One Standing: ten stages, half the lights go out each one.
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
            setTarget({ lit: Math.max(0.002, 0.5 ** stage), dolly: 1 - stage * 0.03 });
            count(fmt(left));
          },
          onEnter: () => setTarget({ hue: 0, twist: 0 }),
          onLeaveBack: () => {
            setTarget({ lit: 1, dolly: 1 });
            count('1,000,000');
          },
        });

        // 02 · Crowd vs Host: the bowl leans with the vote.
        const fills = gsap.utils.toArray<HTMLElement>('[data-vote]');
        ScrollTrigger.create({
          trigger: '#cp-crowd',
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          onUpdate: (st) => {
            const t = Math.sin(st.progress * Math.PI * 2) * 0.8;
            setTarget({ twist: t });
            const l = 0.34 - t * 0.28;
            const r = 0.34 + t * 0.28;
            const c = 1 - l - r;
            const shares = [l, c, r];
            const max = Math.max(...shares);
            fills.forEach((f, i) => {
              f.style.transform = `scaleY(${shares[i] / max})`;
              f.dataset.lead = shares[i] === max ? '1' : '0';
            });
          },
          onLeave: () => setTarget({ twist: 0 }),
          onLeaveBack: () => setTarget({ twist: 0 }),
        });
        // The crowd comes back on as chapter 02 rises into view.
        ScrollTrigger.create({
          trigger: '#cp-crowd',
          start: 'top 75%',
          onEnter: () => {
            setTarget({ lit: 1, hue: 0.3, dolly: 1 });
            count('1,000,000');
          },
          onLeaveBack: () => setTarget({ hue: 0 }),
        });

        // 03 · The Million Button: warm the crowd while the toy is on screen.
        ScrollTrigger.create({
          trigger: '#cp-hold',
          start: 'top 60%',
          end: 'bottom 40%',
          onToggle: (st) => setTarget(st.isActive ? { hue: 0.6, lit: 1, twist: 0 } : { hue: 0 }),
        });

        // 04 · Built to hold: the numbers orbit, one at a time.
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
              let a = (((i * step - rot) % 360) + 540) % 360 - 180;
              a = Math.abs(a);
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
            onToggle: (st) => st.isActive && setTarget({ hue: 0, lit: 1, twist: 0 }),
          });
        }

        // 05 · Finale: the whole stadium folds back into one point. You.
        ScrollTrigger.create({
          trigger: '#cp-finale',
          start: 'top 85%',
          end: 'top 15%',
          scrub: true,
          onUpdate: (st) => setTarget({ collapse: st.progress }),
          onLeaveBack: () => setTarget({ collapse: 0 }),
        });
        gsap.from('#cp-finale h2', {
          yPercent: 30,
          opacity: 0,
          ease: 'none',
          scrollTrigger: { trigger: '#cp-finale', start: 'top 70%', end: 'top 10%', scrub: true },
        });
      });

      // Anchor links still glide.
      const onClick = (e: MouseEvent) => {
        const a = (e.target as HTMLElement).closest('a[href^="#"]');
        if (!a) return;
        e.preventDefault();
        lenis.scrollTo(a.getAttribute('href')!);
      };
      document.addEventListener('click', onClick);
      requestAnimationFrame(() => ScrollTrigger.refresh());

      cleanup = () => {
        document.removeEventListener('click', onClick);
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
