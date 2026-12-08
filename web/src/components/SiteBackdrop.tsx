'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { warp } from '@/lib/warp';

/** Per page: where the horizon sits (share of the viewport height) and how bright the field is. */
const LOOK: Record<string, { horizon: number; alpha: number }> = {
  '/play': { horizon: 0.56, alpha: 0.6 },
  '/host': { horizon: 0.5, alpha: 0.8 },
  '/shop': { horizon: 0.48, alpha: 0.85 },
  '/account': { horizon: 0.48, alpha: 0.85 },
  '/how': { horizon: 0.5, alpha: 0.75 },
};

const HOT = [255, 61, 127];
const SKY = [56, 225, 255];
const VOLT = [215, 255, 58];

/**
 * The backdrop for every page but the landing: the crowd itself. A stadium of
 * phone lights on a floor that runs to the horizon, with a Mexican wave rolling
 * through it. Scrolling walks you through the crowd and speeds the wave up;
 * every page change sends a ripple out from the centre. Canvas 2D, a few
 * thousand points, 30 fps on phones, paused when the tab is hidden.
 */
export function SiteBackdrop() {
  const pathname = usePathname();
  const home = pathname === '/';
  const ref = useRef<HTMLCanvasElement>(null);
  const lookRef = useRef(LOOK[pathname] ?? LOOK['/how']);
  lookRef.current = LOOK[pathname] ?? LOOK['/how'];

  useEffect(() => {
    warp.kick = 1;
  }, [pathname]);

  useEffect(() => {
    if (home) return;
    const cv = ref.current!;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Rows are spaced evenly on screen (so the near stands are as full as the far
    // ones) and each row sits at the depth that puts it there.
    const COLS = coarse ? 34 : 150;
    const ROWS = coarse ? 30 : 44;
    // A fixed scatter so the crowd is not a perfect grid, and now and then a phone flashes.
    const jitter = Float32Array.from({ length: COLS * ROWS * 2 }, () => Math.random() - 0.5);
    const flashAt = Float32Array.from({ length: COLS * ROWS }, () => Math.random() * 40);

    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      dpr = coarse ? 1 : Math.min(devicePixelRatio, 1.5);
      w = innerWidth;
      h = innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    };
    resize();
    addEventListener('resize', resize);

    let tpx = 0;
    let px = 0;
    const onMove = (ev: PointerEvent) => {
      tpx = ev.clientX / innerWidth - 0.5;
    };
    addEventListener('pointermove', onMove, { passive: true });

    const cur = { horizon: lookRef.current.horizon, alpha: 0 };
    let t = 0;
    let ripple = -1; // age of the page-change ripple in seconds, -1 when idle
    let raf = 0;
    let last = performance.now();
    let skip = false;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) {
        last = now;
        return;
      }
      if (coarse && (skip = !skip)) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = 1 - Math.pow(0.003, dt);
      const look = lookRef.current;
      cur.horizon += (look.horizon - cur.horizon) * k;
      cur.alpha += ((coarse ? look.alpha * 0.8 : look.alpha) - cur.alpha) * k;
      cv.style.opacity = cur.alpha.toFixed(3);
      px += (tpx - px) * k;

      if (warp.kick > 0) {
        ripple = 0;
        warp.kick = 0;
      }
      if (ripple >= 0) ripple = ripple > 3 ? -1 : ripple + dt;
      const v = reduced ? 0 : warp.v;
      t += dt * (reduced ? 0.15 : 1 + Math.abs(v) * 4);
      // Scrolling walks forward through the crowd (one row per 120 px).
      const walk = reduced ? 0 : (scrollY / 120) % 1;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const hy = h * cur.horizon;
      const cx = w * (0.5 - px * 0.06);
      const focal = Math.min(w, h) * 0.9;
      const floor = h - hy + 24; // screen height of the floor at depth 1
      const step = w / COLS;

      for (let r = 0; r < ROWS; r++) {
        const u = (r + 1 - walk) / ROWS; // 0 at the horizon, 1 at the bottom edge
        const fade = Math.min(1, u * 4) * Math.min(1, (1.08 - u) * 6);
        const base = u > 0.5 ? HOT : SKY;
        for (let c = 0; c < COLS; c++) {
          const i = r * COLS + c;
          const Z = 1 / Math.max(0.03, u + jitter[i * 2 + 1] * (0.6 / ROWS));
          const sx = (c + 0.5 + jitter[i * 2] * 0.8) * step + (cx - w / 2) / Z;
          const X = ((sx - cx) / focal) * Z; // where this fan stands, in the world
          // The wave rolls across the stands; the ripple rings out from the middle.
          const crest = Math.max(0, Math.sin(X * 0.55 - t * 2.4 + Z * 0.18)) ** 4;
          let ring = 0;
          if (ripple >= 0) {
            const dist = Math.hypot(X, Z - 4);
            ring = Math.max(0, 1 - Math.abs(dist - ripple * 14) / 1.6) * (1 - ripple / 3);
          }
          const lift = crest * 0.35 + ring * 0.25;
          const sy = hy + ((1 - lift) / Z) * floor;
          const flash = !reduced && (t + flashAt[i]) % 40 < 0.08 ? 1 : 0;
          const glow = Math.min(1, 0.3 + crest * 0.85 + ring * 0.9 + flash);
          const size = Math.max(1, (3.2 / Math.sqrt(Z)) * (1 + crest * 0.9 + ring)) * (coarse ? 1.3 : 1);
          // Near stands glow hot, far ones cool to sky, the crest burns volt.
          const hi = ring > crest ? HOT : VOLT;
          const m = Math.max(crest, ring, flash);
          ctx.globalAlpha = glow * fade;
          ctx.fillStyle = `rgb(${(base[0] + (hi[0] - base[0]) * m) | 0},${(base[1] + (hi[1] - base[1]) * m) | 0},${(base[2] + (hi[2] - base[2]) * m) | 0})`;
          ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
    };
  }, [home]);

  if (home) return null;
  return <canvas ref={ref} className="cp-backdrop" aria-hidden />;
}
