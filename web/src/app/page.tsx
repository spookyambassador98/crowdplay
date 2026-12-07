import Link from 'next/link';
import { HeroLive } from '@/components/HeroLive';
import { LandingMotion } from '@/components/LandingMotion';
import { MeasuredNumbers } from '@/components/MeasuredNumbers';

function SplitHeadline({ text, className }: { text: string; className?: string }) {
  let i = 0;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, w) => (
        <span key={w} className="inline-block whitespace-nowrap" aria-hidden>
          {word.split('').map((ch) => (
            <span key={i} className="cp-char inline-block" style={{ animationDelay: `${120 + i++ * 28}ms` }}>
              {ch}
            </span>
          ))}
          &nbsp;
        </span>
      ))}
    </span>
  );
}

function Ignite({ text }: { text: string }) {
  return (
    <p data-ignite className="text-balance font-display text-3xl font-bold leading-[1.15] sm:text-5xl">
      <span className="sr-only">{text}</span>
      {text.split(' ').map((w, i) => (
        <span key={i} data-w className="inline-block" aria-hidden>
          {w}&nbsp;
        </span>
      ))}
    </p>
  );
}

const chapters = [
  {
    tag: '01 · THREE LIVE SHOWS',
    title: 'Last one standing, crowd vs host, the million button',
    body: 'A thousand enter and half go dark every stage until one is left. Everyone steers one runner by vote while the host drops walls. Hold the button longest while the host throws bait, fake countdowns and earthquakes. One opens every show.',
    href: '/play',
    cta: 'Enter the next show',
    color: 'text-hot',
  },
  {
    tag: '02 · LIVE',
    title: 'One host, everyone at once',
    body: 'The host starts a quiz or a press-first round. Every phone gets it in the same frame, answers race in, and the top ten re-sorts ten times a second.',
    href: '/play',
    cta: 'Join the live room',
    color: 'text-volt',
  },
  {
    tag: '03 · PROGRESSION',
    title: 'Points, streaks, achievements',
    body: 'Speed-weighted points, a streak multiplier for correct runs, daily streaks, levels and nine achievements that unlock mid-round.',
    href: '/account',
    cta: 'See your account',
    color: 'text-sky',
  },
  {
    tag: '04 · SHOP',
    title: 'Rewards in one tap',
    body: 'Coins earned live buy leaderboard badges instantly. Coin packs check out through Stripe in test mode, with webhook fulfilment that runs exactly once.',
    href: '/shop',
    cta: 'Open the shop',
    color: 'text-hot',
  },
  {
    tag: '05 · BUILT',
    title: 'How it was made',
    body: 'Architecture, the decisions that keep fan-out cheap, the load test method and every number with how it was measured.',
    href: '/how',
    cta: 'Read the build notes',
    color: 'text-sun',
  },
];

export default function Home() {
  return (
    <>
      <LandingMotion />
      <section className="relative isolate flex min-h-[calc(100dvh-3.5rem)] flex-col items-center justify-center overflow-hidden px-4 pb-24 pt-16 text-center">
        <HeroLive />
        <p className="relative mt-6 font-mono text-[11px] tracking-[0.35em] text-mute">REALTIME LIVE CHALLENGES · UNOFFICIAL CONCEPT</p>
        <h1 className="relative mt-5 max-w-5xl font-display text-[13vw] font-black leading-[0.92] tracking-tight sm:text-7xl lg:text-8xl">
          <SplitHeadline text="ONE HOST." />
          <br />
          <SplitHeadline text="A MILLION" />{' '}
          <span className="cp-char inline-block font-serif font-normal italic tracking-normal cp-iris" style={{ animationDelay: '520ms' }}>
            thumbs.
          </span>
        </h1>
        <p className="relative mt-6 max-w-xl text-balance text-base text-paper/75 sm:text-lg">
          The host starts a round. Everyone answers in the same second. The leaderboard moves while you watch.
        </p>
        <div className="relative mt-9 flex flex-wrap justify-center gap-3">
          <Link
            href="/play"
            className="rounded-full bg-volt px-7 py-4 font-display text-sm font-bold text-ink shadow-[0_0_60px_-12px] shadow-volt transition hover:scale-[1.04]"
            data-testid="cta-play"
          >
            Join the live round
          </Link>
          <Link href="/host" className="rounded-full border border-line bg-ink/60 px-7 py-4 font-display text-sm font-bold backdrop-blur transition hover:border-paper/40">
            Host a room
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-28 sm:px-6 sm:py-40">
        <Ignite text="Every viewer is a point of light. Every answer is a race to the top ten. Nothing waits for a refresh." />
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-28 sm:grid-cols-2 sm:px-6">
        {chapters.map((c, i) => (
          <Link
            key={c.tag}
            href={c.href}
            data-rise
            className={`group flex min-h-[260px] flex-col rounded-3xl border bg-ink-2 p-6 transition hover:border-paper/30 sm:p-8 ${
              i === 0 ? 'border-hot/40 sm:col-span-2' : 'border-line'
            }`}
          >
            <p className={`font-mono text-[11px] tracking-[0.3em] ${c.color}`}>{c.tag}</p>
            <h2 className="mt-4 font-display text-2xl font-bold sm:text-3xl">{c.title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-mute">{c.body}</p>
            <span className="mt-auto pt-6 text-sm font-semibold">
              {c.cta} <span className="inline-block transition group-hover:translate-x-1">→</span>
            </span>
          </Link>
        ))}
      </section>

      <MeasuredNumbers />

      <section className="px-4 pb-32 pt-10 text-center">
        <p className="font-display text-4xl font-black sm:text-6xl">
          Your <span className="font-serif font-normal italic cp-iris">turn.</span>
        </p>
        <Link href="/play" className="mt-8 inline-block rounded-full bg-volt px-8 py-4 font-display text-sm font-bold text-ink transition hover:scale-[1.04]">
          Play now, no sign-up
        </Link>
      </section>
    </>
  );
}
