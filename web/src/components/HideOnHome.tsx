'use client';

import { usePathname } from 'next/navigation';

/** The landing page has its own HUD; the regular nav shows everywhere else. */
export function HideOnHome({ children }: { children: React.ReactNode }) {
  return usePathname() === '/' ? null : <>{children}</>;
}
