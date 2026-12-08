'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { warp } from '@/lib/warp';

/** Blocks that rise out of depth as they scroll in. Top-level cards only, not cards in cards. */
const REVEAL = [
  'main [data-reveal]',
  'main :is(h2, pre, table)',
  'main :is(.rounded-2xl, .rounded-3xl):not(:is(.rounded-2xl, .rounded-3xl, [data-reveal]) *)',
].join(',');
/** First-screen blocks that fly in on arrival; nothing inside them animates separately. */
const FIRST = 'h1, h2, p, pre, table, ul, ol, details, [data-reveal], .rounded-2xl, .rounded-3xl, a.rounded-full, button.rounded-full';
const FIRST_STOP = 'p, pre, table, ul, ol, details, [data-reveal], .rounded-2xl, .rounded-3xl, h1, h2, a, button';
/** Live game screens: no scroll reveals, the round has to be on screen at once. */
const NO_REVEAL = new Set(['/play']);

/**
 * Motion for every page but the landing: the page arrives out of depth, smooth
 * scrolling, blocks rise and un-tilt as they scroll in, headlines bend and split
 * into colour with scroll speed, and cards tilt toward the pointer in 3D.
 */
export function PageMotion() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/') return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('lenis')]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const root = document.documentElement;
      const page = document.querySelector<HTMLElement>('main .cp-page');

      // The page comes out of depth: each block on the first screen flies in from
      // far behind the glass, tilted, and settles (blocks, not the whole tall page,
      // so the projection never spills past the viewport).
      if (page && !reduced) {
        const first = gsap.utils
          .toArray<HTMLElement>(page.querySelectorAll(FIRST))
          .filter((el) => !el.parentElement?.closest(FIRST_STOP) && el.getBoundingClientRect().top < innerHeight);
        gsap.fromTo(
          first,
          { opacity: 0, y: 60, z: -600, rotationX: 38, transformPerspective: 1100, transformOrigin: '50% 100%', filter: 'blur(10px)' },
          { opacity: 1, y: 0, z: 0, rotationX: 0, filter: 'blur(0px)', duration: 1.1, ease: 'power3.out', stagger: 0.07, clearProps: 'transform,opacity,filter' },
        );
      }
      if (reduced) return;

      const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9 });
      lenis.on('scroll', ScrollTrigger.update);
      let vel = 0;
      lenis.on('scroll', (l: { velocity: number }) => {
        vel = Math.max(-1, Math.min(1, l.velocity / 45));
      });
      let shown = 0;
      const tick = (time: number) => {
        lenis.raf(time * 1000);
        vel *= 0.9;
        shown += (vel - shown) * 0.18;
        if (Math.abs(shown) < 0.001) shown = 0;
        warp.v = shown;
        root.style.setProperty('--cpx-v', shown.toFixed(3));
      };
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      // Scroll reveals: blocks rise out of depth, tilted back, then settle.
      const ctx = gsap.context(() => {
        if (NO_REVEAL.has(pathname)) return;
        const els = gsap.utils.toArray<HTMLElement>(REVEAL).filter((el) => el.getBoundingClientRect().top > innerHeight * 0.92);
        gsap.set(els, { opacity: 0 });
        ScrollTrigger.batch(els, {
          start: 'top 92%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { opacity: 0, y: 80, z: -260, rotationX: -32, transformPerspective: 1000, transformOrigin: '50% 100%' },
              { opacity: 1, y: 0, z: 0, rotationX: 0, duration: 1.1, ease: 'power3.out', stagger: 0.08, clearProps: 'transform,opacity' },
            ),
        });
      });

      // Cards tilt toward the pointer (delegated, so cards that load later tilt too).
      const fine = matchMedia('(pointer: fine)').matches && !NO_REVEAL.has(pathname);
      let tilted: HTMLElement | null = null;
      const release = () => {
        if (!tilted) return;
        tilted.style.setProperty('--tx', '0deg');
        tilted.style.setProperty('--ty', '0deg');
        tilted = null;
      };
      const onMove = (ev: PointerEvent) => {
        let el = (ev.target as Element | null)?.closest<HTMLElement>('.rounded-2xl, .rounded-3xl') ?? null;
        while (el?.parentElement?.closest('.rounded-2xl, .rounded-3xl')) el = el.parentElement.closest<HTMLElement>('.rounded-2xl, .rounded-3xl');
        if (el && (!el.closest('main') || el.tagName === 'DETAILS')) el = null;
        if (el !== tilted) release();
        if (!el) return;
        tilted = el;
        el.classList.add('cp-tilt');
        const r = el.getBoundingClientRect();
        const x = (ev.clientX - r.left) / r.width - 0.5;
        const y = (ev.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--tx', `${(-y * 7).toFixed(2)}deg`);
        el.style.setProperty('--ty', `${(x * 9).toFixed(2)}deg`);
        el.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(1)}%`);
      };
      if (fine) addEventListener('pointermove', onMove, { passive: true });

      requestAnimationFrame(() => ScrollTrigger.refresh());
      cleanup = () => {
        ctx.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
        warp.v = 0;
        root.style.removeProperty('--cpx-v');
        release();
        removeEventListener('pointermove', onMove);
      };
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [pathname]);

  return null;
}
