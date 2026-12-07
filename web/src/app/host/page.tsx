import type { Metadata } from 'next';
import { HostClient } from '@/components/HostClient';

export const metadata: Metadata = { title: 'Host console — Crowdplay' };

export default function HostPage() {
  return <HostClient />;
}
