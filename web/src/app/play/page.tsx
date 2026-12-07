import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PlayClient } from '@/components/PlayClient';

export const metadata: Metadata = { title: 'Play live — Crowdplay' };

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-6 py-10 text-mute">Loading the room…</div>}>
      <PlayClient />
    </Suspense>
  );
}
