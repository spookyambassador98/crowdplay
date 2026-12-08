'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { API_URL } from '@/lib/api';

interface Chapter {
  n: string;
  name: string;
  count: string;
}

/**
 * The broadcast overlay over the landing page: monogram, nav with a Play
 * button that never leaves the screen, a live viewer count from the real LIVE
 * room, a camera bug with a running timecode, and the crowd count of the
 * chapter on screen. Each chapter change is a hard cut: a flash and a new
 * CAM plate. Blends with `difference`, so it stays legible over the arena.
 */
export function Hud() {
  const [chapter, setChapter] = useState<Chapter>({ n: '00', name: 'THE CROWD', count: '1,000,000' });
  const [live, setLive] = useState<number | null>(null);
  const [cut, setCut] = useState(0);
  const tc = useRef<HTMLSpanElement>(null);
  const lastN = useRef('00');

  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>('[data-chapter]')];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const d = (e.target as HTMLElement).dataset;
          if (d.chapter !== lastN.current) {
            lastN.current = d.chapter!;
            setCut((c) => c + 1);
          }
          setChapter({ n: d.chapter!, name: d.name ?? '', count: d.count ?? '' });
        }
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    sections.forEach((s) => io.observe(s));
    const onCount = (e: Event) => setChapter((c) => ({ ...c, count: (e as CustomEvent<string>).detail }));
    window.addEventListener('cp:count', onCount);

    let stop = false;
    const poll = async () => {
      try {
        const r = await fetch(`${API_URL}/api/rooms/LIVE`);
        if (r.ok && !stop) setLive((await r.json()).viewers);
      } catch {}
      if (!stop) setTimeout(poll, 8000);
    };
    const t = setTimeout(poll, 1500);
    const t0 = performance.now();
    const p2 = (n: number) => String(n).padStart(2, '0');
    const clock = setInterval(() => {
      const f = Math.floor((performance.now() - t0) / 40);
      const sec = Math.floor(f / 25);
      if (tc.current) tc.current.textContent = `${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}:${p2(f % 25)}`;
    }, 40);
    return () => {
      stop = true;
      clearTimeout(t);
      clearInterval(clock);
      io.disconnect();
      window.removeEventListener('cp:count', onCount);
    };
  }, []);

  return (
    <>
    {cut > 0 && <div key={cut} className="cpx-cut" aria-hidden />}
    <header className="cpx-hud pointer-events-none fixed inset-x-0 top-0 z-50 text-paper mix-blend-difference">
      <div className="flex items-start justify-between gap-4 px-4 py-4 sm:px-8 sm:py-6">
        <Link href="/" className="pointer-events-auto font-display text-sm font-black tracking-tight" data-cursor="Home" aria-label="Crowdplay home">
          C<span className="font-serif font-normal italic">p</span>
          <span className="ml-2 hidden font-mono text-[10px] font-normal tracking-[0.3em] sm:inline">CROWDPLAY</span>
        </Link>
        <nav className="pointer-events-auto flex items-center gap-4 font-mono text-[11px] tracking-[0.2em] sm:gap-6">
          <Link href="/play" data-cursor="Play" className="cpx-hud-play">PLAY ▸</Link>
          <Link href="/host" data-cursor="Host" className="hidden sm:inline">HOST</Link>
          <Link href="/how" data-cursor="Read">BUILD</Link>
          <span className="hidden items-center gap-2 md:flex" data-testid="hud-live">
            <span className="cp-pulse h-1.5 w-1.5 rounded-full bg-paper" />
            {live === null ? 'LIVE' : `${live.toLocaleString('en-US')} WATCHING`}
          </span>
        </nav>
      </div>
      <div className="fixed bottom-4 left-4 font-mono text-[10px] tracking-[0.3em] sm:bottom-6 sm:left-8" aria-hidden>
        <p key={cut} className="cpx-plate">
          <span className="cpx-rec" /> LIVE · CAM {String(Number(chapter.n) + 1).padStart(2, '0')}
        </p>
        <p className="mt-1 text-[11px]">{chapter.name}</p>
        <p className="mt-1 opacity-60 tabular-nums">
          <span ref={tc}>00:00:00:00</span>
        </p>
      </div>
      <div className="fixed bottom-4 right-4 text-right font-mono text-[10px] tracking-[0.3em] sm:bottom-6 sm:right-8" aria-hidden>
        <p className="opacity-60">IN THE ROOM</p>
        <p className="mt-1 font-display text-base font-black tracking-normal tabular-nums sm:text-lg" data-testid="hud-count">
          {chapter.count}
        </p>
      </div>
    </header>
    </>
  );
}
