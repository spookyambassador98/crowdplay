import Link from 'next/link';
import { Scene } from '@/landing/Scene';
import { Preloader } from '@/landing/Preloader';
import { Hud } from '@/landing/Hud';
import { AndroidCta } from '@/components/AndroidApp';
import { Cursor } from '@/landing/Cursor';
import { HoldToy } from '@/landing/HoldToy';
import { Ring, ringCards } from '@/landing/Ring';
import { LandingMotion } from '@/components/LandingMotion';

function SplitHeadline({ text, delay = 0 }: { text: string; delay?: number }) {
  let i = 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, w) => (
        <span key={w} className="inline-block overflow-hidden whitespace-nowrap pb-[0.08em] align-bottom" aria-hidden>
          {word.split('').map((ch) => (
            <span key={i} className="cp-char inline-block" style={{ animationDelay: `${delay + i++ * 34}ms` }}>
              {ch}
            </span>
          ))}
          {w < text.split(' ').length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  );
}

function Ignite({ text }: { text: string }) {
  return (
    <p data-ignite className="text-balance font-display text-[8.5vw] font-bold leading-[1.08] sm:text-6xl">
      <span className="sr-only">{text}</span>
      {text.split(' ').map((w, i) => (
        <span key={i} data-w className="inline-block" aria-hidden>
          {w}&nbsp;
        </span>
      ))}
    </p>
  );
}

function Kicker({ n, children }: { n: string; children: React.ReactNode }) {
  return (
    <p className="font-mono text-[11px] tracking-[0.35em] text-paper/60">
      <span className="text-volt">{n}</span>&nbsp;&nbsp;/&nbsp;&nbsp;{children}
    </p>
  );
}

export default function Home() {
  const cards = ringCards();
  return (
    <div className="cpx-landing">
      <Scene />
      <Preloader />
      <Hud />
      <Cursor />
      <LandingMotion />
      <div className="cpx-vignette" aria-hidden />

      {/* 00 · The crowd */}
      <section id="cp-hero" data-chapter="00" data-name="THE CROWD" data-count="1,000,000" className="relative flex min-h-[100svh] flex-col justify-end px-4 pb-24 pt-28 sm:px-8 sm:pb-24">
        <p data-intro className="font-mono text-[11px] tracking-[0.35em] text-paper/60">REALTIME LIVE SHOWS · UNOFFICIAL CONCEPT</p>
        <h1 data-intro className="mt-5 max-w-[62vw] font-display text-[16.5vw] font-black leading-[0.84] tracking-[-0.03em] max-sm:max-w-none sm:text-[8.2vw]">
          <SplitHeadline text="ONE HOST." delay={150} />
          <br />
          <SplitHeadline text="A MILLION" delay={480} />
          <br />
          <span className="inline-block overflow-hidden pb-[0.1em] align-bottom">
            <span className="cp-char inline-block font-serif font-normal italic tracking-normal cp-iris" style={{ animationDelay: '820ms' }}>
              thumbs.
            </span>
          </span>
        </h1>
        <div data-intro className="mt-10 flex flex-wrap items-end justify-between gap-6 sm:mt-12">
          <p className="max-w-sm text-balance text-base leading-relaxed text-paper/70 sm:text-lg">
            Everyone plays the same second. Three live shows built for a crowd the size of a city.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/play" data-magnetic data-cursor="Play" data-testid="cta-play" className="cpx-cta cpx-cta-solid">
              Enter the live room
            </Link>
            <Link href="/host" data-magnetic data-cursor="Host" className="cpx-cta">
              Host a show
            </Link>
            <AndroidCta />
          </div>
        </div>
        <p data-intro className="cpx-scrollcue mt-14 hidden font-mono text-[10px] tracking-[0.35em] text-paper/40 sm:block" aria-hidden>
          SCROLL
        </p>
      </section>

      <section data-chapter="00" data-name="THE CROWD" data-count="1,000,000" className="mx-auto max-w-6xl px-4 py-[24vh] sm:px-8">
        <Ignite text="Every show starts the same way: one button, and everyone pressing it in the same second." />
      </section>

      {/* 01 · Last One Standing (pinned, scrubbed) */}
      <section id="cp-survive" data-chapter="01" data-name="LAST ONE STANDING" data-count="1,000" className="relative flex h-[100svh] flex-col justify-between px-4 pb-24 pt-24 sm:px-8">
        <Kicker n="01">LAST ONE STANDING</Kicker>
        <div>
          <p id="cp-survive-count" className="font-display text-[27vw] font-black leading-[0.78] tracking-[-0.04em] tabular-nums sm:text-[18vw]">
            1,000
          </p>
          <div className="mt-6 flex items-center gap-4">
            <div className="cpx-meter" aria-hidden>
              <span id="cp-survive-bar" />
            </div>
            <p id="cp-survive-stage" className="font-mono text-[11px] tracking-[0.3em] text-paper/70">
              STAGE 0 · EVERYONE IN
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl font-display text-3xl font-bold leading-[1.02] sm:text-5xl">
            A thousand in. Half go dark <span className="font-serif font-normal italic cp-iris">every stage.</span>
          </h2>
          <p className="max-w-xs text-sm leading-relaxed text-paper/60">
            Tap on green, or find the match. Early, wrong or slow is out. The server keeps the clock, so nobody wins on lag.
          </p>
        </div>
      </section>

      {/* 02 · Crowd vs Host */}
      <section id="cp-crowd" data-chapter="02" data-name="CROWD VS HOST" data-count="1,000,000" className="relative h-[200svh]">
        <div className="sticky top-0 flex h-[100svh] flex-col justify-center px-4 sm:px-8">
          <Kicker n="02">CROWD VS HOST</Kicker>
          <h2 className="mt-6 max-w-5xl font-display text-[12vw] font-black leading-[0.88] tracking-[-0.03em] sm:text-[7.5vw]">
            Everyone steers <span className="font-serif font-normal italic tracking-normal cp-iris">one runner.</span>
          </h2>
          <div className="mt-10 grid max-w-xl grid-cols-3 gap-2 sm:gap-3" aria-hidden>
            {['←', '↑', '→'].map((a, i) => (
              <div key={a} className="cpx-vote">
                <span className="cpx-vote-fill" data-vote={i} />
                <span className="relative font-display text-3xl font-black sm:text-5xl">{a}</span>
              </div>
            ))}
          </div>
          <p className="mt-6 max-w-sm text-sm leading-relaxed text-paper/60">
            The biggest side moves it, every 1.7 seconds. The host watches where you lean and drops a wall there.
          </p>
        </div>
      </section>

      {/* 03 · The Million Button */}
      <section id="cp-hold" data-chapter="03" data-name="THE MILLION BUTTON" data-count="1,000,000" className="relative grid min-h-[100svh] place-items-center px-4 py-28 sm:px-8">
        <div className="grid w-full max-w-6xl items-center gap-14 md:grid-cols-[1.15fr_1fr]">
          <div>
            <Kicker n="03">THE MILLION BUTTON</Kicker>
            <h2 className="mt-6 font-display text-[13vw] font-black leading-[0.86] tracking-[-0.03em] sm:text-[6.8vw]">
              Last finger <span className="font-serif font-normal italic tracking-normal cp-iris">wins.</span>
            </h2>
            <p className="mt-6 max-w-sm text-sm leading-relaxed text-paper/60">
              Try it right here. In the real show the host throws bait, fake countdowns and earthquakes to make you let go.
            </p>
          </div>
          <HoldToy />
        </div>
      </section>

      {/* 04 · Built to hold (pinned 3D orbit) */}
      <section id="cp-ring" data-chapter="04" data-name="BUILT TO HOLD" data-count={cards[0]?.v ?? '1,000,000'} className="relative flex h-[100svh] flex-col overflow-hidden px-4 pb-24 pt-24 sm:px-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
          <div>
            <Kicker n="04">MEASURED, NOT PROMISED</Kicker>
            <h2 className="mt-6 font-display text-5xl font-black leading-[0.9] tracking-[-0.03em] sm:text-7xl">
              Built to <span className="font-serif font-normal italic tracking-normal cp-iris">hold.</span>
            </h2>
          </div>
          <div className="cpx-glass hidden w-full max-w-xs sm:block" data-testid="ring-panel">
            <p id="cp-ring-n" className="font-mono text-[10px] tracking-[0.3em] text-paper/50">
              01 / {String(cards.length).padStart(2, '0')}
            </p>
            <p id="cp-ring-detail" className="mt-3 min-h-[3.5em] text-sm leading-relaxed text-paper/80">
              {cards[0]?.detail}
            </p>
            <Link href="/how" className="mt-4 inline-block font-mono text-[11px] tracking-[0.2em] underline underline-offset-4" data-cursor="Method">
              METHOD + RAW OUTPUT
            </Link>
          </div>
        </div>
        <Ring cards={cards} />
        <script
          type="application/json"
          id="cp-ring-data"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(cards.map((c) => ({ v: c.v, l: c.l, detail: c.detail }))) }}
        />
      </section>

      {/* 05 · You */}
      <section id="cp-finale" data-chapter="05" data-name="AND THEN, YOU" data-count="1" className="relative flex min-h-[100svh] flex-col items-center px-4 pb-24 pt-20 text-center sm:px-8 sm:pb-12 sm:pt-16">
        <Kicker n="05">AND THEN THERE IS ONE</Kicker>
        <h2 className="mt-4 font-display text-[22vw] font-black leading-[0.82] tracking-[-0.04em] sm:text-[10vw]">
          Your <span className="font-serif font-normal italic tracking-normal cp-iris">turn.</span>
        </h2>
        <div aria-hidden className="min-h-[24vh] flex-1 sm:min-h-[30vh]" />
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/play" data-magnetic data-cursor="Play" className="cpx-cta cpx-cta-solid">
            Play now, no sign-up
          </Link>
          <Link href="/host" data-magnetic data-cursor="Host" className="cpx-cta">
            Host a room
          </Link>
          <AndroidCta label="Android app" />
        </div>
        <p className="mt-8 max-w-lg font-mono text-[10px] leading-loose tracking-[0.25em] text-paper/45">
          DESIGNED AND BUILT BY RAUF PASHABAYLI, DIRECTING CLAUDE CODE. UNOFFICIAL CONCEPT.
          <br />
          <a href="https://github.com/spookyambassador98/crowdplay" className="underline underline-offset-4 hover:text-paper" data-cursor="Code">
            SOURCE
          </a>
          &nbsp;&nbsp;·&nbsp;&nbsp;
          <Link href="/how" className="underline underline-offset-4 hover:text-paper" data-cursor="Read">
            HOW IT’S BUILT
          </Link>
          &nbsp;&nbsp;·&nbsp;&nbsp;
          <Link href="/shop" className="underline underline-offset-4 hover:text-paper" data-cursor="Shop">
            SHOP
          </Link>
        </p>
      </section>
    </div>
  );
}
