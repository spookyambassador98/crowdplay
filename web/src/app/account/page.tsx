import type { Metadata } from 'next';
import { AccountClient } from '@/components/AccountClient';

export const metadata: Metadata = { title: 'Your account — Crowdplay' };

export default function AccountPage() {
  return <AccountClient />;
}
