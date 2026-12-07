'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Dot + lagging ring. Over anything with `data-cursor` the ring grows and shows
 * that label; anything with `data-magnetic` leans toward the pointer. Fine
 * pointers only; touch devices keep their native behaviour.
 */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState('');
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!matchMedia('(pointer: fine)').matches) return;
    setOn(true);
    document.documentElement.classList.add('cpx-cursor-on');
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let rx = x;
    let ry = y;
    let raf = 0;
    let magnet: HTMLElement | null = null;
    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-cursor],a,button');
      setLabel(t?.dataset.cursor ?? (t ? '' : ''));
      ring.current?.classList.toggle('cpx-ring-big', !!t);
      const m = (e.target as HTMLElement).closest<HTMLElement>('[data-magnetic]');
      if (magnet && magnet !== m) magnet.style.transform = '';
      magnet = m;
      if (m) {
        const r = m.getBoundingClientRect();
        m.style.transform = `translate(${(x - (r.left + r.width / 2)) * 0.25}px, ${(y - (r.top + r.height / 2)) * 0.3}px)`;
      }
    };
    const loop = () => {
      rx += (x - rx) * 0.16;
      ry += (y - ry) * 0.16;
      if (dot.current) dot.current.style.transform = `translate(${x}px, ${y}px)`;
      if (ring.current) ring.current.style.transform = `translate(${rx}px, ${ry}px)`;
      raf = requestAnimationFrame(loop);
    };
    addEventListener('pointermove', move, { passive: true });
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move);
      document.documentElement.classList.remove('cpx-cursor-on');
    };
  }, []);

  if (!on) return null;
  return (
    <>
      <div ref={ring} className="cpx-ring" aria-hidden>
        <span>{label}</span>
      </div>
      <div ref={dot} className="cpx-dot" aria-hidden />
    </>
  );
}
