'use client';

import { useEffect } from 'react';
import { afterFirstInput } from '@/lib/afterFirstInput';

/**
 * Scroll motion for the landing page only. GSAP, ScrollTrigger and Lenis load
 * on first input (or shortly after load) and are skipped under prefers-reduced-motion.
 */
export function LandingMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cleanup = () => {};
    let cancelled = false;
    const cancelStart = afterFirstInput(async () => {
      const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
        import('lenis'),
      ]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const lenis = new Lenis({ lerp: 0.12 });
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const ctx = gsap.context(() => {
        // Scroll-ignited words: dim and blurred until they scroll into focus.
        gsap.utils.toArray<HTMLElement>('[data-ignite]').forEach((el) => {
          const words = el.querySelectorAll('span[data-w]');
          gsap.fromTo(
            words,
            { opacity: 0.4, filter: 'blur(5px)' },
            {
              opacity: 1,
              filter: 'blur(0px)',
              stagger: 0.08,
              ease: 'none',
              scrollTrigger: { trigger: el, start: 'top 80%', end: 'bottom 45%', scrub: true },
            },
          );
        });
        // Chapter cards rise in.
        gsap.utils.toArray<HTMLElement>('[data-rise]').forEach((el) => {
          gsap.from(el, {
            y: 60,
            opacity: 0,
            duration: 0.9,
            ease: 'expo.out',
            scrollTrigger: { trigger: el, start: 'top 88%' },
          });
        });
      });
      cleanup = () => {
        ctx.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    }, 3000);
    return () => {
      cancelled = true;
      cancelStart();
      cleanup();
    };
  }, []);
  return null;
}
