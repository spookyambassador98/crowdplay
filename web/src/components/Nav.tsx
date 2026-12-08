'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APK_URL, AndroidIcon } from './AndroidApp';

const links = [
  { href: '/host', label: 'Host', short: 'Host' },
  { href: '/shop', label: 'Shop', short: 'Shop' },
  { href: '/account', label: 'Account', short: 'Me' },
  { href: '/how', label: 'How it’s built', short: 'How' },
];

/** The inner pages' bar, in the landing HUD's voice: mono caps, a live dot, Play as a pill. */
export function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-50 border-b border-line/40 bg-ink/55 backdrop-blur-xl">
      <nav className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 font-mono text-[11px] uppercase tracking-[0.12em] sm:px-6 sm:tracking-[0.22em]">
        <Link href="/" className="flex items-center gap-2 font-display text-sm font-black normal-case tracking-tight" aria-label="Crowdplay home">
          <span className="relative inline-flex h-2.5 w-2.5">
            <span className="cp-pulse absolute inset-0 rounded-full bg-hot" />
          </span>
          CROWDPLAY
        </Link>
        <ul className="ml-auto flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-2">
          <li>
            <Link
              href="/play"
              aria-current={path === '/play' ? 'page' : undefined}
              className={`block whitespace-nowrap rounded-full border px-3 py-1.5 transition ${path === '/play' ? 'border-volt bg-volt text-ink' : 'border-paper/60 text-paper hover:border-volt hover:text-volt'}`}
            >
              Play ▸
            </Link>
          </li>
          <li>
            <a href={APK_URL} download className="flex items-center gap-1.5 whitespace-nowrap px-2 py-1.5 text-paper/70 transition hover:text-volt sm:px-2.5" aria-label="Download the Android app">
              <AndroidIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">App</span>
            </a>
          </li>
          {links.map((l) => {
            const on = path === l.href;
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={on ? 'page' : undefined}
                  className={`relative block whitespace-nowrap px-2 py-1.5 transition sm:px-2.5 ${on ? 'text-volt' : 'text-paper/70 hover:text-paper'}`}
                >
                  <span className="sm:hidden">{l.short}</span>
                  <span className="hidden sm:inline">{l.label}</span>
                  {on && <span className="absolute inset-x-2 -bottom-0.5 h-px bg-volt" aria-hidden />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
