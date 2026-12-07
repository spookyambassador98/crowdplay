'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { API_URL } from '@/lib/api';

const CrowdCanvas = dynamic(() => import('./CrowdCanvas'), { ssr: false });

interface RoomInfo {
  viewers: number;
  players: number;
  phase: string;
}

/** WebGL crowd + live counter. The canvas loads after the page is idle so it never blocks first paint. */
export function HeroLive() {
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState<RoomInfo | null>(null);

  useEffect(() => {
    const start = () => setReady(true);
    const id = 'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 1200);
    let stop = false;
    const poll = async () => {
      try {
        const r = await fetch(`${API_URL}/api/rooms/LIVE`);
        if (r.ok && !stop) setInfo(await r.json());
      } catch {}
      if (!stop) setTimeout(poll, 5000);
    };
    poll();
    return () => {
      stop = true;
      if (typeof id === 'number' && 'cancelIdleCallback' in window) cancelIdleCallback(id);
    };
  }, []);

  const lit = info ? Math.min(0.95, 0.2 + Math.log10(1 + info.players) / 5) : 0.25;

  return (
    <>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_100%,#1b1f0a_0%,transparent_60%),radial-gradient(80%_60%_at_80%_10%,#2a0f1d_0%,transparent_60%)]" />
      {ready && <CrowdCanvas lit={lit} />}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink to-transparent" />
      <p className="relative mt-8 inline-flex h-9 max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-line bg-ink/60 px-4 font-mono text-[11px] tracking-wider text-paper/80 backdrop-blur">
        <span className="cp-pulse h-2 w-2 rounded-full bg-hot" />
        {info ? (
          <span data-testid="hero-live">
            ROOM LIVE · {info.players.toLocaleString('en-US')} PLAYING · {info.viewers.toLocaleString('en-US')} CONNECTED
          </span>
        ) : (
          <span>CONNECTING TO THE LIVE ROOM…</span>
        )}
      </p>
    </>
  );
}
