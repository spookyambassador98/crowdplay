import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ShopClient } from '@/components/ShopClient';

export const metadata: Metadata = { title: 'Rewards shop — Crowdplay' };

export default function ShopPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-6 py-10 text-mute">Loading the shop…</div>}>
      <ShopClient />
    </Suspense>
  );
}
