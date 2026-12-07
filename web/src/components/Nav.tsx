import Link from 'next/link';

const links = [
  { href: '/play', label: 'Play', short: 'Play' },
  { href: '/host', label: 'Host', short: 'Host' },
  { href: '/shop', label: 'Shop', short: 'Shop' },
  { href: '/account', label: 'Account', short: 'Me' },
  { href: '/how', label: 'How it’s built', short: 'How' },
];

export function Nav() {
  return (
    <header className="sticky top-0 z-50 border-b border-line/60 bg-ink/75 backdrop-blur-md">
      <nav className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-sm font-black tracking-tight" aria-label="Crowdplay home">
          <span className="relative inline-flex h-2.5 w-2.5">
            <span className="cp-pulse absolute inset-0 rounded-full bg-hot" />
          </span>
          CROWDPLAY
        </Link>
        <ul className="ml-auto flex items-center gap-0.5 overflow-x-auto text-[13px] [scrollbar-width:none]">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="block whitespace-nowrap rounded-full px-2 py-1.5 text-paper/75 transition hover:bg-ink-3 hover:text-paper sm:px-3"
              >
                <span className="sm:hidden">{l.short}</span>
                <span className="hidden sm:inline">{l.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
