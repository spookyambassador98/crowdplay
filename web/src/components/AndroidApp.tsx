/** The native Android app (android/ in this repo), rebuilt by CI on every push to main. */
export const APK_URL = 'https://github.com/spookyambassador98/crowdplay/releases/download/android-latest/Crowdplay.apk';

export function AndroidIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M17.6 9.48l1.84-3.18a.38.38 0 0 0-.66-.38l-1.86 3.22a11.4 11.4 0 0 0-9.84 0L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
    </svg>
  );
}

/** Download button in the landing's CTA style. */
export function AndroidCta({ label = 'Get the Android app' }: { label?: string }) {
  return (
    <a href={APK_URL} download data-magnetic data-cursor="Get" data-testid="cta-android" className="cpx-cta inline-flex items-center gap-2">
      <AndroidIcon />
      {label}
    </a>
  );
}

/** Slim strip on /play: the same rooms, native on your phone. */
export function AndroidStrip() {
  return (
    <a
      href={APK_URL}
      download
      data-testid="android-strip"
      className="group mb-4 flex items-center gap-3 rounded-2xl border border-line bg-ink-2/70 px-4 py-3 transition hover:border-volt/60"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-volt text-ink">
        <AndroidIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-sm font-bold">Play on your phone</span>
        <span className="block truncate font-mono text-[11px] text-mute">Native Android app · same live rooms · haptics on every moment</span>
      </span>
      <span className="whitespace-nowrap rounded-full border border-paper/60 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.15em] text-paper transition group-hover:border-volt group-hover:text-volt">
        Download ↓
      </span>
    </a>
  );
}
